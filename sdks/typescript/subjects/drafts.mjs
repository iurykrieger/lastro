// P-iterate-on-drafts-and-amend-until-merged as subjects Lastro can prove: drafts, linked pull requests, sealing,
// amendments (taking back an apply) and revisions, each through the real CLI (dist/src/cli.js, in process) on a
// throwaway workspace, answering the LLM steps by handoff. The models are in docs/models/M-dm_*.json.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../dist/src/cli.js";
import { isSealed, renderProposalReceipt } from "../dist/src/index.js";

const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const intent = (slug, description, feature = "echo", change = "add") => ({ slug, name: slug, description, change, feature, provability: "formal", beyondProofReason: "none", quote: "Return the input", replaces: [] });
const extraction = (intents, features) => ({ name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [], intents, features });
const ECHO = extraction([intent("echo-input", "y is always x.")], [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }]);
const PROOF = (intent, feature = "F-echo") => ({
  intent, feature, slug: "y-is-x", name: "y is x", description: "y is always x.", model: "toy", subject: "toy", kind: "clause",
  requires: "", ensures: JSON.stringify({ op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }), assumptions: [], inputJson: "", expect: "", replaces: [],
});

async function withRoot(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-drafts-subject-"));
  try {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\n");
    mkdirSync(join(root, "docs", "proposals"), { recursive: true });
    const dir = join(root, ".lastro");
    const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
    await cli("init", "--model", join(root, "model.json"), "--subject", "./echo.mjs");
    const md = (id) => join(root, "docs", "proposals", `${id}.md`);
    const record = (id) => JSON.parse(readFileSync(join(dir, "proposals", `${id}.json`), "utf8"));
    const put = (id, p) => writeFileSync(join(dir, "proposals", `${id}.json`), JSON.stringify(p, null, 2));
    const feature = (slug) => {
      try {
        return JSON.parse(readFileSync(join(root, "docs", "features", slug, `F-${slug}.json`), "utf8"));
      } catch {
        return undefined;
      }
    };
    return await f({ root, dir, cli, md, record, put, feature });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Runs a CLI command, answering each LLM handoff with `answer` until it stops asking. */
async function answering(cli, argv, answer) {
  for (let k = 0; k < 5; k++) {
    const r = await cli(...argv);
    if (r.code !== 3) return r;
    writeFileSync(r.body.answer, JSON.stringify(typeof answer === "function" ? answer(r.body.step) : answer));
  }
  throw new Error("the CLI kept asking");
}

/** Proposes `id` from its file, approves it, derives one proof per feature it adds or changes, and proves it. */
async function proved(c, id, answer, features = ["F-echo"]) {
  const r = await answering(c.cli, ["propose", c.md(id), "--as", "ana"], answer);
  if (r.code > 1) throw new Error(`propose failed: ${JSON.stringify(r.body)}`);
  await c.cli("review", id, "--as", "ana", "approve-all");
  const intents = c.record(id).intents;
  const d = await answering(c.cli, ["derive", id], () => ({ proofs: features.map((f) => ({ ...PROOF(intents[0].id, f), slug: `${id.toLowerCase()}-y-is-x` })), decisions: [] }));
  if (d.code !== 0) throw new Error(`derive failed: ${JSON.stringify(d.body)}`);
  const p = await c.cli("prove", id);
  if (p.code !== 0) throw new Error(`prove failed: ${JSON.stringify(p.body).slice(0, 400)}`);
}

// dm_draft: lastro draft, again on the same file, propose on it, and a review attempt on it.
export async function draft({ action, heading }) {
  return withRoot(async (c) => {
    const prose = (extra = "") => (heading ? `# Echo the input\n\nReturn the input unchanged.${extra}\n` : `Return the input unchanged, as it is.\n${extra}\n`);
    const file = join(c.root, "idea.md");
    writeFileSync(file, prose());
    const first = await c.cli("draft", file, "--as", "ana");
    const id = first.body.proposal.id;
    let r = first;
    if (action === "again") {
      writeFileSync(file, prose(" Mostly"));
      r = await c.cli("draft", file);
    } else if (action === "propose") r = await answering(c.cli, ["propose", c.md(id), "--as", "ana"], ECHO);
    let refused = false;
    if (action === "review") refused = (await c.cli("review", id, "--as", "ana", "approve-all")).code === 2;
    const p = c.record(id);
    const status = p.status === "draft" ? "draft" : p.status === "open" ? "open" : "refused";
    return {
      status,
      intents: Math.min(p.intents.length, 2),
      sameId: (r.body.proposal?.id ?? r.body.file?.match(/(P-[^\\/]+)\.json$/)?.[1]) === id && JSON.parse(JSON.stringify(c.record(id))).id === id,
      slugFromHeading: heading ? p.slug === "echo-the-input" : true,
      proseUpdated: action === "again" ? p.prose.includes("Mostly") && readFileSync(c.md(id), "utf8").includes("Mostly") : false,
      refused,
    };
  });
}

// dm_link: a first link (default state or a chosen one), then the same pull request again with --state merged, or another.
export async function link({ first, again }) {
  return withRoot(async (c) => {
    writeFileSync(join(c.root, "idea.md"), "# Echo\n\nReturn the input.\n");
    const id = (await c.cli("draft", join(c.root, "idea.md"))).body.proposal.id;
    const one = "https://example.com/pr/1";
    await c.cli("link", id, one, ...(first === "default" ? [] : ["--state", first]));
    if (again === "same") await c.cli("link", id, one, "--state", "merged");
    if (again === "other") await c.cli("link", id, "https://example.com/pr/2");
    const prs = c.record(id).pullRequests;
    return { count: prs.length, firstState: prs[0].state, firstIsFirst: prs[0].url === one };
  });
}

// dm_sealed: how many linked pull requests are open, merged and closed.
export function sealed({ open, merged, closed }) {
  const pullRequests = [
    ...Array.from({ length: closed }, (_, i) => ({ url: `c${i}`, state: "closed" })),
    ...Array.from({ length: merged }, (_, i) => ({ url: `m${i}`, state: "merged" })),
    ...Array.from({ length: open }, (_, i) => ({ url: `o${i}`, state: "open" })),
  ];
  return { sealed: isSealed({ pullRequests }) };
}

// dm_amend: P-change (adding, modifying or removing a feature next to the applied F-echo) brought to `status`, sealed
// or not, then proposed again with edited prose.
export async function amend({ status, sealed: seal, change }) {
  return withRoot(async (c) => {
    writeFileSync(c.md("P-echo"), "# Echo\n\nReturn the input unchanged.\n");
    await proved(c, "P-echo", ECHO);
    await c.cli("apply", "P-echo");
    const before = { echo: c.feature("echo"), other: c.feature("other") };
    const answer =
      change === "add"
        ? extraction([intent("other-input", "z is always x.", "other")], [{ slug: "other", change: "add", name: "Other", after: "The code returns its input as z." }])
        : change === "modify"
          ? extraction([intent("echo-twice", "y is always x, twice checked.", "echo", "modify")], [{ slug: "echo", change: "modify", name: "Echo", after: "The code returns its input unchanged, twice checked." }])
          : extraction([intent("drop-echo", "Echo is gone.", "echo", "remove")], [{ slug: "echo", change: "remove", name: "Echo", after: "" }]);
    writeFileSync(c.md("P-change"), "# Change\n\nReturn the input\n");
    if (status === "open") await answering(c.cli, ["propose", c.md("P-change"), "--as", "ana"], answer);
    else {
      await proved(c, "P-change", answer, change === "add" ? ["F-other"] : ["F-echo"]);
      if (status === "applied") await c.cli("apply", "P-change");
      if (status === "closed") c.put("P-change", { ...c.record("P-change"), status: "closed" });
    }
    if (seal) await c.cli("link", "P-change", "https://example.com/pr/9", "--state", "merged");
    const settled = { echo: JSON.stringify(c.feature("echo")), other: JSON.stringify(c.feature("other")) };
    writeFileSync(c.md("P-change"), "# Change\n\nReturn the input, now amended.\n");
    const r = await answering(c.cli, ["propose", c.md("P-change"), "--as", "ana"], answer);
    const after = { echo: c.feature("echo"), other: c.feature("other") };
    const extracted = r.code <= 1 && r.body.status === "proposed";
    const back = JSON.stringify(after.echo) === JSON.stringify(before.echo) && JSON.stringify(after.other) === JSON.stringify(before.other);
    const changed = JSON.stringify(after.echo) !== settled.echo || JSON.stringify(after.other) !== settled.other;
    return {
      extracted,
      sameId: extracted && r.body.proposal.id === "P-change" && !readFileSync(c.md("P-change"), "utf8").includes("P-change-2"),
      restored: changed && back,
      historyCleared: !(after.echo?.history ?? []).includes("P-change") && !(after.other?.history ?? []).includes("P-change"),
    };
  });
}

// dm_revisions: a proposal of two intents, extracted again with one intent added, changed or removed, or none.
export async function revisions({ edit }) {
  return withRoot(async (c) => {
    const two = [intent("echo-input", "y is always x."), intent("echo-range", "y stays within 0 to 9.")];
    const feat = [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }];
    writeFileSync(c.md("P-echo"), "# Echo\n\nReturn the input unchanged.\n");
    await answering(c.cli, ["propose", c.md("P-echo"), "--as", "ana"], extraction(two, feat));
    const next =
      edit === "add" ? [...two, intent("echo-zero", "0 echoes as 0.")] : edit === "change" ? [two[0], intent("echo-range", "y stays within 0 to 5.")] : edit === "remove" ? [two[0]] : two;
    writeFileSync(c.md("P-echo"), "# Echo\n\nReturn the input unchanged, edited.\n");
    await answering(c.cli, ["propose", c.md("P-echo"), "--as", "ana"], extraction(next, feat));
    const revs = c.record("P-echo").revisions ?? [];
    const last = revs.at(-1) ?? { added: [], changed: [], removed: [] };
    return { count: Math.min(revs.length, 3), added: Math.min(last.added.length, 1), changed: Math.min(last.changed.length, 1), removed: Math.min(last.removed.length, 1), firstKept: revs[0]?.n === 1 && revs[0].intents.length === 2 };
  });
}

// dm_status: lastro status of a draft or of a proposed proposal, with no pull request, an open one or a merged one.
export async function status({ draft: isDraft, prs }) {
  return withRoot(async (c) => {
    writeFileSync(c.md("P-echo"), "# Echo\n\nReturn the input unchanged.\n");
    if (isDraft) await c.cli("draft", c.md("P-echo"), "--as", "ana");
    else await answering(c.cli, ["propose", c.md("P-echo"), "--as", "ana"], ECHO);
    if (prs !== "none") await c.cli("link", "P-echo", "https://example.com/pr/1", "--state", prs);
    const b = (await c.cli("status", "P-echo")).body;
    const st = b.proposal.status;
    return {
      status: st === "draft" ? "draft" : st === "open" ? "open" : "other",
      pending: b.pending.length > 0,
      showsRevision: typeof b.revision === "number" && b.revision >= 1,
      showsPrs: Array.isArray(b.pullRequests) && b.pullRequests.length > 0 && typeof b.pullRequests[0].state === "string",
      sealedShown: typeof b.sealed === "boolean",
      sealed: b.sealed === true,
    };
  });
}

// dm_receipt: the receipt of a proposal at revision 1 with `prs` linked pull requests.
export function receipt({ prs }) {
  const urls = ["https://example.com/pr/1", "https://example.com/pr/2"].slice(0, prs);
  const p = {
    lastro: "proposal/v1", id: "P-echo", slug: "echo", name: "Echo", description: "x", status: "proving", submittedBy: "ana", prose: "x", baseline: "sha256:0",
    intents: [], features: [], decisions: [], threads: [], notPromised: [], policy: { approvals: 1, submitterCanApprove: true }, proofs: [], supersedes: [],
    revisions: [{ n: 1, at: "2026-12-27T00:00:00.000Z", by: "ana", prose: "x", intents: [], added: [], changed: [], removed: [] }],
    pullRequests: urls.map((url) => ({ url, state: "open" })),
  };
  const text = renderProposalReceipt(p, []);
  return {
    namesRevision: text.includes("Revision: **1**"),
    listsPrs: text.includes("Pull requests:") && urls.every((u) => text.includes(`${u} (open)`)),
    inOrder: urls.length < 2 || text.indexOf(urls[0]) < text.indexOf(urls[1]),
  };
}

// dm_cli: the exit code and JSON of draft and link, also with a bad state or no url.
export async function cli({ cmd }) {
  return withRoot(async (c) => {
    writeFileSync(join(c.root, "idea.md"), "# Echo\n\nReturn the input.\n");
    let r;
    if (cmd === "draft") r = await c.cli("draft", join(c.root, "idea.md"));
    else {
      await c.cli("draft", join(c.root, "idea.md"));
      r = cmd === "link" ? await c.cli("link", "P-echo", "https://example.com/pr/1") : cmd === "link-bad-state" ? await c.cli("link", "P-echo", "https://example.com/pr/1", "--state", "done") : await c.cli("link", "P-echo");
    }
    return { json: !!r.body && typeof r.body === "object" && !Array.isArray(r.body) && JSON.parse(JSON.stringify(r.body)) !== null, exit: Math.min(Math.max(r.code, 0), 3) };
  });
}
