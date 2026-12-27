import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ArtifactError,
  D,
  L,
  PlanError,
  checkConsistency,
  createArtifact,
  explainRun,
  approve,
  hashOf,
  isApproved,
  review,
  toSmtLib,
  validateExpr,
  validatePlan,
  verify,
  type IntentArtifact,
  type ProofPlan,
} from "../src/index.js";
import { sha256Hex } from "../src/sha256.js";
import { GENERATED_MARK, proseOf } from "../src/proposal-doc.js";
import { knownFeatureFields } from "./feature-file.js";
import { existsSync, readFileSync } from "node:fs";
import { readProjectConfig } from "../src/config.js";
import { exploreMachine, loadRustProver, machinesAgree, tabulate, type Env, type Expr, type MachineClause, type MachineModel, type StepRow } from "../src/index.js";
import { BUGS, FIXED_I5, LOGIN_SOURCE, MODEL, compileLogin, deriveLoginPlan, extractLogin, makeLogin, plantBug } from "../examples/login/login.js";

function reviewed(opts: { d1?: number; fixI5?: boolean } = {}): IntentArtifact {
  let r = review(extractLogin()).approveAll().answer("D1", opts.d1 ?? 0).answer("D2", 0);
  if (opts.fixI5 !== false) r = r.amend("I5", FIXED_I5);
  return approve(r.done());
}

test("sha256 matches the standard test vectors", () => {
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

test("quotes must anchor to the prose (intent map)", () => {
  assert.throws(
    () => createArtifact("only the right password", [{ statement: "x", kind: "behavior", provability: "formal", quote: "something not in the prose" }]),
    ArtifactError,
  );
  const a = extractLogin();
  const i1 = a.intents[0]!;
  assert.equal(a.prose.slice(i1.source.start, i1.source.end), i1.source.quote);
});

test("approve requires every intent reviewed and every decision answered", () => {
  assert.throws(() => approve(extractLogin()), ArtifactError);
  assert.throws(() => approve(review(extractLogin()).approveAll().done()), /D1 unanswered/);
  const f = reviewed();
  assert.ok(f.hash?.startsWith("sha256:"));
  assert.ok(isApproved(f));
  const tampered = structuredClone(f);
  tampered.intents[0]!.statement = "something else";
  assert.equal(isApproved(tampered), false);
});

test("the correct login is proved; beyond-proof intents are reported, not hidden", async () => {
  const a = reviewed();
  const plan = deriveLoginPlan(a);
  assert.deepEqual(validatePlan(a, plan), []);
  const report = await verify(a, plan, { subject: makeLogin() });
  assert.equal(report.ok, true);
  assert.ok(report.clauses.every((c) => c.verdict === "proved" && c.method === "exhaustive"));
  assert.equal(report.summary["beyond-proof"], 2);
  assert.equal(report.intents.find((i) => i.intentId === "I1")!.verdict, "proved-under-assumptions");
  assert.ok(report.scenarios.every((s) => s.status === "passed"));
});

test("every planted bug is rejected with a counterexample", async () => {
  const a = reviewed();
  const plan = deriveLoginPlan(a);
  for (const bug of BUGS) {
    const report = await verify(a, plan, { subject: makeLogin(bug.id) });
    assert.equal(report.ok, false, `bug ${bug.id} should be caught`);
    const failed = report.clauses.filter((c) => c.verdict === "violated");
    assert.ok(failed.length > 0, bug.id);
    assert.ok(failed.every((c) => c.counterexample), bug.id);
  }
});

test("one-way spec: no formal clause fails on 'refuse everyone', but vacuity and scenarios expose it", async () => {
  const oneWay = reviewed({ d1: 1 });
  const r1 = await verify(oneWay, deriveLoginPlan(oneWay), { subject: makeLogin("refuse-everyone") });
  assert.equal(r1.clauses.filter((c) => c.verdict === "violated").length, 0, "the proof alone accepts a login that refuses everyone");
  assert.ok(r1.clauses.some((c) => c.verdict === "vacuous"), "clauses guarded by 'a token was issued' hold vacuously");
  assert.equal(r1.ok, false);
  const bothWays = reviewed({ d1: 0 });
  const r2 = await verify(bothWays, deriveLoginPlan(bothWays), { subject: makeLogin("refuse-everyone") });
  assert.ok(r2.clauses.some((c) => c.verdict === "violated"), "the both-ways clause rejects it formally");
});

test("an intent the AI misread and nobody fixed shows up as violated", async () => {
  const a = reviewed({ fixI5: false });
  const report = await verify(a, deriveLoginPlan(a), { subject: makeLogin() });
  assert.equal(report.intents.find((i) => i.intentId === "I5")!.verdict, "violated");
});

test("rejected intents cannot be built, and the plan is bound to the artifact hash", () => {
  const a = approve(review(extractLogin()).approveAll().reject("I5", "out of scope").answer("D1", 0).answer("D2", 0).done());
  const plan = deriveLoginPlan(reviewed());
  assert.throws(() => validatePlan(a, plan), PlanError);
  const own = deriveLoginPlan(a);
  assert.deepEqual(validatePlan(a, own), []);
});

function tinyPlan(clauses: ProofPlan["clauses"], inputs = { x: D.int(0, 9) }): { a: IntentArtifact; plan: ProofPlan } {
  const a = approve(review(createArtifact("x doubles", [{ statement: "y = 2x", kind: "behavior", provability: "formal", quote: "x doubles" }])).approveAll().done());
  return {
    a,
    plan: { lastro: "proof-plan/v0", artifactHash: a.hash!, model: { name: "double", inputs, outputs: { y: D.int(-1000, 10_000_000) } }, clauses, assumptions: [], scenarios: [], beyondProof: [] },
  };
}

test("weak (tautological) and vacuous clauses are flagged", async () => {
  const { a, plan } = tinyPlan([
    { id: "C1", intentIds: ["I1"], description: "tautology", ensures: L.or(L.ge(L.out("y"), 0), L.lt(L.out("y"), 0)) },
    { id: "C2", intentIds: ["I1"], description: "never applies", requires: L.gt(L.in("x"), 100), ensures: L.eq(L.out("y"), 0) },
    { id: "C3", intentIds: ["I1"], description: "y = 2x", ensures: L.eq(L.out("y"), { op: "mul", args: [L.c(2), L.in("x")] }) },
  ]);
  const r = await verify(a, plan, { subject: (i) => ({ y: 2 * (i.x as number) }) });
  assert.equal(r.clauses[0]!.verdict, "weak");
  assert.equal(r.clauses[1]!.verdict, "vacuous");
  assert.equal(r.clauses[2]!.verdict, "proved");
});

test("large domains fall back to seeded sampling with a quantified bound", async () => {
  const { a, plan } = tinyPlan(
    [{ id: "C1", intentIds: ["I1"], description: "y = 2x", ensures: L.eq(L.out("y"), { op: "mul", args: [L.c(2), L.in("x")] }) }],
    { x: D.int(0, 1_000_000) },
  );
  const r = await verify(a, plan, { subject: (i) => ({ y: 2 * (i.x as number) }), samples: 3000 });
  assert.equal(r.clauses[0]!.verdict, "evidenced");
  assert.equal(r.clauses[0]!.failureRateUpperBound95, 0.001);
  const again = await verify(a, plan, { subject: (i) => ({ y: 2 * (i.x as number) }), samples: 3000 });
  assert.equal(hashOf(again.clauses), hashOf(r.clauses), "same seed, same verdict");
});

test("a production trace can contradict a model proof (broken trusted piece)", async () => {
  const a = reviewed();
  const plan = deriveLoginPlan(a);
  const report = await verify(a, plan, {
    subject: makeLogin(),
    traces: [{ ref: "req-123", input: { sends: "email", accountFound: true, password: "wrong", infra: "ok" }, output: { status: 200, token: true, role: "customer" } }],
  });
  const c5 = report.clauses.find((c) => c.traceViolation);
  assert.ok(c5);
  assert.match(c5!.note ?? "", /trusted piece/);
});

test("contradictory clauses come back as a decision card", () => {
  const { plan } = tinyPlan([
    { id: "C1", intentIds: ["I1"], description: "y is 1 when x=3", requires: L.eq(L.in("x"), 3), ensures: L.eq(L.out("y"), 1) },
    { id: "C2", intentIds: ["I1"], description: "y is 2 when x=3", requires: L.eq(L.in("x"), 3), ensures: L.eq(L.out("y"), 2) },
  ]);
  plan.model.outputs = { y: D.int(0, 5) };
  const cards = checkConsistency(plan);
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0]!.options.map((o) => o.label), ["Relax C1", "Relax C2"]);
});

test("a clause with no if-part applies to every input in the consistency check", () => {
  const { plan } = tinyPlan([
    { id: "C1", intentIds: ["I1"], description: "y is always 1", ensures: L.eq(L.out("y"), 1) },
    { id: "C2", intentIds: ["I1"], description: "y is 2 when x=3", requires: L.eq(L.in("x"), 3), ensures: L.eq(L.out("y"), 2) },
  ]);
  plan.model.outputs = { y: D.int(0, 5) };
  const cards = checkConsistency(plan);
  assert.equal(cards.length, 1);
  assert.match(cards[0]!.question, /^Clauses C1,C2 cannot all hold for input \{"x":3\}/);
});

test("explainRun classifies each clause for a single run", () => {
  const plan = deriveLoginPlan(reviewed());
  const input = { sends: "email", accountFound: true, password: "right", infra: "ok" };
  const ex = explainRun(plan, input, makeLogin()(input));
  assert.ok(ex.every((e) => e.status !== "fails"));
  assert.ok(ex.some((e) => e.status === "holds") && ex.some((e) => e.status === "if-part-false"));
});

test("LSL validation rejects unknown variables; SMT-LIB export is well-formed", () => {
  assert.ok(validateExpr(L.eq(L.in("nope"), 1), MODEL).length > 0);
  assert.deepEqual(validateExpr(L.eq(L.in("sends"), "email"), MODEL), []);
  const plan = deriveLoginPlan(reviewed());
  const smt = toSmtLib(plan.model, plan.clauses[0]!);
  assert.match(smt, /\(assert \(not /);
  assert.match(smt, /\(check-sat\)/);
  assert.equal((smt.match(/\(/g) ?? []).length, (smt.match(/\)/g) ?? []).length);
});

test("bug patches apply cleanly and compiled source matches the reference", () => {
  for (const b of BUGS) assert.notEqual(plantBug(LOGIN_SOURCE, b.id), LOGIN_SOURCE, b.id);
  const ref = compileLogin(LOGIN_SOURCE);
  const steps: { name: string }[] = [];
  const out = ref({ sends: "both", accountFound: true, password: "right", infra: "ok" }, steps as never);
  assert.deepEqual(out, { status: 200, token: true, role: "customer" });
  assert.equal(steps.length, 5);
});

const WASM = new URL("../../wasm/lastro_core.wasm", import.meta.url);

test("Rust prover (WASM) agrees with the TypeScript engine on every bug", { skip: !existsSync(WASM) && "run `npm run wasm` first" }, async () => {
  const prover = await loadRustProver(readFileSync(WASM));
  const a = reviewed();
  const plan = deriveLoginPlan(a);
  for (const bug of [undefined, ...BUGS.map((b) => b.id)]) {
    const subject = makeLogin(bug);
    const ts = await verify(a, plan, { subject });
    const rs = prover.prove(plan, await tabulate(plan.model, subject));
    assert.equal(rs.coverage.complete, true);
    assert.equal(rs.coverage.space, 72);
    for (const c of ts.clauses) assert.equal(rs.clauses.find((x) => x.clauseId === c.clauseId)!.verdict, c.verdict, `${bug ?? "reference"} ${c.clauseId}`);
    assert.equal(rs.ok, ts.clauses.every((c) => c.verdict === "proved"), bug ?? "reference");
  }
});

test("Rust prover refuses to call a partial table a proof", { skip: !existsSync(WASM) && "run `npm run wasm` first" }, async () => {
  const prover = await loadRustProver(readFileSync(WASM));
  const plan = deriveLoginPlan(reviewed());
  const table = (await tabulate(plan.model, makeLogin())).slice(0, 50);
  const rs = prover.prove(plan, table);
  assert.equal(rs.coverage.complete, false);
  assert.equal(rs.coverage.missing, 22);
  assert.ok(rs.clauses.every((c) => c.verdict !== "proved"));
});

// ---------------------------------------------------------------------------
// LLM steps over a fake transport, and re-extraction
// ---------------------------------------------------------------------------

import { LlmIntentExtractor, LlmProofDeriver, carryReview, type AskJson } from "../src/index.js";

function reviewedLogin(): IntentArtifact {
  const a = extractLogin();
  for (const it of a.intents) it.status = "approved";
  const i5 = a.intents.find((i) => i.id === "I5")!;
  i5.originalStatement = i5.statement;
  i5.statement = FIXED_I5;
  i5.status = "amended";
  for (const d of a.decisions) d.chosen = d.recommended;
  return a;
}

test("carryReview keeps verdicts for unchanged intents and reapplies amendments", () => {
  const before = reviewedLogin();
  const prose = before.prose.replace("a database failure gets 500", "a database failure gets 503");
  const fresh = extractLogin(prose.replace("gets 503", "gets 500")); // same wording, re-extracted
  const next = carryReview(before, fresh);
  assert.ok(next.intents.every((i) => i.status !== "proposed"), "nothing changed, nothing to review");
  const i5 = next.intents.find((i) => i.id === "I5")!;
  assert.equal(i5.status, "amended");
  assert.equal(i5.statement, FIXED_I5);
  assert.deepEqual(next.decisions.map((d) => d.chosen), [0, 0]);

  fresh.intents[6]!.statement = "A database failure gets 503 and no token.";
  const changed = carryReview(before, fresh);
  assert.deepEqual(changed.intents.filter((i) => i.status === "proposed").map((i) => i.id), ["I7"]);
});

test("LLM steps turn JSON answers into checked Lastro objects", async () => {
  const approved = approve(reviewedLogin());
  const reference = deriveLoginPlan(approved);
  const answers: Record<string, unknown> = {
    extract: {
      intents: [{ statement: "Only the right password gets a token.", kind: "invariant", provability: "formal", beyondProofReason: "none", quote: "only the right password gets a token" }],
      decisions: [],
      notPromised: [],
    },
    derive: {
      clauses: reference.clauses.map((c) => ({ ...c, requires: c.requires ? JSON.stringify(c.requires) : "", ensures: JSON.stringify(c.ensures), assumes: c.assumes ?? [] })),
      assumptions: reference.assumptions,
      scenarios: reference.scenarios.map((s) => ({ ...s, inputJson: JSON.stringify(s.input), expect: JSON.stringify(s.expect) })),
      beyondProof: reference.beyondProof,
    },
  };
  const ask: AskJson = async ({ step }) => answers[step];

  const extracted = await new LlmIntentExtractor(ask).extract(approved.prose);
  assert.equal(extracted.intents[0]!.source.quote, "only the right password gets a token");

  const plan = await new LlmProofDeriver(ask).derive(approved, MODEL);
  validatePlan(approved, plan);
  const report = await verify(approved, plan, { subject: makeLogin() });
  assert.equal(report.ok, true);

  // A derivation that references a variable outside the model is refused.
  (answers.derive as { clauses: { ensures: string }[] }).clauses[0]!.ensures = JSON.stringify({ var: "out.cookie" });
  await assert.rejects(new LlmProofDeriver(ask).derive(approved, MODEL), /cookie/);
});

// ---------------------------------------------------------------------------
// The pipeline facade: two reviewers, contradictions as decisions, agent loop
// ---------------------------------------------------------------------------

import { agentFeedback, createLastro, raiseDecisions } from "../src/index.js";

function loginPipeline(requiredApprovals?: number) {
  return createLastro({
    model: MODEL,
    extractor: { extract: async (prose: string) => extractLogin(prose) },
    deriver: { derive: async (a: IntentArtifact) => deriveLoginPlan(a) },
    ...(requiredApprovals ? { requiredApprovals } : {}),
  });
}

test("pipeline: one approval by default", async () => {
  const lastro = loginPipeline();
  const a = lastro.review(await lastro.plan(extractLogin().prose), "ana").approveAll().amend("I5", FIXED_I5).answer("D1", 0).answer("D2", 0).done();
  assert.deepEqual(lastro.pending(a), []);
});

test("pipeline: a policy of two approvals needs two distinct reviewers before the spec", async () => {
  const lastro = loginPipeline(2);
  let a = await lastro.plan(extractLogin().prose);
  a = lastro.review(a, "ana").approveAll().amend("I5", FIXED_I5).answer("D1", 0).answer("D2", 0).done();
  assert.ok(lastro.pending(a).some((p) => /I1 needs 1 more approval/.test(p)));
  await assert.rejects(lastro.spec(a));
  // Ana's amendment resets I5: Bruno must approve the new wording too.
  a = lastro.review(a, "ana").approveAll().done();
  assert.ok(lastro.pending(a).some((p) => /I5 needs 1 more/.test(p)));
  a = lastro.review(a, "bruno").approveAll().done();
  assert.deepEqual(lastro.pending(a), []);
  const spec = await lastro.spec(a);
  assert.equal(spec.ok, true);
  const proof = await lastro.prove(spec, makeLogin());
  assert.equal(proof.ok, true);
  assert.deepEqual(proof.failures, []);
  assert.match(proof.receipt, /login_flow/);
});

test("pipeline: contradictions go back to the team as unanswered decisions", () => {
  const a = approve(reviewedLogin());
  const raised = raiseDecisions(a, [{ id: "X1", intentIds: ["I5", "I7"], question: "C5 and C7 cannot both hold. Which gives way?", options: [{ label: "Relax C5", consequence: "" }, { label: "Relax C7", consequence: "" }], recommended: 0, origin: "consistency-check" }]);
  assert.equal(raised.hash, undefined);
  assert.equal(raised.decisions.at(-1)!.id, "D3");
  assert.throws(() => approve(raised), /D3 unanswered/);
});

test("pipeline: answering a contradiction adds an intent the team must approve", () => {
  const raised = raiseDecisions(approve(reviewedLogin()), [{ id: "X1", intentIds: ["I5", "I7"], question: "C5 and C7 cannot both hold for both+db-fails. Which gives way?", options: [{ label: "Relax C5", consequence: "the database error wins" }, { label: "Relax C7", consequence: "the 400 wins" }], recommended: 0, origin: "consistency-check" }]);
  const answered = review(raised, "ana").answer("D3", 0).done();
  const it = answered.intents.at(-1)!;
  assert.equal(it.decisionId, "D3");
  assert.equal(it.status, "proposed");
  assert.match(it.statement, /Relax C5 \(the database error wins\)/);
  assert.throws(() => approve(answered), /I10 not reviewed/);
  const approved = review(answered, "bruno").approve(it.id).done();
  assert.ok(approve(approved).hash);
});

test("pipeline: failures are structured feedback for whatever writes the code", async () => {
  const lastro = loginPipeline();
  const spec = await lastro.spec(review(reviewedLogin(), "ana").approveAll().done());
  const proof = await lastro.prove(spec, makeLogin("skip-password"));
  assert.equal(proof.ok, false);
  const f = proof.failures.find((x) => x.kind === "clause")!;
  assert.equal(f.input.password, "wrong");
  assert.match(agentFeedback(proof), /counterexample: .*"password":"wrong"/);
  assert.equal(agentFeedback(await lastro.prove(spec, makeLogin())), "Every proof passes.");
});

// ---------------------------------------------------------------------------
// CLI: the same pipeline from any harness, with the agent's own model (handoff)
// ---------------------------------------------------------------------------

import { mkdtempSync, readdirSync, writeFileSync as writeFile, readFileSync as readFile } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { fileURLToPath as toPath } from "node:url";
import { main as cli, section } from "../src/cli.js";

test("cli: --section reads one Markdown section, up to the next heading of the same level", () => {
  const md = "# Features\n\nIntro.\n\n## Review gate\n\nOne rule.\n\n### Detail\n\nStill in.\n\n## Clause verdicts\n\nOther rule.\n";
  assert.equal(section(md, "review gate").trim(), "One rule.\n\n### Detail\n\nStill in.");
  assert.equal(section(md, "Clause verdicts").trim(), "Other rule.");
  assert.throws(() => section(md, "Missing"));
});

test("cli: --help and -h print the usage, exit 0 and change nothing (P-cli-help)", async () => {
  const root = mkdtempSync(joinPath(tmpdir(), "lastro-help-"));
  const dir = joinPath(root, ".lastro");
  await cli(["init", "--dir", dir]);
  const before = readdirSync(dir, { recursive: true }).sort();
  for (const flag of ["--help", "-h"]) {
    const all = await cli([flag, "--dir", dir]);
    assert.equal(all.code, 0);
    assert.equal(all.body.status, "help");
    assert.match(String(all.body.usage), /^lastro <command> \[options\]/);
    assert.match(String(all.body.usage), /\n {2}ui \[<P>\]/);
    assert.match(String(all.body.usage), /--help, -h/);
    assert.equal(all.body.command, undefined);
    for (const argv of [["apply", flag, "P-1"], [flag, "apply", "P-1"], ["apply", "P-1", flag]]) {
      const r = await cli([...argv, "--dir", dir]);
      assert.equal(r.code, 0, argv.join(" "));
      assert.equal(r.body.command, "apply");
      const entries = String(r.body.usage).split("\n").filter((l) => /^ {2}[a-z]/.test(l));
      assert.deepEqual(entries.map((l) => l.split(" ")[2]), ["apply"]);
      assert.match(String(r.body.usage), /--dir <path>/);
    }
    const derive = await cli(["derive", flag, "--dir", dir]);
    assert.equal(String(derive.body.usage).split("\n").filter((l) => l.startsWith("  derive ")).length, 3);
    const unknown = await cli(["frobnicate", flag, "--dir", dir]);
    assert.equal(unknown.code, 2);
    assert.match(String(unknown.body.error), /unknown command frobnicate/);
  }
  assert.deepEqual(readdirSync(dir, { recursive: true }).sort(), before, "the workspace is unchanged");
  const missing = joinPath(root, "missing");
  assert.equal((await cli(["apply", "--help", "--dir", missing])).code, 0);
  assert.equal(existsSync(missing), false, "a missing --dir is not created");
  writeFile(joinPath(dir, "intents.json"), "{}");
  assert.equal((await cli(["status", "--help", "--dir", dir])).code, 0, "help comes before the legacy refusal");
});

test("docs/: Lastro's own features, proofs, models and proposals are well formed (P-026)", () => {
  const repo = joinPath(toPath(new URL(".", import.meta.url)), "..", "..", "..", "..");
  const docs = joinPath(repo, "docs");
  const lastro = joinPath(repo, ".lastro");
  const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const ids = new Set<string>();
  // Each feature is a folder, <slug>/, holding F-<slug>.json, its proofs in proofs/ and its demonstrations; features are flat.
  const folders = readdirSync(joinPath(docs, "features")).filter((d) => d !== "index.json").sort();
  assert.ok(folders.length > 0);
  for (const old of ["proof", "features", "models"]) assert.equal(existsSync(joinPath(lastro, old)), false, `.lastro/${old}/ is no longer used`);
  const map = JSON.parse(readFile(joinPath(docs, "features", "index.json"), "utf8")) as { features: { id: string; slug: string; name: string; surfaces: unknown[]; dependsOn: string[] }[] };
  assert.deepEqual(map.features.map((e) => e.slug), folders, "the map lists every feature folder, by id");
  for (const d of folders) {
    assert.ok(kebab.test(d), `${d}: folder name must be the feature's slug`);
    assert.deepEqual(readdirSync(joinPath(docs, "features", d)).filter((x) => x !== "proofs" && x !== "demonstrations"), [`F-${d}.json`], `${d}: holds F-${d}.json, proofs/ and demonstrations/ only`);
    const u = JSON.parse(readFile(joinPath(docs, "features", d, `F-${d}.json`), "utf8")) as Record<string, unknown>;
    assert.ok(knownFeatureFields(u), `${d}: unexpected fields: ${Object.keys(u).join(", ")}`);
    assert.equal(u.id, `F-${d}`, `${d}: id must be F-<slug>`);
    assert.equal(u.slug, d, `${d}: slug must be the folder's name`);
    ids.add(u.id as string);
    assert.ok(String(u.name).trim() && String(u.description).trim(), `${d}: needs a name and a description`);
    assert.ok(Array.isArray(u.history), `${d}: history is a list`);
    const entry = map.features.find((e) => e.id === u.id);
    assert.ok(entry && entry.slug === d && entry.name === u.name, `${d}: its entry in the map`);
    // Each proof of the feature has its own file in proofs/, P-<proof-slug>.F-<slug>.json; the folder names its feature.
    const proofs = joinPath(docs, "features", d, "proofs");
    const slugs = new Set<string>();
    for (const f of existsSync(proofs) ? readdirSync(proofs) : []) {
      const pr = JSON.parse(readFile(joinPath(proofs, f), "utf8")) as { id: string; slug: string; feature?: string; status: string; check: { kind: string } };
      assert.equal(f, `${pr.id}.json`, `${d}/${f}: file name must be <proof-id>.json`);
      assert.equal(pr.id, `P-${pr.slug}.F-${d}`, `${d}/${f}: id must be P-<proof-slug>.F-<feature-slug>`);
      assert.equal(pr.feature, undefined, `${d}/${f}: the folder names the feature`);
      assert.ok(kebab.test(pr.slug) && !slugs.has(pr.slug), `${d}/${f}: bad or duplicate slug`);
      slugs.add(pr.slug);
      assert.ok(["pending", "passed", "failed"].includes(pr.status) && ["clause", "scenario", "machine", "driven", "property"].includes(pr.check.kind), `${d}/${f}: bad status or check`);
    }
  }
  for (const e of map.features) for (const dep of e.dependsOn) assert.ok(ids.has(dep), `${e.id} depends on an unknown feature ${dep}`);
  // One model per file, M-<name>.json, named after the model.
  for (const f of readdirSync(joinPath(docs, "models"))) {
    const m = JSON.parse(readFile(joinPath(docs, "models", f), "utf8")) as { name: string };
    assert.equal(f, `M-${m.name}.json`, `models/${f}: file name must be M-<name>.json`);
  }
  // One subject per file, S-<name>.json, named after the subject; nothing of .lastro/ is versioned. The proposals' text
  // is P-<slug>.md, its prose above the generated part.
  for (const f of readdirSync(joinPath(docs, "subjects"))) {
    const x = JSON.parse(readFile(joinPath(docs, "subjects", f), "utf8")) as { name: string; module: string };
    assert.equal(f, `S-${x.name}.json`, `subjects/${f}: file name must be S-<name>.json`);
    assert.ok(x.module, `subjects/${f}: names its module`);
  }
  assert.deepEqual(readProjectConfig(readFile(joinPath(lastro, "..", ".lastro.yaml"), "utf8")).warnings, [], "the configuration is .lastro.yaml at the root");
  for (const f of readdirSync(joinPath(docs, "proposals")).filter((f) => f.startsWith("P-"))) {
    assert.match(f, /^P-[a-z0-9]+(-[a-z0-9]+)*\.md$/, `proposals/${f}: file name must be P-<slug>.md`);
    const text = readFile(joinPath(docs, "proposals", f), "utf8");
    if (text.includes(GENERATED_MARK)) assert.ok(proseOf(text).trim().length > 0, `proposals/${f}: has prose above the generated part`);
  }
});

test("Rust prover explores state machines like the TypeScript engine", { skip: !existsSync(WASM) && "run `npm run wasm` first" }, async () => {
  const prover = await loadRustProver(readFileSync(WASM));
  const v = (n: string): Expr => ({ var: n });
  const k = (x: string | number): Expr => ({ const: x });
  const op = (o: string, ...args: Expr[]): Expr => ({ op: o, args }) as Expr;
  const done = (a: number) => op("ite", op("eq", v(`in.pc_${a}`), k("done")), k(1), k(0));
  const model: MachineModel = {
    name: "counter",
    kind: "machine",
    actors: 2,
    state: { n: { type: "int", min: 0, max: 9 } },
    local: { pc: { type: "enum", values: ["idle", "read", "done"] }, t: { type: "int", min: 0, max: 9 } },
    initial: { n: 0, pc: "idle", t: 0 },
    events: { read: {}, write: {} },
  };
  const clauses: MachineClause[] = [
    { id: "C1", kind: "invariant", holds: op("eq", v("in.n"), op("add", done(1), done(2))) },
    { id: "C2", kind: "step", requires: op("eq", v("in.event"), k("write")), ensures: op("eq", v("out.pc"), k("done")) },
    { id: "C3", kind: "reach", condition: op("eq", v("in.n"), k(2)) },
  ];
  for (const atomic of [true, false]) {
    const steps: StepRow[] = [];
    const step = (x: Env): Env | null => {
      const out: Env | null = x.event === "read" && x.pc === "idle" ? (atomic ? { n: (x.n as number) + 1, pc: "done" } : { t: x.n!, pc: "read" }) : !atomic && x.event === "write" && x.pc === "read" ? { n: (x.t as number) + 1, pc: "done" } : null;
      steps.push({ input: { ...x }, output: out });
      return out;
    };
    const ts = await exploreMachine(model, step, clauses);
    const rust = prover.proveMachine!({ machine: model, clauses, table: steps });
    assert.equal(rust.states, ts.states);
    assert.ok(machinesAgree(ts, rust), JSON.stringify({ ts: ts.clauses, rust: rust.clauses }));
    assert.equal(ts.clauses[0]!.verdict, atomic ? "proved" : "violated");
  }
  // A table that misses a step the exploration needs never agrees.
  const ts = await exploreMachine(model, () => null, clauses);
  assert.equal(machinesAgree(ts, prover.proveMachine!({ machine: model, clauses, table: [] })), false);
});
