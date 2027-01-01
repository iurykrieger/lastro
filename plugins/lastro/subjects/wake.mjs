// avisar-quando-a-revisao-termina as subjects Lastro can prove: the real wait (scripts/wake.mjs) and hooks on a
// throwaway repository, with the review written to the proposal's file as the app and the CLI write it, and the review
// server's reading of the wait. The models are in docs/models/M-wake_*.json.
import "../../../sdks/typescript/subjects/commands.mjs";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createReviewApi } from "../../../sdks/typescript/dist/src/workspace.js";
import { handle, wait } from "../scripts/lastro-plugin.mjs";
import { loadWorkspace, yamlOf } from "../scripts/lib.mjs";
import { keptNotice, recordOwn } from "../scripts/wake.mjs";

const P = "change";
const ME = "rita";
const CLAUDE = { LASTRO_HARNESS: "claude" };
const STUB = `console.log(JSON.stringify(process.argv[3] ? { status: "status", pending: [] } : { status: "status", proposals: [{ id: "P1", slug: "${P}", status: "open" }] }));`;
const intent = (n, extra = {}) => ({ id: `${P}.I${n}`, slug: `x${n}`, name: `Intent number ${n}`, description: `Text ${n}.`, change: "modify", feature: "x", provability: "formal", source: { quote: "x" }, replaces: [], status: "proposed", approvals: [], ...extra });
const approved = { status: "approved", approvals: [ME] };
const decision = (chosen) => ({ id: "D1", slug: "d", name: "Which way", origin: "extraction", question: "Which?", options: [{ label: "One", consequence: "a" }, { label: "Two", consequence: "b" }], recommended: 0, intents: [], ...(chosen === undefined ? {} : { chosen, answeredBy: ME }) });
const proposal = (extra) => ({
  lastro: "proposal/v1", id: "P1", slug: P, name: "Change", description: "x", status: "open", submittedBy: "sam", prose: "x", baseline: "sha256:0", intents: [], decisions: [], threads: [], proofs: [], notPromised: [], supersedes: [],
  features: [{ feature: "x", slug: "x", change: "modify", name: "x", before: "x", after: "y", intents: (extra.intents ?? []).map((i) => i.id) }], policy: { approvals: 1, submitterCanApprove: true }, ...extra,
});

async function withRepo(p, f, cli) {
  const root = mkdtempSync(join(tmpdir(), "lastro-wake-"));
  try {
    const file = join(root, ".lastro", "proposals", `${P}.json`);
    mkdirSync(join(root, ".lastro", "proposals"), { recursive: true });
    writeFileSync(join(root, "stub.mjs"), STUB);
    writeFileSync(join(root, ".lastro.yaml"), yamlOf({ enabled: true, cli: cli ?? `"${process.execPath}" "${join(root, "stub.mjs")}"` }, { review: { approvals: 1, submitterCanApprove: true } }));
    const save = (q) => writeFileSync(file, JSON.stringify(q));
    save(p);
    const ws = loadWorkspace(root, CLAUDE);
    keptNotice(ws); // the agent's own `lastro propose`: the hook takes the proposal as it starts
    return await f({ root, ws, p, save });
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** The background Stop hook of a conversation, looking every 2 ms; it gives up after `limit`. */
const stop = (root, session, limit = 5000, env = CLAUDE) => wait({ cwd: root, session_id: session }, env, { every: 2, limit });
const waiterOf = (ws) => {
  try {
    return JSON.parse(readFileSync(join(ws.dir, "plugin", "wake.json"), "utf8")).waiter;
  } catch {
    return undefined;
  }
};

const ACT = {
  none: () => {},
  approve: (p) => Object.assign(p.intents[0], approved),
  "approve-batch": (p) => p.intents.slice(0, 2).forEach((i) => Object.assign(i, approved)),
  reject: (p) => Object.assign(p.intents[0], { status: "rejected", reviewNote: `Not this (${ME})` }),
  amend: (p) => Object.assign(p.intents[0], { status: "amended", description: "Other text.", reviewNote: `edited (${ME})`, approvals: [ME] }),
  answer: (p) => Object.assign(p.decisions[0], { chosen: 1, answeredBy: ME }),
  comment: (p) => p.threads.push({ id: "T2", on: `${P}.I1`, by: ME, resolved: false, comments: [{ by: ME, text: "Why?" }] }),
  reply: (p) => p.threads[0].comments.push({ by: ME, text: "Still not clear" }),
};
const COMMAND = { approve: "approve I1", "approve-batch": "approve I1 I2", reject: "reject I1 'Not this'", amend: "amend I1 'Other text.'", answer: "answer D1 1", comment: "comment I1 'Why?'", reply: "reply T1 'Still not clear'" };

/** One review action, made while the conversation waits or before it stops, by the user in the app or by the agent from the chat. */
export function wakeAction({ action, last, working, own }) {
  const base = proposal({ intents: [intent(1), intent(2), intent(3, last ? approved : {})], decisions: [decision(action === "answer" ? undefined : 0)], threads: [{ id: "T1", on: `${P}.I1`, by: "sam", resolved: true, resolvedBy: "sam", comments: [{ by: "sam", text: "?" }] }] });
  // With `last`, everything but what this action settles is settled already.
  if (action === "reply") base.threads[0].resolved = false;
  if (last) base.intents.forEach((i, k) => (action === "answer" || k >= (action === "approve-batch" ? 2 : 1)) && Object.assign(i, approved));
  return withRepo(base, async ({ root, ws, p, save }) => {
    let notice;
    if (!working && !own) notice = stop(root, "a", action === "none" ? 20 : 5000);
    if (action !== "none") {
      ACT[action](p);
      save(p);
      if (own) recordOwn(ws, `lastro review ${P} --as ${ME} ${COMMAND[action]} --said "yes, I1"`);
    }
    notice ??= stop(root, "a", own || action === "none" ? 20 : 5000);
    const text = await notice;
    const again = await stop(root, "a", 10);
    return {
      wakes: text !== "",
      finished: text.includes("The review is finished"),
      remaining: text.includes(`Still waiting for ${ME}`),
      silent: text.includes("without writing to the user"),
      onlyThat: text.includes("change only the intents cited there") && text.includes("keeps its text and its approvals"),
      again: again !== "",
    };
  });
}

/** One or two conversations stop in the same folder; then something happens to one of them, and then the reviewer acts. */
export function wakeWaiter({ stops, after, draft }) {
  return withRepo(proposal({ intents: [intent(1)], status: draft ? "draft" : "open" }), async ({ root, ws, p, save }) => {
    const told = {};
    const waits = [];
    for (const s of stops.split("-then-")) {
      waits.push(stop(root, s, 1500).then((text) => (told[s] = text)));
      await pause(0);
    }
    if (after === "a-ends") handle("SessionEnd", { cwd: root, session_id: "a" }, CLAUDE);
    else if (after !== "nothing") handle("UserPromptSubmit", { cwd: root, session_id: after[0], prompt: "hi" }, CLAUDE);
    const waiting = waiterOf(ws)?.session ?? "none";
    ACT.approve(p);
    save(p);
    if (waiting === "none") await pause(10);
    await Promise.all(waits);
    return { waiting, told: ["a", "b"].find((s) => told[s]) ?? "none" };
  });
}

/** What the notice says after a set of actions, with approvals missing from other reviewers. */
export function wakeNotice({ answered, approved: approves, amended, rejected, commented, missing }) {
  const need = missing ? 2 : 1;
  const both = { status: "approved", approvals: need === 2 ? [ME, "bruno"] : [ME] };
  const before = proposal({ intents: [1, 2, 3, 4].map((n) => intent(n, both)), decisions: [decision(answered ? undefined : 0)], policy: { approvals: need, submitterCanApprove: true } });
  // Intents 5 and 6: this reviewer approved them and another approval is missing.
  before.intents.push(...[5, 6].slice(0, missing).map((n) => intent(n, approved)));
  if (approves) Object.assign(before.intents[0], { status: "proposed", approvals: need === 2 ? ["bruno"] : [] });
  return withRepo(before, async ({ root, p, save }) => {
    const text = stop(root, "a");
    if (approves) Object.assign(p.intents[0], both);
    if (amended) Object.assign(p.intents[1], { status: "amended", description: "Rewritten by the reviewer.", approvals: both.approvals });
    if (rejected) Object.assign(p.intents[2], { status: "rejected", approvals: [], reviewNote: `Out of scope (${ME})` });
    if (commented) p.threads.push({ id: "T1", on: `${P}.I4`, by: ME, resolved: false, comments: [{ by: ME, text: "What about returns?" }] });
    if (answered) Object.assign(p.decisions[0], { chosen: 1, answeredBy: ME });
    // The SDK gives the hash once everything is approved.
    if (!amended && !rejected && !commented && !missing) Object.assign(p, { hash: "sha256:1", status: "approved" });
    const acted = answered || approves || amended || rejected || commented;
    if (!acted) p.status = "closed"; // the wait ends with nothing to tell
    save(p);
    const t = await text;
    const cited = [[approves, 1], [amended, 2], [rejected, 3], [commented, 4]].filter(([on]) => on);
    return {
      names: cited.every(([, n]) => t.includes(`I${n} "Intent number ${n}"`)) && (!answered || t.includes('D1 "Which way"')),
      listsApproved: t.includes("- Approved I1"),
      hasAnswer: t.includes(': Two'),
      hasNewText: t.includes("New text: Rewritten by the reviewer."),
      hasReason: t.includes("Reason: Out of scope"),
      hasComment: t.includes("What about returns?"),
      saysDerive: t.includes(`derive ${P}`),
      saysTreat: t.includes("Treat each item above"),
      saysWait: t.includes("Wait for the other reviewers"),
      missingSaid: new RegExp(`${missing} approvals? (is|are) still missing`).test(t),
      approvesNothing: t.includes("This notice approves nothing") && t.includes(`status ${P}`),
      notPermission: t.includes("never permission for another action"),
    };
  });
}

const DEAD = spawnSync(process.execPath, ["-e", "0"]).pid;

/** The situation the review server gives the app, from what the plugin keeps. */
export function wakeStatus({ waiter, told }) {
  return withRepo(proposal({ intents: [intent(1)] }), ({ ws }) => {
    const at = new Date().toISOString();
    const w = waiter === "none" ? {} : { waiter: { session: "a", token: "t", at, pid: waiter === "dead" ? DEAD : process.pid, proposals: [waiter === "other-proposal" ? "other" : P] } };
    writeFileSync(join(ws.dir, "plugin", "wake.json"), JSON.stringify({ ...w, told: told ? { [P]: at } : {} }));
    const s = createReviewApi(ws.dir, { reviewer: { reviewer: ME, source: "env" } }).snapshot().wake[P];
    return { state: s.state, timed: s.at === at };
  });
}

/** Nobody could be woken: the notice waits for the next conversation opened or the next message, and comes once. */
export function wakeLater({ why, next }) {
  return withRepo(proposal({ intents: [intent(1)] }), async ({ root, p, save }) => {
    const waited = stop(root, "a", why === "seven-days" ? 0 : 2000, why === "codex" ? { LASTRO_HARNESS: "codex" } : CLAUDE);
    if (why === "closed") handle("SessionEnd", { cwd: root, session_id: "a" }, CLAUDE);
    else await waited;
    ACT.approve(p);
    save(p);
    const woke = (await waited) !== "";
    const env = why === "codex" ? { LASTRO_HARNESS: "codex" } : CLAUDE;
    const open = (session) => handle(next === "open" ? "SessionStart" : "UserPromptSubmit", { cwd: root, session_id: session, prompt: "hi" }, env).hookSpecificOutput?.additionalContext ?? "";
    const got = [open("b"), open("b"), open("c")].map((c) => c.includes("- Approved I1"));
    return { woke, delivered: got[0], times: Math.min(2, got.filter(Boolean).length) };
  });
}

const CLI = fileURLToPath(new URL("../../../sdks/typescript/dist/src/cli.js", import.meta.url));

/** The same action through the review app's API, on any server, and through the command line in another terminal. */
export function wakeSource({ source }) {
  return withRepo(proposal({ intents: [intent(1), intent(2)] }), async ({ root, ws }) => {
    const text = stop(root, "a", 20_000);
    if (source === "app") await createReviewApi(ws.dir, { reviewer: { reviewer: ME, source: "env" } }).review(P, ME, { type: "approve", intent: `${P}.I1` });
    else spawnSync(process.execPath, [CLI, "review", P, "--as", ME, "approve", "I1"], { cwd: root });
    const code = readFileSync(new URL("../scripts/wake.mjs", import.meta.url), "utf8");
    return { wakes: (await text).includes("- Approved I1"), ports: /node:(net|http|https|dgram)|\.listen\(/.test(code) ? 1 : 0 };
  });
}
