// The review in the chat (review-from-the-chat) as subjects Lastro can prove: the real handle() from scripts/, on a
// throwaway repository whose `lastro` CLI is a stub (status, ui and whoami; `lastro share` itself is proved in
// sdks/typescript/subjects/share.mjs). The models are in docs/models/.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle } from "../scripts/lastro-plugin.mjs";
import { yamlOf } from "../scripts/lib.mjs";

const STUB = `const a = process.argv.slice(2);
const out = (x) => console.log(JSON.stringify(x));
if (a[0] === "status" && a[1] && !a[1].startsWith("--")) out({ status: "status", pending: process.env.LASTRO_STUB_PENDING === "0" ? [] : ["shipping.I1"] });
else if (a[0] === "status") out({ status: "status", proposals: [{ slug: "shipping", status: "open" }] });
else if (a[0] === "ui") out({ status: "ui", url: "http://127.0.0.1:5175/#/proposals/shipping", pid: 4242, port: 5175 });
else if (a[0] === "whoami") out({ reviewer: "ana", avatar: "", source: "github" });
else out({});
`;
const ENV = { LASTRO_HARNESS: "claude", LASTRO_BROWSER: "none" };
const intent = { id: "shipping.I1", slug: "free", name: "Free over 100", description: "Orders of 100 ship free.", change: "add", feature: "charge", status: "proposed", approvals: [], provability: "formal", source: { quote: "free" }, replaces: [] };
const proposal = {
  slug: "shipping", name: "Shipping", status: "open", policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana",
  intents: [intent], decisions: [{ id: "D1", slug: "day", name: "Which day", question: "Which day?", options: [{ label: "Monday" }, { label: "Friday" }], intents: [] }],
  threads: [], proofs: [], notPromised: [], features: [{ feature: "charge", slug: "charge", change: "add", name: "Charge", intents: [intent.id] }],
};

function withRepo(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-chat-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "proposals"), { recursive: true });
    mkdirSync(join(dir, "demonstrations"), { recursive: true });
    writeFileSync(join(root, "stub.cjs"), STUB);
    const cli = `"${process.execPath}" "${join(root, "stub.cjs")}"`;
    writeFileSync(join(root, ".lastro.yaml"), yamlOf({ enabled: true, cli }, { review: { approvals: 1, submitterCanApprove: true } }));
    const write = (p) => writeFileSync(join(dir, "proposals", "shipping.json"), JSON.stringify(p));
    const demo = (text) => {
      writeFileSync(join(dir, "demonstrations", "after.txt"), text);
      writeFileSync(join(dir, "proposals", "shipping.demonstrations.json"), JSON.stringify({ proposal: "shipping", demonstrations: [{ intent: intent.id, kind: "terminal", title: "It ships", status: "built", before: [], after: [".lastro/demonstrations/after.txt"], rows: [], steps: [] }] }));
    };
    write(proposal);
    const hook = (event, input) => handle(event, { cwd: root, session_id: "s1", ...input }, ENV);
    const ran = (command) => hook("PostToolUse", { tool_name: "Bash", tool_input: { command } }).hookSpecificOutput?.additionalContext ?? "";
    return f({ root, dir, cli, write, demo, hook, ran });
  } finally {
    delete process.env.LASTRO_STUB_PENDING;
    rmSync(root, { recursive: true, force: true });
  }
}

const reworded = { ...proposal, intents: [{ ...intent, description: "Orders of 150 ship free." }] };

const approved = { ...proposal, status: "approved", hash: "h", intents: [{ ...intent, status: "approved", approvals: ["ana"] }], decisions: [{ ...proposal.decisions[0], chosen: 0 }] };
const proof = { slug: "free", name: "It is free", intent: intent.id, feature: "charge", status: "pending" };
const derived = { ...approved, status: "proving", proofs: [proof] };
const run = { ok: true, outcomes: [], regressions: [], notRun: [], replacedStillPass: [], unproved: [] };
/** What the document showed when it was published, and what the proposal is now. */
const VERSIONS = {
  none: [proposal, proposal],
  current: [proposal, proposal],
  "text-changed": [proposal, reworded],
  "demos-changed": [proposal, proposal],
  "decision-changed": [proposal, { ...proposal, decisions: [{ ...proposal.decisions[0], chosen: 1 }] }],
  approved: [proposal, approved],
  "proofs-derived": [approved, derived],
  "result-changed": [derived, { ...derived, status: "proved", proofs: [{ ...proof, status: "passed" }], lastRun: run }],
};
const URL_OF_IT = "https://docs.example.test/d/1";

// I3: one document per proposal, asked for once per version of anything it shows, always at its one address.
export function documentPost({ demos, document }) {
  return withRepo(({ dir, write, demo, ran }) => {
    const [then, now] = VERSIONS[document];
    const at = document === "none" ? {} : { document: { url: URL_OF_IT } };
    if (demos === "built" || document === "demos-changed") demo("free");
    if (document !== "none") {
      process.env.LASTRO_STUB_PENDING = then === proposal ? "1" : "0";
      write(then);
      ran("lastro share shipping");
      write({ ...then, ...at });
      if (ran("lastro status").includes("update the same document")) throw new Error("asked again for a version already published");
    }
    if (document === "demos-changed") demos === "built" ? demo("free, and faster") : rmSync(join(dir, "proposals", "shipping.demonstrations.json"));
    process.env.LASTRO_STUB_PENDING = now.status === "open" ? "1" : "0";
    write({ ...now, ...at });
    const context = ran("lastro status shipping");
    const asks = / share shipping`/.test(context);
    return {
      asks,
      sameDocument: context.includes(`update the same document, at ${URL_OF_IT}`) && context.includes("Never publish a second one"),
      sendsLink: context.includes("send its link in this conversation") && / share shipping --at <url>`/.test(context),
      textFallback: context.includes("If your app has no document tool, post the review as text"),
      uiOpen: context.includes("http://127.0.0.1:5175/#/proposals/shipping") || context.includes("The review is open in the review UI"),
      waits: context.includes("with the address, and wait") || context.includes("wait for the user"),
    };
  });
}

// I4: the agent is told that an id alone never cites an intent, whenever it is about to cite one.
export function citeRule({ moment }) {
  return withRepo(({ write, hook, ran }) => {
    let context;
    if (moment === "session-start") context = hook("SessionStart", {}).hookSpecificOutput.additionalContext;
    else if (moment === "review-open") context = ran("lastro status");
    else {
      process.env.LASTRO_STUB_PENDING = "0";
      const approved = { ...intent, status: "approved", approvals: ["ana"] };
      const proof = { slug: "free", intent: intent.id, feature: "charge", status: "passed" };
      write({ ...proposal, status: "proving", hash: "h", intents: [approved], decisions: [], proofs: [proof], lastRun: { ok: true, outcomes: [], regressions: [], notRun: [], replacedStillPass: [], unproved: [] }, unexpected: [{ id: "U1", intent: intent.id, input: {}, acceptedBy: [] }] });
      context = ran("lastro prove shipping");
    }
    return { rule: context.includes("an id alone, such as I15, is never enough"), command: / share \S+ --intents I15,I16`/.test(context) };
  });
}

const WORDS = { approve: ["approve I1", "aprovo a I1"], "approve-all": ["approve-all", "aprovo tudo"], reject: ["reject I1 'not now'", "rejeita a I1"], answer: ["answer D1 1", "na D1, sexta"] };
const MATCHER = JSON.parse(readFileSync(new URL("../hooks/hooks.json", import.meta.url), "utf8")).hooks.PreToolUse[0].matcher.split("|");

// I5: the answer is recorded without a prompt only when this conversation received the phrase after the current
// version was posted, and the command does nothing else; in any shell.
export function chatAnswerGuard({ tool, action, phrase, chained }) {
  return withRepo(({ cli, write, hook, ran }) => {
    const [args, said] = WORDS[action];
    const receive = () => hook("UserPromptSubmit", { prompt: `Vi tudo aqui.\n${said}` });
    const later = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3); // the next millisecond
    if (phrase === "before-posting") (receive(), later());
    ran("lastro share shipping");
    later();
    if (phrase === "in-chat" || phrase === "older-version") receive();
    if (phrase === "invented") hook("UserPromptSubmit", { prompt: `não, espera: ${said} só depois` });
    if (phrase === "older-version") write({ ...reworded, decisions: [{ ...proposal.decisions[0], question: "Which day of the week?" }] });
    const command = `${cli} review shipping ${args} --as ana${phrase === "none" ? "" : ` --said "${said}"`}${chained ? " && echo done" : ""}`;
    const out = hook("PreToolUse", { tool_name: tool, tool_input: { command } });
    return { decision: out.hookSpecificOutput?.permissionDecision ?? "none", hooked: MATCHER.includes(tool) };
  });
}

// instrucoes-dizem-o-que-o-lastro-faz I1: the agent is asked to build the demonstrations of the intents that wait
// for review and have none, before it asks the user to review. The review page opens at once all the same.
export function demonstrationsAsk({ proposal: state, first, second }) {
  return withRepo(({ dir, write, ran }) => {
    const approved = state === "approved";
    const intents = [intent, { ...intent, id: "shipping.I2", slug: "day", name: "By Friday" }].map((i) => (approved ? { ...i, status: "approved", approvals: ["ana"] } : i));
    write({ ...proposal, status: state, ...(approved ? { hash: "h", decisions: [] } : {}), intents });
    const list = [first, second].flatMap((status, k) => (status === "missing" ? [] : [{ intent: intents[k].id, kind: "terminal", title: "It ships", status, before: [], after: [], rows: [], steps: [] }]));
    if (list.length) writeFileSync(join(dir, "proposals", "shipping.demonstrations.json"), JSON.stringify({ proposal: "shipping", demonstrations: list }));
    process.env.LASTRO_STUB_PENDING = state === "open" ? "1" : "0";
    const context = ran("lastro propose docs/proposals/shipping.md");
    const ask = context.split("\n").find((l) => / demonstrate shipping`/.test(l)) ?? "";
    return {
      asks: ask.startsWith("Before asking the user to review"),
      // Whole ids: the line also holds the temp folder, whose random name can contain "I2".
      namesFirst: /\bI1\b/.test(ask),
      namesSecond: /\bI2\b/.test(ask),
      planned: ask.includes("the before from today's behavior and the after as planned"),
      opens: context.includes("Lastro started the review UI for shipping"),
    };
  });
}
