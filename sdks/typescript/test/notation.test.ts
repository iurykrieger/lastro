// The readable notation (P-010): proofs as rules next to the words they come from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ProposalError,
  approve,
  createArtifact,
  review,
  conditionCount,
  explainRun,
  hashOf,
  proofsFromFeatures,
  quoteTargets,
  quotesFromAnswer,
  renderProof,
  verify,
  type Model,
  type ProofEntry,
  type ProofPlan,
  type Feature,
  type FeatureDeriveOut,
} from "../src/index.js";
import type { Expr } from "../src/spec/expr.js";
import { openWorkspace } from "../src/workspace.js";
import { main as cli } from "../src/cli.js";

const MODEL: Model = {
  name: "shipping",
  inputs: { subtotal: { type: "int", min: 0, max: 200 }, member: { type: "bool" }, tier: { type: "enum", values: ["gold", "basic"] } },
  outputs: { fee: { type: "int", min: 0, max: 50 } },
};
const LABELED: Model = { ...MODEL, inputs: { ...MODEL.inputs, subtotal: { type: "int", min: 0, max: 200, label: "order subtotal" } }, outputs: { fee: { type: "int", min: 0, max: 50, label: "shipping fee" } } };
const v = (name: string): Expr => ({ var: name });
const c = (x: string | number | boolean): Expr => ({ const: x });
const op = (o: string, ...args: Expr[]): Expr => ({ op: o, args }) as Expr;

const FREE: Expr = op("iff", op("eq", v("out.fee"), c(0)), op("or", v("in.member"), op("ge", v("in.subtotal"), c(100))));
const clause = (ensures: Expr, requires?: Expr, because?: string[]): ProofEntry => ({
  id: "P-001.PF-01", slug: "free", name: "Free", description: "Free shipping.", intent: "P-001.I-01", feature: "F-001", model: "shipping", subject: "shipping",
  check: { kind: "clause", ...(requires ? { requires } : {}), ensures, assumptions: [] }, ...(because ? { because } : {}), status: "pending",
});

test("a clause renders as a when block and an ensures block, one condition per line", () => {
  const pr = clause(op("and", op("gt", v("out.fee"), c(0)), op("lt", v("out.fee"), c(50))), op("and", op("not", v("in.member")), op("lt", v("in.subtotal"), c(100))));
  assert.equal(
    renderProof(pr, MODEL).text,
    ["proof P-001.PF-01 on shipping", "when", "  not input.member", "  and input.subtotal < 100", "ensures", "  output.fee > 0", "  and output.fee < 50"].join("\n"),
  );
  assert.equal(conditionCount(pr.check), 4);
});

test("with several conditions in a block, an or, an implication or an if on a line is parenthesized; alone it is not", () => {
  const either = op("or", v("in.member"), op("ge", v("in.subtotal"), c(100)));
  const pr = clause(op("eq", v("out.fee"), c(0)), op("and", op("in", v("in.tier"), c("gold"), c("basic")), either, op("implies", v("in.member"), op("lt", v("in.subtotal"), c(5)))));
  assert.deepEqual(renderProof(pr, MODEL).text.split("\n").slice(1, 5), [
    "when",
    '  input.tier is one of {"gold", "basic"}',
    "  and (input.member or input.subtotal >= 100)",
    "  and (input.member implies input.subtotal < 5)",
  ]);
  assert.equal(renderProof(clause(op("eq", v("out.fee"), c(0)), either), MODEL).text.split("\n")[2], "  input.member or input.subtotal >= 100");
});

test("operators print as words or plain signs, with parentheses only where they are needed", () => {
  const r = (e: Expr) => renderProof(clause(e), MODEL).text.split("\n").slice(2).join("\n");
  assert.equal(r(FREE), "  output.fee = 0 exactly when input.member or input.subtotal >= 100");
  assert.equal(r(op("implies", v("in.member"), op("neq", v("out.fee"), c(5)))), "  input.member implies output.fee != 5");
  assert.equal(r(op("in", v("in.tier"), c("gold"), c("basic"))), '  input.tier is one of {"gold", "basic"}');
  assert.equal(r(op("eq", v("out.fee"), op("ite", v("in.member"), c(0), op("mul", c(2), op("add", v("in.subtotal"), c(1)))))), "  output.fee = (if input.member then 0 else 2 * (input.subtotal + 1))");
  assert.equal(r(op("eq", v("out.fee"), op("sub", op("sub", v("in.subtotal"), c(1)), op("sub", c(2), c(3))))), "  output.fee = input.subtotal - 1 - (2 - 3)");
  assert.equal(r(op("or", v("in.member"), op("and", v("in.member"), op("le", v("in.subtotal"), c(1))))), "  input.member or (input.member and input.subtotal <= 1)");
  assert.equal(r(op("not", op("or", v("in.member"), c(false)))), "  not (input.member or false)");
  assert.equal(r({ call: "free", args: [v("in.subtotal"), c('say "hi"')] }), '  free(input.subtotal, "say \\"hi\\"")');
});

test("labels print in place of names, and never change a hash or a verdict", () => {
  assert.equal(renderProof(clause(op("ge", v("out.fee"), c(0))), LABELED).text.split("\n")[2], '  output "shipping fee" >= 0');
  const plan = (model: Model): ProofPlan => ({ lastro: "proof-plan/v0", artifactHash: "", model, clauses: [{ id: "C1", intentIds: ["I1"], description: "", ensures: FREE }], assumptions: [], scenarios: [], beyondProof: [] });
  assert.deepEqual(explainRun(plan(LABELED), { member: true, subtotal: 0, tier: "gold" }, { fee: 0 }), explainRun(plan(MODEL), { member: true, subtotal: 0, tier: "gold" }, { fee: 0 }));
});

test("each quote prints as a comment above its condition, and the map points at the condition line", () => {
  const pr = clause(op("and", op("ge", v("out.fee"), c(0)), op("le", v("out.fee"), c(50))), undefined, ["never   negative", "at most 50"]);
  const r = renderProof(pr, MODEL);
  assert.equal(r.text, ["proof P-001.PF-01 on shipping", "ensures", '  -- "never negative"', "  output.fee >= 0", '  -- "at most 50"', "  and output.fee <= 50"].join("\n"));
  assert.deepEqual(r.lines, [{ line: 4, quote: "never   negative" }, { line: 6, quote: "at most 50" }]);
  // A proof with no quotes renders without comments.
  assert.ok(!renderProof(clause(FREE), MODEL).text.includes("--"));
});

test("a scenario renders as given (inputs sorted) and expect, with its one quote on top", () => {
  const pr: ProofEntry = { ...clause(FREE), check: { kind: "scenario", input: { tier: "gold", subtotal: 120, member: false }, expect: op("eq", v("out.fee"), c(0)) }, because: ["orders of 100 or more ship free"] };
  const r = renderProof(pr, MODEL);
  assert.equal(r.text, ["proof P-001.PF-01 on shipping", '-- "orders of 100 or more ship free"', "given", "  input.member = false", "  input.subtotal = 120", '  input.tier = "gold"', "expect", "  output.fee = 0"].join("\n"));
  assert.deepEqual(r.lines, [{ line: 3, quote: "orders of 100 or more ship free" }]);
});

const UC: Feature = { id: "F-001", slug: "fee", name: "Fee", description: "Members ship free. Orders of 100 or more ship free too.", proofs: [], history: [] };
const ans = (because: string[]): FeatureDeriveOut["proofs"][number] => ({
  feature: "F-001", slug: "free", name: "Free", description: "Free.", model: "shipping", subject: "shipping", kind: "clause", requires: "", ensures: JSON.stringify(FREE), assumptions: [], inputJson: "", expect: "", because,
});
const setup = { models: { shipping: MODEL }, subjects: ["shipping"] };

test("derive keeps quotes found in the text (as written there), and rejects a wrong count or a quote not in it", () => {
  const ok = proofsFromFeatures([UC], ["F-001"], setup, { proofs: [ans(["members  SHIP free"])], unprovable: [] });
  assert.deepEqual(ok.derived[0]!.because, ["Members ship free"]);
  assert.throws(() => proofsFromFeatures([UC], ["F-001"], setup, { proofs: [ans(["Members ship free", "extra"])], unprovable: [] }), (e: unknown) => e instanceof ProposalError && /needs 1 quote/.test(e.problems[0]!));
  assert.throws(() => proofsFromFeatures([UC], ["F-001"], setup, { proofs: [ans(["Everyone ships free"])], unprovable: [] }), (e: unknown) => e instanceof ProposalError && /is not in the text/.test(e.problems[0]!));
  // An answer from before quotes existed derives a proof without them.
  const { because: _b, ...old } = ans([]);
  assert.equal(proofsFromFeatures([UC], ["F-001"], setup, { proofs: [old as FeatureDeriveOut["proofs"][number]], unprovable: [] }).derived[0]!.because, undefined);
});

test("derive --quotes: only proofs with no quotes, quoted from their intent (else the feature), and only because changes", () => {
  const quoted = { ...clause(FREE, undefined, ["x"]), id: "F-001.PF-01" };
  const bare = { ...clause(FREE), id: "F-001.PF-02", intent: "P-001.I-01", status: "passed" as const };
  const own = { ...clause(FREE), id: "F-001.PF-03", intent: undefined, status: "passed" as const };
  const cases = [{ ...UC, proofs: [quoted, bare, own] }];
  const proposals = [{ intents: [{ id: "P-001.I-01", description: "Gold members never pay shipping." }] }] as never;
  const targets = quoteTargets(cases, proposals);
  assert.deepEqual(targets.map((t) => [t.proof.id, t.text]), [["F-001.PF-02", "Gold members never pay shipping."], ["F-001.PF-03", UC.description]]);
  const out = quotesFromAnswer(cases, targets, { proofs: [{ proof: "F-001.PF-02", because: ["never pay shipping"] }, { proof: "F-001.PF-03", because: ["ship free too"] }] });
  assert.deepEqual(out.quoted, ["F-001.PF-02", "F-001.PF-03"]);
  const after = out.features[0]!.proofs;
  assert.deepEqual(after.map((x) => x.because), [["x"], ["never pay shipping"], ["ship free too"]]);
  assert.deepEqual(after.map((x) => x.check), cases[0]!.proofs.map((x) => x.check));
  assert.throws(() => quotesFromAnswer(cases, targets, { proofs: [{ proof: "F-001.PF-02", because: ["nope"] }] }), (e: unknown) => e instanceof ProposalError && e.problems.length === 2);
});

test("the verdict does not depend on labels", async () => {
  const subject = (i: Record<string, unknown>) => ({ fee: i.member || (i.subtotal as number) >= 100 ? 0 : 5 });
  const a = approve(review(createArtifact("Free shipping for members and big orders.", [{ statement: "free", kind: "behavior", provability: "formal", quote: "Free shipping" }])).approveAll().done());
  const plan = (model: Model): ProofPlan => ({ lastro: "proof-plan/v0", artifactHash: a.hash!, model, clauses: [{ id: "C1", intentIds: ["I1"], description: "free", ensures: FREE }], assumptions: [], scenarios: [], beyondProof: [] });
  const r1 = await verify(a, plan(MODEL), { subject: subject as never });
  const r2 = await verify(a, plan(LABELED), { subject: subject as never });
  assert.equal(r1.clauses[0]!.verdict, "proved");
  assert.equal(r2.clauses[0]!.verdict, "proved");
  assert.equal(r1.planHash, r2.planHash);
});

test("lastro show prints the notation, from a feature's proofs/ or a proposal; --json adds the line-to-quote map", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-show-"));
  const ws = openWorkspace(join(dir, ".lastro"));
  mkdirSync(join(dir, ".lastro"), { recursive: true });
  writeFileSync(join(dir, ".lastro.yaml"), "");
  ws.writeConfig({ models: { shipping: LABELED }, subjects: {} });
  ws.writeFeature({ ...UC, proofs: [{ ...clause(FREE, undefined, ["Members ship free"]), id: "F-001.PF-01", intent: undefined, status: "passed" }] });
  const out = await cli(["show", "F-001.PF-01", "--dir", join(dir, ".lastro")]);
  assert.equal(out.code, 0);
  assert.equal(out.body.text, ["proof F-001.PF-01 on shipping", "ensures", '  -- "Members ship free"', '  output "shipping fee" = 0 exactly when input.member or input "order subtotal" >= 100'].join("\n"));
  assert.equal(out.body.lines, undefined);
  const json = await cli(["show", "F-001.PF-01", "--json", "--dir", join(dir, ".lastro")]);
  assert.deepEqual(json.body.lines, [{ line: 4, quote: "Members ship free" }]);
  const missing = await cli(["show", "F-009.PF-01", "--dir", join(dir, ".lastro")]);
  assert.equal(missing.code, 1);
  assert.ok(readFileSync(join(dir, "docs", "models", "M-shipping.json"), "utf8").includes("order subtotal"));
});
