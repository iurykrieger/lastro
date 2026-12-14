// P-025: intent kinds decide each intent's required demonstrations.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  INTENT_KINDS,
  KIND_REQUIRES,
  approveProposal,
  carryProposalReview,
  checkDemonstrations,
  demonstrateTargets,
  demonstrateUserPrompt,
  demonstrationGuides,
  previousReviewedIntents,
  proposalFromExtraction,
  requiredDemonstrations,
  reviewProposal,
  PROPOSE_SCHEMA,
  PROPOSE_SYSTEM,
  type DemonstrateTarget,
  type Proposal,
  type ProposeOut,
} from "../src/index.js";
import { main as cli } from "../src/cli.js";

const policy = { approvals: 1, submitterCanApprove: true };
const PROSE = "Orders of 100 or more ship free. Members always ship free.";
const extraction = (kinds: (string[] | undefined)[]): ProposeOut => ({
  name: "Shipping",
  slug: "shipping",
  description: "Shipping.",
  intents: [
    { slug: "free-over-100", name: "Free over 100", description: "Orders of 100 or more ship free.", change: "add", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Orders of 100 or more ship free.", replaces: [], ...(kinds[0] ? { kinds: kinds[0] } : {}) },
    { slug: "members-free", name: "Members free", description: "Members always ship free.", change: "add", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Members always ship free.", replaces: [], ...(kinds[1] ? { kinds: kinds[1] } : {}) },
  ],
  features: [{ slug: "charge-shipping", change: "add", name: "Charge shipping", after: "Orders of 100 or more and members ship free." }],
  decisions: [],
  notPromised: [],
});
const propose = (kinds: (string[] | undefined)[]) => proposalFromExtraction({ id: "P-001", prose: PROSE, submittedBy: "ana", features: [], policy }, extraction(kinds));

test("kinds: the fixed list and the demonstration each requires; required demonstrations are their union", () => {
  assert.deepEqual([...INTENT_KINDS], ["ui", "flow", "data", "logic", "lifecycle", "integration", "api", "command", "tests"]);
  assert.deepEqual(KIND_REQUIRES, { ui: "screenshot", flow: "recording", data: "data", logic: "examples", lifecycle: "statechart", integration: "sequence", api: "api", command: "terminal", tests: "terminal" });
  assert.deepEqual(requiredDemonstrations(["logic", "ui"]), ["screenshot", "examples"]);
  assert.deepEqual(requiredDemonstrations(["command", "tests"]), ["terminal"], "no type twice");
  assert.deepEqual(requiredDemonstrations([]), []);
  assert.deepEqual(requiredDemonstrations(undefined), []);
});

test("kinds: extraction records each intent's kinds under the hash, refuses unknown or empty ones, and reads intents without them", () => {
  assert.match(PROPOSE_SYSTEM, /- kinds: what the intent changes, from this fixed list/);
  const items = (PROPOSE_SCHEMA as { properties: { intents: { items: { required: string[]; properties: Record<string, unknown> } } } }).properties.intents.items;
  assert.ok(items.required.includes("kinds"));
  assert.deepEqual(items.properties.kinds, { type: "array", minItems: 1, items: { type: "string", enum: [...INTENT_KINDS] } });

  const p = propose([["logic", "ui"], ["logic"]]);
  assert.deepEqual(p.intents.map((i) => i.kinds), [["ui", "logic"], ["logic"]], "kinds are kept in the list's order");
  const hash = (q: Proposal) => approveProposal(reviewProposal(q, "ana").approveAll().done(), []).hash;
  assert.notEqual(hash(p), hash(propose([["ui"], ["logic"]])));
  assert.throws(() => propose([["screen"], ["logic"]]), /unknown kind "screen"/);
  assert.throws(() => propose([[], ["logic"]]), /at least one kind/);
  const old = propose([undefined, undefined]);
  assert.deepEqual(old.intents.map((i) => i.kinds), [undefined, undefined]);
});

test("kinds: a re-extraction shows the reviewed kinds, and a changed kind sends the intent back to review", () => {
  const reviewed = reviewProposal(propose([["ui"], ["logic"]]), "ana").approveAll().done();
  assert.deepEqual(previousReviewedIntents(reviewed).map((i) => i.kinds), [["ui"], ["logic"]]);
  const again = carryProposalReview(reviewed, propose([["ui"], ["logic"]]));
  assert.deepEqual(again.intents.map((i) => i.status), ["approved", "approved"]);
  const changed = carryProposalReview(reviewed, propose([["ui", "flow"], ["logic"]]));
  assert.deepEqual(changed.intents.map((i) => i.status), ["proposed", "approved"]);
});

test("kinds: Amend also edits an intent's kinds (D1)", () => {
  const p = reviewProposal(propose([["ui"], ["logic"]]), "bruno").amend("P-001.I-01", "Orders of 100 or more ship free.", { kinds: ["logic", "ui"] }).done();
  assert.deepEqual(p.intents[0]!.kinds, ["ui", "logic"]);
  assert.equal(p.intents[0]!.status, "amended");
  assert.throws(() => reviewProposal(p, "bruno").amend("P-001.I-01", "x", { kinds: ["screen"] }), /unknown kind "screen"/);
  assert.throws(() => reviewProposal(p, "bruno").amend("P-001.I-01", "x", { kinds: [] }), /at least one kind/);
});

const proposal = () => reviewProposal(propose([["ui", "logic"], undefined]), "ana").approveAll().done();
const demo = (intent: string, kind: string, status: string) => ({ intent, feature: "F-charge-shipping", kind, title: "t", status, before: [], after: status === "built" ? [".lastro/demonstrations/P-001/a.png"] : [], rows: [], tools: [], steps: status === "failed" ? [{ step: "start the app", ok: false, missing: "a browser" }] : [] });

test("kinds: demonstrate hands each intent's kinds, required demonstrations and the repository's guides to the agent", () => {
  const p = proposal();
  const targets = demonstrateTargets(p, { proposal: p.id, demonstrations: [] });
  assert.deepEqual(targets, [
    { intent: "P-001.I-01", feature: "F-charge-shipping", kinds: ["ui", "logic"], required: ["screenshot", "examples"] },
    { intent: "P-001.I-02", feature: "F-charge-shipping" },
  ]);
  const files: Record<string, string> = { "guides/D-screenshot.md": "# Screenshots here" };
  const guides = demonstrationGuides(targets, "guides/", (f) => files[f]);
  assert.deepEqual(guides, [
    { kind: "screenshot", path: "guides/D-screenshot.md", content: "# Screenshots here" },
    { kind: "examples", path: "guides/D-examples.md", content: "", missing: true },
  ]);
  const user = JSON.parse(demonstrateUserPrompt(p, targets, { tools: [] }, "build", guides));
  assert.deepEqual(user.guides, guides);
  assert.equal(user.task, "Build the targets.");
  const setup = JSON.parse(demonstrateUserPrompt(p, targets, { tools: [] }, "setup", guides));
  assert.match(setup.task, /write each guide marked missing in "guides" \(guides\/D-examples\.md\)/);
  assert.equal(JSON.parse(demonstrateUserPrompt(p, [{ intent: "P-001.I-02", feature: "F-charge-shipping" }], { tools: [] })).guides, undefined, "no kinds, no guides");
});

test("kinds: an answer without a demonstration of each required type is refused; failed with its steps counts", () => {
  const p = proposal();
  const targets: DemonstrateTarget[] = demonstrateTargets(p, { proposal: p.id, demonstrations: [] });
  const answer = (demos: unknown[]) => checkDemonstrations(p, targets, { demonstrations: demos as never, tools: [] });
  assert.throws(() => answer([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-02", "examples", "built")]), /P-001\.I-01: no examples demonstration, which its kinds require/);
  assert.throws(() => answer([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-01", "examples", "skipped"), demo("P-001.I-02", "examples", "built")]), /no examples demonstration/);
  assert.doesNotThrow(() => answer([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-01", "examples", "failed"), demo("P-001.I-02", "flowchart", "built")]));
  assert.doesNotThrow(() => answer([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-01", "examples", "built"), demo("P-001.I-01", "flowchart", "built"), demo("P-001.I-02", "terminal", "built")]), "other types are welcome");
});

test("kinds: the feature's global demonstration waits until every required demonstration is built", () => {
  const p = proposal();
  const global = (demos: ReturnType<typeof demo>[]) => demonstrateTargets(p, { proposal: p.id, demonstrations: demos as never }).some((t) => t.intent === "");
  assert.equal(global([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-02", "examples", "built")]), false, "examples still missing");
  assert.equal(global([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-01", "examples", "failed"), demo("P-001.I-02", "examples", "built")]), false, "examples failed");
  assert.equal(global([demo("P-001.I-01", "screenshot", "built"), demo("P-001.I-01", "examples", "built"), demo("P-001.I-02", "examples", "built")]), true);
});

test("cli: demonstrate reads the guides folder from .lastro/config.json and amend takes --kinds", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-kinds-"));
  const ws = ["--dir", join(dir, ".lastro"), "--llm", "handoff"];
  writeFileSync(join(dir, "prose.md"), PROSE);
  await cli(["init", ...ws]);
  let r = await cli(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  writeFileSync(r.body.answer as string, JSON.stringify(extraction([["ui"], ["logic"]])));
  r = await cli(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  r = await cli(["review", "P-shipping", "--as", "ana", "amend", "I-02", "Members always ship free.", "--kinds", "logic,command", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  r = await cli(["review", "P-shipping", "--as", "ana", "approve-all", ...ws]);
  const cfgFile = join(dir, ".lastro", "config.json");
  writeFileSync(cfgFile, JSON.stringify({ ...JSON.parse(readFileSync(cfgFile, "utf8")), demonstrations: { guides: "how/demos" } }));
  mkdirSync(join(dir, "how", "demos"), { recursive: true });
  writeFileSync(join(dir, "how", "demos", "D-screenshot.md"), "Start the app on port 5175.");
  r = await cli(["demonstrate", "P-shipping", ...ws]);
  assert.equal(r.code, 3, JSON.stringify(r.body));
  const user = JSON.parse(JSON.parse(readFileSync(r.body.request as string, "utf8")).user);
  assert.deepEqual(user.targets, [
    { intent: "P-shipping.I-01", feature: "F-charge-shipping", kinds: ["ui"], required: ["screenshot"] },
    { intent: "P-shipping.I-02", feature: "F-charge-shipping", kinds: ["logic", "command"], required: ["examples", "terminal"] },
  ]);
  assert.deepEqual(user.guides, [
    { kind: "screenshot", path: "how/demos/D-screenshot.md", content: "Start the app on port 5175." },
    { kind: "examples", path: "how/demos/D-examples.md", content: "", missing: true },
    { kind: "terminal", path: "how/demos/D-terminal.md", content: "", missing: true },
  ]);
});
