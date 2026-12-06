// Proofs in each feature's folder (P-018), and proofs derived straight from the established features (P-004).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProposalError, proofsFromFeatures, proveFeatures, regress, featureTargets, type Model, type ProofEntry, type Feature, type FeatureDeriveOut } from "../src/index.js";
import type { Expr } from "../src/spec/expr.js";
import { openWorkspace } from "../src/workspace.js";
import { main as cli } from "../src/cli.js";

const MODEL: Model = {
  name: "shipping",
  inputs: { subtotal: { type: "int", min: 0, max: 200 }, member: { type: "bool" } },
  outputs: { fee: { type: "int", min: 0, max: 50 } },
};
const FREE: Expr = { op: "iff", args: [{ op: "eq", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "or", args: [{ var: "in.member" }, { op: "ge", args: [{ var: "in.subtotal" }, { const: 100 }] }] }] };
const uc = (id: string, slug: string, proofs: ProofEntry[] = []): Feature => ({ id, slug, name: slug, description: `What ${slug} does.`, proofs, history: [] });
const passed = (id: string, feature: string): ProofEntry => ({ id, slug: "it-holds", name: "It holds", description: "It holds.", intent: "P-001.I-01", feature, model: "shipping", subject: "shipping", check: { kind: "clause", ensures: FREE, assumptions: [] }, status: "passed" });
const answer = (feature: string, slug = "free-shipping"): FeatureDeriveOut["proofs"][number] => ({
  feature, slug, name: "Free shipping", description: "Members and orders of 100 or more ship free.", model: "shipping", subject: "shipping",
  kind: "clause", requires: "", ensures: JSON.stringify(FREE), assumptions: [], inputJson: "", expect: "",
});
const setup = { models: { shipping: MODEL }, subjects: ["shipping"] };

test("feature targets: every unproved feature by default; a named one with passed proofs is refused", () => {
  const cases = [uc("F-001", "fee", [passed("P-001.PF-01", "F-001")]), uc("F-002", "coupons"), uc("F-003", "refunds")];
  assert.deepEqual(featureTargets(cases).map((u) => u.id), ["F-002", "F-003"]);
  assert.deepEqual(featureTargets(cases, ["F-003"]).map((u) => u.id), ["F-003"]);
  assert.throws(() => featureTargets(cases, ["F-001", "F-009"]), (e: unknown) => e instanceof ProposalError && e.problems.length === 2 && /already has proofs/.test(e.problems[0]!));
});

test("derived proofs are numbered inside their feature; every target gets a proof or a reason, never both", () => {
  const pending: ProofEntry = { ...passed("F-002.PF-01", "F-002"), status: "failed" };
  delete pending.intent;
  const cases = [uc("F-002", "coupons", [pending]), uc("F-003", "refunds")];
  const d = proofsFromFeatures(cases, ["F-002", "F-003"], setup, { proofs: [answer("F-002"), answer("F-002", "member-ships-free")], unprovable: [{ feature: "F-003", reason: "no model expresses refunds" }] });
  assert.deepEqual(d.derived.map((x) => [x.id, x.status, "intent" in x]), [["F-002.PF-02", "pending", false], ["F-002.PF-03", "pending", false]]);
  assert.deepEqual(d.features.find((u) => u.id === "F-002")!.proofs.map((x) => x.id), ["F-002.PF-02", "F-002.PF-03"]);
  assert.deepEqual(d.unprovable, [{ feature: "F-003", reason: "no model expresses refunds" }]);
  assert.throws(
    () => proofsFromFeatures(cases, ["F-002", "F-003"], setup, { proofs: [answer("F-009"), { ...answer("F-002"), model: "nope" }], unprovable: [{ feature: "F-002", reason: "" }] }),
    (e: unknown) => e instanceof ProposalError && e.problems.length >= 4,
  );
});

test("proving feature proofs: passing ones become regression tests; failing ones go to the user with the note", async () => {
  const pending: ProofEntry = { ...passed("F-001.PF-01", "F-001"), status: "pending" };
  delete pending.intent;
  const cases = [uc("F-001", "fee", [pending])];
  const buggy = ({ subtotal, member }: { subtotal: number; member: boolean }) => ({ fee: member || subtotal > 100 ? 0 : 15 });
  const right = ({ subtotal, member }: { subtotal: number; member: boolean }) => ({ fee: member || subtotal >= 100 ? 0 : 15 });
  const bad = await proveFeatures(cases, { subjects: { shipping: buggy as never }, models: { shipping: MODEL } });
  assert.equal(bad.run.ok, false);
  assert.deepEqual(bad.run.failed, ["F-001.PF-01"]);
  assert.match(bad.run.note!, /code is the reference/);
  assert.equal(bad.features[0]!.proofs[0]!.status, "failed");
  assert.deepEqual(bad.run.unproved, ["F-001"]);
  // A failed proof is not a regression test.
  assert.deepEqual((await regress(bad.features, { subjects: { shipping: buggy as never }, models: { shipping: MODEL } })).outcomes, []);
  const good = await proveFeatures(bad.features, { subjects: { shipping: right as never }, models: { shipping: MODEL } });
  assert.equal(good.run.ok, true);
  assert.equal(good.run.note, undefined);
  assert.deepEqual(good.features[0]!.proofs.map((x) => [x.status, x.verdict]), [["passed", "proved"]]);
  const r = await regress(good.features, { subjects: { shipping: buggy as never }, models: { shipping: MODEL } });
  assert.deepEqual(r.regressions, ["F-001.PF-01"]);
});

test("workspace: a folder per feature with its proofs inside; a flat feature file of the old layout is not read", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "lastro-proofdir-")), ".lastro");
  mkdirSync(join(dir, "features"), { recursive: true });
  // The old layout has no reader.
  writeFileSync(join(dir, "features", "F-009-old.json"), JSON.stringify(uc("F-009", "old", [passed("P-009.PF-01", "F-009")])));
  const ws = openWorkspace(dir);
  assert.deepEqual(ws.features(), []);
  ws.writeFeature(uc("F-001", "fee", [passed("P-001.PF-01", "F-001")]));
  const folder = join(dir, "features", "F-001-fee");
  assert.deepEqual(readdirSync(folder).sort(), ["feature.json", "proofs"]);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(folder, "feature.json"), "utf8"))), ["id", "slug", "name", "description", "history"]);
  assert.deepEqual(readdirSync(join(folder, "proofs")), ["P-001.PF-01-it-holds.json"]);
  // The folder names the proof's feature: the file does not.
  assert.equal("feature" in JSON.parse(readFileSync(join(folder, "proofs", "P-001.PF-01-it-holds.json"), "utf8")), false);
  assert.deepEqual(ws.features().map((u) => [u.id, u.proofs.map((x) => [x.id, x.feature])]), [["F-001", [["P-001.PF-01", "F-001"]]]]);
  // Features are flat: a feature folder nested in another is not a feature.
  mkdirSync(join(folder, "F-002-nested"), { recursive: true });
  writeFileSync(join(folder, "F-002-nested", "feature.json"), JSON.stringify({ id: "F-002", slug: "nested", name: "nested", description: "", history: [] }));
  assert.deepEqual(ws.features().map((u) => u.id), ["F-001"]);
  // Dropping a proof deletes its file; removing the feature deletes its whole folder.
  ws.writeFeature({ ...ws.features()[0]!, proofs: [passed("P-002.PF-01", "F-001")] });
  assert.deepEqual(readdirSync(join(folder, "proofs")), ["P-002.PF-01-it-holds.json"]);
  ws.removeFeature({ id: "F-001", slug: "fee" });
  assert.equal(existsSync(folder), false);
});

test("cli: derive --features → prove --features → regress, the LLM step by handoff", async () => {
  const root = mkdtempSync(join(tmpdir(), "lastro-ucproofs-"));
  const dir = join(root, ".lastro");
  const ws = ["--dir", dir, "--llm", "handoff"];
  writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
  writeFileSync(join(root, "shipping.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal >= 100 ? 0 : 15 });\n");
  writeFileSync(join(root, "buggy.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal > 100 ? 0 : 15 });\n");
  assert.equal((await cli(["init", "--model", join(root, "model.json"), "--subject", "./buggy.mjs", ...ws])).code, 0);
  mkdirSync(join(dir, "features"), { recursive: true });
  for (const u of [uc("F-001", "charge-shipping"), uc("F-002", "print-labels")]) {
    mkdirSync(join(dir, "features", `${u.id}-${u.slug}`), { recursive: true });
    writeFileSync(join(dir, "features", `${u.id}-${u.slug}`, "feature.json"), JSON.stringify({ ...u, proofs: undefined }));
  }

  let r = await cli(["derive", "--features", ...ws]);
  assert.equal(r.code, 3, JSON.stringify(r.body));
  const request = JSON.parse(readFileSync(r.body.request as string, "utf8")) as { user: string };
  assert.deepEqual((JSON.parse(request.user) as { featuresToProve: { id: string }[] }).featuresToProve.map((x) => x.id), ["F-001", "F-002"]);
  writeFileSync(r.body.answer as string, JSON.stringify({ proofs: [answer("F-001")], unprovable: [{ feature: "F-002", reason: "printing is external code" }] }));
  r = await cli(["derive", "--features", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(r.body.unprovable, [{ feature: "F-002", reason: "printing is external code" }]);
  // Derived straight from a feature: into its folder, pending.
  assert.deepEqual(readdirSync(join(dir, "features", "F-001-charge-shipping", "proofs")), ["F-001.PF-01-free-shipping.json"]);
  assert.equal(JSON.parse(readFileSync(join(dir, "features", "F-001-charge-shipping", "proofs", "F-001.PF-01-free-shipping.json"), "utf8")).status, "pending");
  assert.deepEqual((await cli(["status", ...ws])).body.pendingProofs, ["F-001.PF-01"]);

  // The code under proof is buggy: the proof fails and goes to the user, with the note.
  r = await cli(["prove", "--features", ...ws]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.body.failed, ["F-001.PF-01"]);
  assert.match(String(r.body.note), /Do not change the code/);
  // The right code, named on the command line: the proof passes and becomes a regression test.
  r = await cli(["prove", "--features", join(root, "shipping.mjs"), ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(r.body.passed, ["F-001.PF-01"]);
  assert.deepEqual(r.body.unproved, ["F-002"]);
  r = await cli(["status", ...ws]);
  assert.equal(r.body.proofs, 1);
  assert.equal(r.body.pendingProofs, undefined);
  r = await cli(["regress", ...ws]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.body.regressions, ["F-001.PF-01"]);
  // Proven now: its proofs change only through a proposal.
  r = await cli(["derive", "--features", "F-001", ...ws]);
  assert.equal(r.code, 1);
  assert.match(JSON.stringify(r.body.problems), /F-001 already has proofs/);
});
