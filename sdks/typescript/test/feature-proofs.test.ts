// Proofs in each feature's folder (P-018), and proofs derived straight from the established features (P-004).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ProposalError, proofsFromFeatures, proveFeatures, regress, featureTargets, type Model, type ProofEntry, type Feature, type FeatureDeriveOut } from "../src/index.js";
import type { Expr } from "../src/spec/expr.js";
import { openWorkspace } from "../src/workspace.js";
import { main as cli } from "../src/cli.js";

// The repository root (the test runs compiled from sdks/typescript/dist/test/).
const REPO = fileURLToPath(new URL("../../../../", import.meta.url));

const MODEL: Model = {
  name: "shipping",
  inputs: { subtotal: { type: "int", min: 0, max: 200 }, member: { type: "bool" } },
  outputs: { fee: { type: "int", min: 0, max: 50 } },
};
const FREE: Expr = { op: "iff", args: [{ op: "eq", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "or", args: [{ var: "in.member" }, { op: "ge", args: [{ var: "in.subtotal" }, { const: 100 }] }] }] };
const uc = (slug: string, proofs: ProofEntry[] = []): Feature => ({ slug, name: slug, description: `What ${slug} does.`, proofs, history: [] });
const passed = (slug: string, feature: string): ProofEntry => ({ slug, name: "It holds", description: "It holds.", intent: "p-001.I1", feature, model: "shipping", subject: "shipping", check: { kind: "clause", ensures: FREE, assumptions: [] }, status: "passed" });
const answer = (feature: string, slug = "free-shipping"): FeatureDeriveOut["proofs"][number] => ({
  feature, slug, name: "Free shipping", description: "Members and orders of 100 or more ship free.", model: "shipping", subject: "shipping",
  kind: "clause", requires: "", ensures: JSON.stringify(FREE), assumptions: [], inputJson: "", expect: "",
});
const setup = { models: { shipping: MODEL }, subjects: ["shipping"] };

test("feature targets: every unproved feature by default; a named one with passed proofs is refused", () => {
  const cases = [uc("fee", [passed("it-holds", "fee")]), uc("coupons"), uc("refunds")];
  assert.deepEqual(featureTargets(cases).map((u) => u.slug), ["coupons", "refunds"]);
  assert.deepEqual(featureTargets(cases, ["refunds"]).map((u) => u.slug), ["refunds"]);
  assert.throws(() => featureTargets(cases, ["fee", "nope"]), (e: unknown) => e instanceof ProposalError && e.problems.length === 2 && /already has proofs/.test(e.problems[0]!));
});

test("derived proofs are named by their slug and feature; every target gets a proof or a reason, never both", () => {
  const pending: ProofEntry = { ...passed("old-guess", "coupons"), status: "failed" };
  delete pending.intent;
  const cases = [uc("coupons", [pending]), uc("refunds")];
  const d = proofsFromFeatures(cases, ["coupons", "refunds"], setup, { proofs: [answer("coupons"), answer("coupons", "member-ships-free")], unprovable: [{ feature: "refunds", reason: "no model expresses refunds" }] });
  assert.deepEqual(d.derived.map((x) => [x.slug, x.status, "intent" in x]), [["free-shipping", "pending", false], ["member-ships-free", "pending", false]]);
  assert.deepEqual(d.features.find((u) => u.slug === "coupons")!.proofs.map((x) => x.slug), ["free-shipping", "member-ships-free"]);
  assert.deepEqual(d.unprovable, [{ feature: "refunds", reason: "no model expresses refunds" }]);
  assert.throws(
    () => proofsFromFeatures(cases, ["coupons", "refunds"], setup, { proofs: [answer("nope"), { ...answer("coupons"), model: "nope" }], unprovable: [{ feature: "coupons", reason: "" }] }),
    (e: unknown) => e instanceof ProposalError && e.problems.length >= 4,
  );
  // A proof's slug is unique inside its feature.
  assert.throws(() => proofsFromFeatures(cases, ["coupons"], setup, { proofs: [answer("coupons"), answer("coupons")], unprovable: [] }), /two proofs have this slug/);
});

test("proving feature proofs: passing ones become regression tests; failing ones go to the user with the note", async () => {
  const pending: ProofEntry = { ...passed("free", "fee"), status: "pending" };
  delete pending.intent;
  const cases = [uc("fee", [pending])];
  const buggy = ({ subtotal, member }: { subtotal: number; member: boolean }) => ({ fee: member || subtotal > 100 ? 0 : 15 });
  const right = ({ subtotal, member }: { subtotal: number; member: boolean }) => ({ fee: member || subtotal >= 100 ? 0 : 15 });
  const bad = await proveFeatures(cases, { subjects: { shipping: buggy as never }, models: { shipping: MODEL } });
  assert.equal(bad.run.ok, false);
  assert.deepEqual(bad.run.failed, ["free"]);
  assert.match(bad.run.note!, /code is the reference/);
  assert.equal(bad.features[0]!.proofs[0]!.status, "failed");
  assert.deepEqual(bad.run.unproved, ["fee"]);
  // A failed proof is not a regression test.
  assert.deepEqual((await regress(bad.features, { subjects: { shipping: buggy as never }, models: { shipping: MODEL } })).outcomes, []);
  const good = await proveFeatures(bad.features, { subjects: { shipping: right as never }, models: { shipping: MODEL } });
  assert.equal(good.run.ok, true);
  assert.equal(good.run.note, undefined);
  assert.deepEqual(good.features[0]!.proofs.map((x) => [x.status, x.verdict]), [["passed", "proved"]]);
  const r = await regress(good.features, { subjects: { shipping: buggy as never }, models: { shipping: MODEL } });
  assert.deepEqual(r.regressions, ["free"]);
});

test("workspace: docs/features/<slug>/ holds <slug>.json and its proofs; the map lists the links; old layouts are not read", () => {
  const root = mkdtempSync(join(tmpdir(), "lastro-proofdir-"));
  const dir = join(root, ".lastro");
  mkdirSync(join(dir, "features", "fee-fee"), { recursive: true });
  // The old layouts have no reader.
  writeFileSync(join(dir, "features", "fee-fee", "feature.json"), JSON.stringify({ id: "F1", slug: "fee", name: "fee", description: "", history: [] }));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ subjects: {}, review: { approvals: 1 } }));
  const ws = openWorkspace(dir);
  assert.deepEqual(ws.features(), []);
  ws.writeFeature({ ...uc("fee", [passed("it-holds", "fee")]), surfaces: [{ kind: "command", name: "Quote", locator: "shop quote" }], dependsOn: ["cart"] });
  const folder = join(root, "docs", "features", "fee");
  assert.deepEqual(readdirSync(folder).sort(), ["fee.json", "proofs"]);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(folder, "fee.json"), "utf8"))), ["id", "slug", "name", "description", "history"]);
  assert.deepEqual(readdirSync(join(folder, "proofs")), ["it-holds.json"]);
  // The folder names the proof's feature: the file does not.
  assert.equal("feature" in JSON.parse(readFileSync(join(folder, "proofs", "it-holds.json"), "utf8")), false);
  // The links live only in the map.
  assert.deepEqual(JSON.parse(readFileSync(join(root, "docs", "features", "index.json"), "utf8")), {
    features: [{ id: "F1", slug: "fee", name: "fee", surfaces: [{ kind: "command", name: "Quote", locator: "shop quote" }], dependsOn: ["cart"] }],
  });
  assert.deepEqual(ws.features().map((u) => [u.slug, u.dependsOn, u.proofs.map((x) => [x.slug, x.feature])]), [["fee", ["cart"], [["it-holds", "fee"]]]]);
  // Features are flat: a feature folder nested in another is not a feature.
  mkdirSync(join(folder, "nested"), { recursive: true });
  writeFileSync(join(folder, "nested", "nested.json"), JSON.stringify({ slug: "nested", name: "nested", description: "", history: [] }));
  assert.deepEqual(ws.features().map((u) => u.slug), ["fee"]);
  // The after demonstrations replace the feature's current ones.
  writeFileSync(join(root, "shot.json"), "{}");
  ws.writeDemonstrations({ slug: "fee" }, [join(root, "shot.json")]);
  assert.deepEqual(readdirSync(join(folder, "demonstrations")), ["shot.json"]);
  // Dropping a proof deletes its file; removing the feature deletes its whole folder and its entry in the map.
  ws.writeFeature({ ...ws.features()[0]!, proofs: [passed("other", "fee")] });
  assert.deepEqual(readdirSync(join(folder, "proofs")), ["other.json"]);
  ws.removeFeature({ slug: "fee" });
  assert.equal(existsSync(folder), false);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "docs", "features", "index.json"), "utf8")), { features: [] });
});

test("cli: derive --features → prove --features → regress, the LLM step by handoff", async () => {
  const root = mkdtempSync(join(tmpdir(), "lastro-ucproofs-"));
  const dir = join(root, ".lastro");
  const ws = ["--dir", dir, "--llm", "handoff"];
  writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
  writeFileSync(join(root, "shipping.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal >= 100 ? 0 : 15 });\n");
  writeFileSync(join(root, "buggy.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal > 100 ? 0 : 15 });\n");
  assert.equal((await cli(["init", "--model", join(root, "model.json"), "--subject", "./buggy.mjs", ...ws])).code, 0);
  for (const u of [uc("charge-shipping"), uc("print-labels")]) {
    mkdirSync(join(root, "docs", "features", u.slug), { recursive: true });
    writeFileSync(join(root, "docs", "features", u.slug, `${u.slug}.json`), JSON.stringify({ ...u, proofs: undefined }));
  }

  let r = await cli(["derive", "--features", ...ws]);
  assert.equal(r.code, 3, JSON.stringify(r.body));
  const request = JSON.parse(readFileSync(r.body.request as string, "utf8")) as { user: string };
  assert.deepEqual((JSON.parse(request.user) as { featuresToProve: { slug: string }[] }).featuresToProve.map((x) => x.slug), ["charge-shipping", "print-labels"]);
  writeFileSync(r.body.answer as string, JSON.stringify({ proofs: [answer("charge-shipping")], unprovable: [{ feature: "print-labels", reason: "printing is external code" }] }));
  r = await cli(["derive", "--features", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(r.body.unprovable, [{ feature: "print-labels", reason: "printing is external code" }]);
  // Derived straight from a feature: into its folder, pending.
  assert.deepEqual(readdirSync(join(root, "docs", "features", "charge-shipping", "proofs")), ["free-shipping.json"]);
  assert.equal(JSON.parse(readFileSync(join(root, "docs", "features", "charge-shipping", "proofs", "free-shipping.json"), "utf8")).status, "pending");
  assert.deepEqual((await cli(["status", ...ws])).body.pendingProofs, ["free-shipping"]);

  // The code under proof is buggy: the proof fails and goes to the user, with the note.
  r = await cli(["prove", "--features", ...ws]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.body.failed, ["free-shipping"]);
  assert.match(String(r.body.note), /Do not change the code/);
  // The right code, named on the command line: the proof passes and becomes a regression test.
  r = await cli(["prove", "--features", join(root, "shipping.mjs"), ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(r.body.passed, ["free-shipping"]);
  assert.deepEqual(r.body.unproved, ["print-labels"]);
  r = await cli(["status", ...ws]);
  assert.equal(r.body.proofs, 1);
  assert.equal(r.body.pendingProofs, undefined);
  r = await cli(["regress", ...ws]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.body.regressions, ["free-shipping"]);
  // Proven now: its proofs change only through a proposal.
  r = await cli(["derive", "--features", "charge-shipping", ...ws]);
  assert.equal(r.code, 1);
  assert.match(JSON.stringify(r.body.problems), /charge-shipping already has proofs/);
});

// subject-paths-on-windows: URL.pathname of a file: URL is /C:/... on Windows, which Node reads as C:\C:\..., and it
// keeps %20 for a space. Every subject converts with fileURLToPath; this runs on any OS, so Linux CI catches a new one.
test("subjects turn file URLs into paths with fileURLToPath, never URL.pathname", () => {
  const dirs = ["sdks/typescript/subjects", "plugins/lastro/subjects", "apps/review/subjects"];
  const offenders = dirs.flatMap((d) =>
    readdirSync(join(REPO, d))
      .filter((f) => f.endsWith(".mjs") && /import\.meta\.url\)\s*\.pathname/.test(readFileSync(join(REPO, d, f), "utf8")))
      .map((f) => `${d}/${f}`),
  );
  assert.deepEqual(offenders, []);
});
