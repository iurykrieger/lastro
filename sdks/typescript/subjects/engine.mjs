// The single Rust engine (P-motor-unico-em-rust) as subjects Lastro can prove. Each export takes the inputs of its
// model (docs/models/M-<name>.json) and runs the real engine, SDKs and CLIs.
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";
import * as Lastro from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { engineProgram, otherCli, REPO, runTool, setupError } from "./toolchain.mjs";

// I-07 to I-13: the notation, the thin SDKs, the one CLI, the packages and the tests of the application.
export { appTest, codeRunner, deriveLean, listDomain, lslDivision, lslNewConstructs, lslUnchanged, oldWorkspace, oneCli, prebuiltEngine, testCases, thinSdks, uiWithoutNode } from "./packages.mjs";

// ---------------------------------------------------------------------------
// I-01, I-02: one engine gives every verdict
// ---------------------------------------------------------------------------

export const op = (o, ...args) => ({ op: o, args });
export const v = (name) => ({ var: name });
export const k = (value) => ({ const: value });
const X = { type: "int", min: 0, max: 3 };
export const TOY = { name: "toy", inputs: { x: X }, outputs: { y: { type: "bool" }, z: { type: "bool" } } };
const DOOR = { kind: "machine", name: "door", actors: 2, state: { open: { type: "bool" }, uses: X }, initial: { open: false, uses: 0 }, events: { toggle: {} } };
export const clause = (ensures, requires) => ({ kind: "clause", ...(requires ? { requires } : {}), ensures, assumptions: [] });
export const holds = (name, value = true) => op("eq", v(name), k(value));
export const proof = (slug, check, model = "toy") => ({ id: `P-${slug}.F-checkout`, slug, name: slug, description: `${slug} holds.`, intent: "P-000.I-01", feature: "F-checkout", model, subject: model, check, status: "passed" });

let testDll;
/** The .NET test assembly, which has EngineExample; built once per run, since it may be older than the engine's host. */
export function dotnetCode() {
  if (testDll) return testDll;
  const project = join(REPO, "sdks", "dotnet", "tests", "Lastro.Tests");
  const dll = join(project, "bin", "Debug", "net8.0", "Lastro.Tests.dll");
  if (!existsSync(dll)) runTool("dotnet", ["build", project]);
  return (testDll = dll);
}

/** The code under proof in the throwaway workspaces: what the file ENGINE_ROWS recorded, and an error for the rest. */
const RECORDED = `import { readFileSync } from "node:fs";
const rows = new Map(JSON.parse(readFileSync(process.env.ENGINE_ROWS, "utf8")).map((r) => [key(r.input), r.output]));
function key(input) { return JSON.stringify(Object.keys(input).sort().map((n) => [n, input[n]])); }
export default (input) => { if (!rows.has(key(input))) throw new Error("no row"); return rows.get(key(input)); };
`;

const run = (exe, args, opts) =>
  new Promise((done, fail) =>
    execFile(exe, args, { encoding: "utf8", ...opts }, (e, stdout, stderr) => {
      if (e && typeof e.code !== "number") return fail(e.code === "ENOENT" ? setupError(`${exe} is not on PATH`) : e);
      try {
        done({ code: e ? e.code : 0, body: JSON.parse(stdout) });
      } catch {
        fail(new Error(`${exe} ${args.join(" ")} answered no JSON: ${stdout}${stderr}`));
      }
    }));

/** Runs f on a throwaway workspace whose code is `rows`, with a CLI: cli(...args) is one command of that SDK. */
export async function withWorkspace({ sdk, rows, model = "toy", engine = true }, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-engine-"));
  try {
    const dir = join(root, ".lastro");
    writeFileSync(join(root, "code.mjs"), RECORDED);
    writeFileSync(join(root, "rows.json"), JSON.stringify(rows));
    if ((await main(["init", "--dir", dir, "--llm", "handoff"])).code !== 0) throw new Error("init failed");
    const ws = openWorkspace(dir);
    // One subject: the Go and .NET CLIs prove one per run.
    ws.writeConfig({ models: { [model]: { toy: TOY, door: DOOR }[model] }, subjects: { [model]: { module: "./code.mjs" } } });
    const [exe, pre] = sdk === "typescript" ? [process.execPath, [join(REPO, "sdks", "typescript", "dist", "src", "cli.js")]] : otherCli(sdk);
    const code = { typescript: [], go: ["--table", join(root, "rows.json")], dotnet: sdk === "dotnet" ? [dotnetCode(), "--export", "Lastro.Tests.EngineExample.Answer"] : [] }[sdk];
    const { ANTHROPIC_API_KEY: _, ...rest } = process.env;
    const missing = join(root, "no-engine");
    const env = { ...rest, ENGINE_ROWS: join(root, "rows.json"), ...(engine ? { LASTRO_PROGRAM: engineProgram() } : { LASTRO_WASM: missing, LASTRO_PROGRAM: missing }) };
    const cli = (...args) => run(exe, [...pre, ...args, ...(args[0] === "prove" || args[0] === "regress" ? code : []), "--dir", dir], { cwd: root, env });
    return await f({ root, dir, ws, cli });
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const FEATURE = (proofs = []) => ({ id: "F-checkout", slug: "checkout", name: "Checkout", description: "What checkout does.", proofs, history: [] });
const WORDS = ["First rule.", "Second rule.", "Third rule.", "Fourth rule."];
/** An approved proposal with that many intents that change the checkout, and the proofs given. */
function proposal(ws, proofs, count = 1) {
  const words = WORDS.slice(0, count);
  ws.writeFeature(FEATURE());
  const features = ws.features();
  const intents = words.map((quote, i) => ({ slug: `rule-${i + 1}`, name: quote, description: quote, change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote, replaces: [] }));
  let p = Lastro.proposalFromExtraction(
    { id: "P-change", prose: words.join(" "), submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: true } },
    { name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [], intents, features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }] },
  );
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "bruno").approveAll().done(), features);
  if (proofs) p.proofs = proofs.map((x) => ({ ...x, intent: p.intents[0].id, status: "pending" }));
  ws.writeProposal(p);
  return p;
}

const toyRows = (code) => [0, 1, 2, 3].map((x) => ({ input: { x }, output: code(x) }));
/** The rows a door answers with: every step of two actors that open and close it, up to three uses. */
const doorRows = (toggle) =>
  [false, true].flatMap((open) => [0, 1, 2, 3].flatMap((uses) => [1, 2].map((actor) => ({ input: { event: "toggle", actor, open, uses }, output: uses === 3 ? null : toggle(open, uses) }))));

const SDK_CASES = {
  proved: { rows: toyRows(() => ({ y: true, z: true })), proofs: [proof("yes", clause(holds("out.y"))), proof("from-2", clause(holds("out.z"), op("ge", v("in.x"), k(2))))] },
  violated: { rows: toyRows((x) => ({ y: x !== 2, z: true })), proofs: [proof("yes", clause(holds("out.y")))] },
  vacuous: { rows: toyRows(() => ({ y: true, z: true })), proofs: [proof("never", clause(holds("out.y"), op("gt", v("in.x"), k(3))))] },
  weak: { rows: toyRows(() => ({ y: true, z: true })), proofs: [proof("anything", clause(op("or", holds("out.y"), holds("out.y", false))))] },
  "scenario-fails": { rows: toyRows((x) => ({ y: x !== 1, z: true })), proofs: [proof("at-1", { kind: "scenario", input: { x: 1 }, expect: holds("out.y"), assumptions: [] })] },
  "machine-race": { rows: doorRows((open, uses) => ({ open: !open, uses: uses + 1 })), proofs: [proof("two-uses", { kind: "machine", clause: "invariant", ensures: op("lt", v("in.uses"), k(2)) }, "door")] },
  throws: { rows: toyRows(() => ({ y: true, z: true })).filter((r) => r.input.x !== 2), proofs: [proof("yes", clause(holds("out.y"))), proof("to-1", clause(holds("out.y"), op("le", v("in.x"), k(1))))] },
};

/** What a person sees of one case with one SDK. The error's own words belong to the code, so they are left out. */
async function sdkCase(sdk, which, engine = true) {
  if (which === "contradiction") return conflictCase(sdk, "one", engine);
  const { rows, proofs } = SDK_CASES[which];
  return withWorkspace({ sdk, rows, model: proofs[0].model, engine }, async ({ ws, cli }) => {
    const p = proposal(ws, proofs);
    const { code, body } = await cli("prove", p.id);
    const plain = Lastro.canonicalJson({ code, status: body.status, failures: body.failures, feedback: body.feedback, outcomes: ws.proposal(p.id).lastRun?.outcomes });
    return { seen: plain.replaceAll(/no row( for input \{(?:\\.|[^}])*\})?/g, "<error>"), verdicts: ws.proposal(p.id).lastRun?.outcomes.map((x) => x.verdict) ?? [], error: String(body.error ?? "") };
  });
}

const seenByTypescript = new Map();
export async function engineSdks({ sdk, case: which }) {
  if (!seenByTypescript.has(which)) seenByTypescript.set(which, sdkCase("typescript", which));
  const [ts, mine, without] = await Promise.all([seenByTypescript.get(which), sdk === "typescript" ? seenByTypescript.get(which) : sdkCase(sdk, which), sdkCase(sdk, which, false)]);
  if (process.env.ENGINE_SHOW) console.error(`${sdk} ${which}\n  ts   ${ts.seen}\n  mine ${mine.seen}\n  none ${JSON.stringify(without)}`);
  return { sameReport: mine.seen === ts.seen, fromRust: mine.verdicts.length > 0 && without.verdicts.length === 0 && /engine is missing/.test(without.error) };
}

// The clauses of each case: every pair about the same output contradicts itself.
const from2 = JSON.stringify(op("ge", v("in.x"), k(2)));
const to1 = JSON.stringify(op("le", v("in.x"), k(1)));
const CONFLICTS = {
  none: [["y", true, ""], ["z", true, ""]],
  one: [["y", true, ""], ["y", false, from2]],
  two: [["y", true, ""], ["y", false, from2], ["z", true, ""], ["z", false, to1]],
  unconditional: [["y", true, ""], ["y", false, ""]],
};
/** The decisions a derivation raises for contradicting proofs. */
async function conflictCase(sdk, conflict, engine = true) {
  return withWorkspace({ sdk, rows: [], engine }, async ({ ws, cli }) => {
    const p = proposal(ws, undefined, CONFLICTS[conflict].length);
    const proofs = CONFLICTS[conflict].map(([out, value, requires], i) => ({
      intent: p.intents[i].id, feature: "F-checkout", slug: `rule-${i + 1}`, name: `Rule ${i + 1}`, description: `Rule ${i + 1} holds.`, model: "toy", subject: "toy", kind: "clause",
      requires, ensures: JSON.stringify(holds(`out.${out}`, value)), assumptions: [], inputJson: "", expect: "", because: [...(requires ? [WORDS[i]] : []), WORDS[i]], replaces: [], clauseKind: "", surfaceJson: "", stepsJson: "", actionsJson: "", tolerance: 0,
    }));
    let r = await cli("derive", p.id, "--llm", "handoff");
    if (!engine && r.code === 2) return { seen: "", cards: 0, verdicts: [], error: String(r.body.error ?? "") };
    if (r.code !== 3) throw new Error(`derive did not ask: ${JSON.stringify(r.body)}`);
    writeFileSync(r.body.answer, JSON.stringify({ proofs, decisions: [] }));
    r = await cli("derive", p.id, "--llm", "handoff");
    const decisions = ws.proposal(p.id).decisions;
    return { seen: Lastro.canonicalJson({ code: r.code, status: r.body.status, decisions }), cards: decisions.length, verdicts: r.code === 0 || decisions.length ? [String(decisions.length)] : [], error: JSON.stringify(r.body.error ?? r.body.problems ?? "") };
  });
}
const conflictsInTypescript = new Map();
export async function engineConflicts({ sdk, conflict }) {
  if (!conflictsInTypescript.has(conflict)) conflictsInTypescript.set(conflict, conflictCase("typescript", conflict));
  const ts = await conflictsInTypescript.get(conflict);
  const mine = sdk === "typescript" ? ts : await conflictCase(sdk, conflict);
  if (process.env.ENGINE_SHOW) console.error(`${sdk} ${conflict}\n  ts   ${ts.seen}\n  mine ${mine.seen}\n  ${mine.error}`);
  return { cards: mine.cards, same: mine.seen === ts.seen };
}

/** What the engine says of the rows it is given: all of them, one twice, one absent, or one with two answers. */
export function engineTable({ rows }) {
  const all = toyRows(() => ({ y: true, z: true }));
  const given = { complete: all, "repeated-same": [...all, all[1]], missing: all.slice(1), "two-answers": [...all, { ...all[1], output: { y: true, z: false } }] }[rows];
  const plan = { model: TOY, clauses: [{ id: "C1", intentIds: ["I1"], description: "y", ensures: holds("out.y") }], scenarios: [], assumptions: [], beyondProof: [] };
  const message = { verify: { plan, intents: [{ id: "I1", statement: "y" }], source: "table" }, rows: given };
  const r = spawnSync(engineProgram(), ["engine"], { input: JSON.stringify(message), encoding: "utf8" });
  const report = JSON.parse(r.stdout).report;
  return { verdict: report.clauses[0].verdict, digest: /^sha256:[0-9a-f]{64}$/.test(report.tableDigest) };
}

export async function engineMissing({ command, sdk, engine }) {
  return withWorkspace({ sdk, rows: toyRows(() => ({ y: true, z: true })), engine: engine === "present" }, async ({ ws, cli }) => {
    const yes = proof("yes", clause(holds("out.y")));
    const id = command === "prove" ? proposal(ws, [yes]).id : ws.writeFeature(FEATURE([yes]));
    const { code, body } = await cli(command, ...(command === "prove" ? [id] : []));
    const text = JSON.stringify(body);
    return { exit: code, proved: ["proved", "no-regressions"].includes(body.status), namesEngine: String(body.error ?? "").includes("the Lastro engine is missing"), agreeField: /enginesAgree/.test(text) };
  });
}

/** verify() on the toy model, for one clause. */
export async function verifyOne(c, subject, model = TOY, options = {}) {
  const artifact = { lastro: "intent-artifact/v0", prose: "", intents: [{ id: "I1", statement: "y", kind: "behavior", provability: "formal", source: { quote: "", start: 0, end: 0 }, status: "approved" }], decisions: [], notPromised: [] };
  artifact.hash = Lastro.hashOf(artifact);
  const plan = { artifactHash: artifact.hash, model, clauses: [{ id: "C1", intentIds: ["I1"], description: "y", ...c }], scenarios: [], assumptions: [], beyondProof: [] };
  return Lastro.verify(artifact, plan, { subject, ...options });
}

export async function engineWeak({ clause: which }) {
  const c = { strong: { ensures: holds("out.y") }, weak: { ensures: op("or", holds("out.y"), holds("out.y", false)) }, vacuous: { requires: op("gt", v("in.x"), k(3)), ensures: holds("out.y") } }[which];
  const { verdict, evidence } = (await verifyOne(c, () => ({ y: true, z: true }))).clauses[0];
  return { verdict, evidence };
}

export async function engineBadRun({ kind, run: how }) {
  const machine = kind === "machine";
  const bad = (x) => (machine ? x.uses === 1 : x.x === 2);
  const subject = (x) => {
    if (bad(x) && how === "throws") throw new Error("boom");
    if (bad(x) && how === "setup") throw new Lastro.SetupError("no tool here");
    if (machine) return x.uses === 3 ? null : { open: !x.open, uses: bad(x) && how === "out-of-domain" ? 99 : x.uses + 1 };
    return { y: bad(x) && how === "out-of-domain" ? "maybe" : true, z: true };
  };
  const check = { clause: clause(holds("out.y")), scenario: { kind: "scenario", input: { x: 2 }, expect: holds("out.y"), assumptions: [] }, machine: { kind: "machine", clause: "invariant", ensures: op("le", v("in.uses"), k(3)) } }[kind];
  const o = (await Lastro.runProofs([{ proof: proof("yes", check, machine ? "door" : "toy"), role: "regression" }], { models: { toy: TOY, door: DOOR }, subjects: { toy: subject, door: subject } })).outcomes[0];
  const said = `${o.note ?? ""} ${JSON.stringify(o.counterexample ?? "")}`;
  if (process.env.ENGINE_SHOW) console.error(kind, how, JSON.stringify(o));
  return { verdict: o.verdict, counterexample: !!o.counterexample, saysWhat: { fine: / ^/, throws: /boom/, "out-of-domain": /outside its domain/, setup: /no tool here/ }[how].test(said) };
}

// What each of the sandbox's tests checks, besides its title. They run in CI (npm run test:e2e -w @lastro/sandbox).
const SANDBOX = join(REPO, "apps", "sandbox", "e2e", "sandbox.spec.ts");
const SANDBOX_TESTS = {
  "one-engine-verdicts": [/lastro-core/, /coverage 72\\\/72 inputs/, /toHaveLength\(1\)/, /"Engines agree"\)\)\.toHaveCount\(0\)/],
  "planted-bug-counterexample": [/Skip the password check/, /"Fails"/, /"Counterexample"/, /password/],
};
export function engineUiTests({ test }) {
  const text = readFileSync(SANDBOX, "utf8");
  const at = text.indexOf(`test("${test}: `);
  if (at < 0) return { passes: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { passes: SANDBOX_TESTS[test].every((re) => re.test(body)) };
}

// ---------------------------------------------------------------------------
// I-03 to I-08: Z3, cvc5 and Lean 4
// ---------------------------------------------------------------------------

let wasm;
/** One message to the engine as WASM, where the host answers for the tools: a test can say what they print. */
function engineSays(message) {
  wasm ??= new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(REPO, "sdks", "typescript", "wasm", "lastro_core.wasm")))).exports;
  const bytes = new TextEncoder().encode(JSON.stringify(message));
  const at = wasm.lastro_alloc(bytes.length);
  new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
  const r = BigInt.asUintN(64, wasm.lastro_handle(at, bytes.length));
  return JSON.parse(new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, Number(r >> 32n), Number(r & 0xffffffffn))));
}

/** Runs a session to its report: `code` is the code under proof, `tool` what a technology prints for a script. */
export function session(request, code, tool) {
  let answer = engineSays(request);
  while (!answer.report) {
    if (answer.error) throw new Error(answer.error);
    answer = engineSays(answer.solve ? { solved: answer.solve.map(tool) } : { rows: answer.need.map((input) => ({ input, output: code(input) })) });
  }
  return answer.report;
}

/** What the real tool prints. */
export function realTool({ tool, script }) {
  const r = spawnSync(engineProgram(), ["engine", "solve"], { input: JSON.stringify([{ tool, script }]), encoding: "utf8" });
  if (r.status !== 0) throw /lastro init/.test(r.stderr) ? setupError(r.stderr.trim()) : new Error(r.stderr);
  return JSON.parse(r.stdout)[0];
}

export const TOOLS = ["z3", "cvc5", "lean"];
const LEAN_ACCEPTS = "'lastro_clause' does not depend on any axioms\n";
const LEAN_REFUSES = "clause.lean:9:2: error: unsolved goals\n";
export const one = (model, c, options = {}) => ({ verify: { plan: { model: { name: "one", ...model }, clauses: [{ id: "C1", intentIds: ["I1"], ...c }] }, intents: [{ id: "I1" }], options: { tools: TOOLS, samples: 20, ...options } } });
const passes = (verdict) => ["proved", "evidenced"].includes(verdict);
/** Whether every technology that comes before the one that decided has its reason. */
const everyReason = (r) => {
  const before = { exhaustive: [], z3: [], cvc5: ["z3"], lean: ["z3", "cvc5"], sampling: TOOLS, conflict: ["z3", "cvc5"] }[r.method];
  return before.every((t) => (r.tried ?? []).some((x) => x.tool === t && x.why) && (r.note ?? "").includes(t));
};

// How many times 10 fits in n, one step at a time: true of every n only by induction.
export const STEPS = { params: ["n"], body: op("ite", op("lt", v("n"), k(10)), k(0), op("add", k(1), { call: "steps", args: [op("sub", v("n"), k(10))] })) };
export const steps = (n) => (n < 10 ? 0 : Math.floor(n / 10));
export const BY_INDUCTION = "have all : ∀ n : Int, 0 ≤ «steps» n := by\n  intro n\n  fun_induction «steps» n <;> omega\nhave := all «in.x»\nsimp; omega";

export function chooseTechnology({ space, defined, strings, induction, z3, cvc5, lean }) {
  const x = { small: { type: "int", min: 0, max: 9 }, large: { type: "int", min: 0, max: 1_000_000 }, infinite: { type: "int", min: 0 } }[space];
  const s = space === "small" ? { type: "enum", values: ["a", "b"] } : { type: "string" };
  const count = induction ? { call: "steps", args: [v("in.x")] } : v("in.x");
  const model = {
    inputs: { x, ...(strings ? { s } : {}) },
    outputs: { y: { type: "int" }, ...(strings ? { t: { type: "string" } } : {}) },
    defs: { steps: STEPS },
    ...(defined ? { defines: { y: count, ...(strings ? { t: v("in.s") } : {}) } } : {}),
  };
  const ensures = strings ? op("and", op("ge", v("out.y"), k(0)), op("eq", v("out.t"), v("in.s"))) : op("ge", v("out.y"), k(0));
  const prints = { proves: "unsat\n", refutes: `sat\n((|in.x| 3)${strings ? ' (|in.s| "a")' : ""})\n`, undecided: "unknown\n" };
  const says = { z3: prints[z3], cvc5: prints[cvc5], lean: lean === "proves" ? LEAN_ACCEPTS : LEAN_REFUSES };
  const r = session(one(model, { ensures }), (i) => ({ y: induction ? steps(i.x) : i.x, ...(strings ? { t: i.s } : {}) }), ({ tool }) => says[tool]).clauses[0];
  return { by: { exhaustive: "enumeration", sampling: "samples" }[r.method] ?? r.method, passes: passes(r.verdict), saysWhy: everyReason(r) };
}

/** A counter two actors raise, 0 to 9: 40 pairs of state and event, all compared with the model or a few of them. */
export function modelAgainstCode({ by, checked, code }) {
  const N = { type: "int", min: 0, max: 9 };
  const machine = { kind: "machine", name: "counter", actors: 2, state: { n: N, m: { type: "bool" } }, initial: { n: 0, m: false }, events: { up: {} }, transitions: { up: { when: op("lt", v("in.n"), k(9)), next: { n: op("add", v("in.n"), k(1)) } } } };
  const says = { z3: by === "z3" ? "unsat\n" : "unknown\n", cvc5: by === "cvc5" ? "unsat\n" : "unknown\n", lean: LEAN_ACCEPTS };
  const request = { machine: { machine, clauses: [{ id: "C1", kind: "invariant", holds: op("ge", v("in.n"), k(0)) }], options: { tools: TOOLS, limit: 2, conformanceLimit: checked === "samples" ? 20 : 1000 } } };
  const r = session(request, (x) => (x.n >= 9 ? null : { n: Math.min(9, x.n + (code === "differs" ? 2 : 1)), m: x.m }), ({ tool }) => says[tool]).clauses[0];
  return { verdict: r.verdict, notesTechnology: r.method === by && new RegExp(`${by} proves|proved by ${by}`).test(r.note ?? "") };
}

export function leanProof({ proof: which }) {
  const lean = {
    complete: BY_INDUCTION,
    sorry: "sorry",
    "own-axiom": "exact cheat _\n\naxiom cheat : ∀ p : Prop, p",
    wrong: "simp",
    "native-decide": "native_decide",
  }[which];
  const model = { inputs: { x: { type: "int", min: 0, max: 1_000_000 } }, outputs: { y: { type: "int" } }, defs: { steps: STEPS }, defines: { y: { call: "steps", args: [v("in.x")] } } };
  const r = session(one(model, { ensures: op("ge", v("out.y"), k(0)), lean }), (i) => ({ y: steps(i.x) }), realTool).clauses[0];
  return { accepted: r.method === "lean" };
}

/** An identity over one construct, so that every technology that reads it proves it. */
const TODAY = {
  bool: [{ type: "bool" }, op("and", v("in.b"), op("not", op("or", op("not", v("in.b")), k(false))))],
  compare: [{ type: "bool" }, op("and", op("le", v("in.x"), k(700)), op("gt", v("in.x"), k(3)), op("neq", v("in.x"), k(9)))],
  arithmetic: [{ type: "int" }, op("sub", op("mul", v("in.x"), k(3)), op("add", v("in.x"), k(1)))],
  ite: [{ type: "int" }, op("ite", v("in.b"), v("in.x"), k(0))],
  in: [{ type: "bool" }, op("in", v("in.x"), k(1), k(2), k(3))],
  def: [{ type: "int" }, { call: "twice", args: [v("in.x")] }],
  enum: [{ type: "enum", values: ["pix", "card"] }, v("in.e")],
};
export function lslTranslation({ target, construct }) {
  const [output, define] = TODAY[construct];
  const model = {
    inputs: { x: { type: "int", min: 0, max: 1_000_000 }, b: { type: "bool" }, e: { type: "enum", values: ["pix", "card"] } },
    outputs: { y: output },
    defs: { twice: { params: ["n"], body: op("add", v("n"), v("n")) } },
    defines: { y: define },
  };
  const scripts = [];
  const tool = (s) => (target === "lean" && s.tool !== "lean" ? "unknown\n" : (scripts.push(s), realTool(s)));
  const code = (i) => ({ y: { bool: i.b, compare: i.x <= 700 && i.x > 3 && i.x !== 9, arithmetic: 2 * i.x - 1, ite: i.b ? i.x : 0, in: [1, 2, 3].includes(i.x), def: 2 * i.x, enum: i.e }[construct] });
  const r = session(one(model, { ensures: op("eq", v("out.y"), define) }), code, tool).clauses[0];
  if (process.env.ENGINE_SHOW) console.error(target, construct, JSON.stringify(r));
  return { translated: scripts.length === (target === "lean" ? 1 : 2), checkedByTool: r.method === (target === "lean" ? "lean" : "z3") && !r.tried?.some((t) => /express/.test(t.why)) };
}

const NAMES = { decimal: /decimals/, div: /div/, "list-item": /item/, forall: /forall/, exists: /exists/ };
export function nextTechnology({ construct, unsupportedBy }) {
  const l = { type: "list", items: { type: "int", min: 0, max: 100 }, max: 20 };
  const [output, define, code] = {
    decimal: [{ type: "decimal" }, op("mul", v("in.x"), k(0.5)), (i) => i.x / 2],
    div: [{ type: "int" }, op("div", v("in.x"), k(7)), (i) => Math.floor(i.x / 7)],
    "list-item": [{ type: "int" }, op("ite", op("gt", op("length", v("in.l")), k(0)), op("item", v("in.l"), k(0)), k(0)), (i) => i.l[0] ?? 0],
    forall: [{ type: "bool" }, { forall: "n", in: v("in.l"), body: op("le", v("n"), k(50)) }, (i) => i.l.every((n) => n <= 50)],
    exists: [{ type: "bool" }, { exists: "n", in: v("in.l"), body: op("gt", v("n"), k(50)) }, (i) => i.l.some((n) => n > 50)],
  }[construct];
  const cannot = { none: [], z3: ["z3"], "z3-and-cvc5": ["z3", "cvc5"], all: TOOLS }[unsupportedBy];
  const tool = ({ tool }) => (tool === "lean" ? (cannot.includes("lean") ? LEAN_REFUSES : LEAN_ACCEPTS) : cannot.includes(tool) ? '(error "line 3 column 9: unknown function")\n' : "unsat\n");
  const r = session(one({ inputs: { x: { type: "int", min: 0, max: 1_000_000 }, l }, outputs: { y: output }, defines: { y: define } }, { ensures: op("eq", v("out.y"), define) }), (i) => ({ y: code(i) }), tool).clauses[0];
  return { by: r.method === "sampling" ? "samples" : r.method, namesConstruct: (r.tried ?? []).some((t) => /does not express/.test(t.why) && NAMES[construct].test(t.why)) };
}

export async function engineReceipt({ decidedBy }) {
  const wide = { type: "int", min: 0, max: 1_000_000 };
  const [model, c, code] = {
    enumeration: [{ inputs: { x: X }, outputs: { y: { type: "bool" } } }, { ensures: holds("out.y") }, () => ({ y: true })],
    z3: [{ inputs: { x: wide }, outputs: { y: { type: "int" } }, defines: { y: v("in.x") } }, { ensures: op("ge", v("out.y"), k(0)) }, (i) => ({ y: i.x })],
    cvc5: [{ inputs: { s: { type: "string" } }, outputs: { y: { type: "string" } }, defines: { y: v("in.s") } }, { ensures: op("eq", v("out.y"), v("in.s")) }, (i) => ({ y: i.s })],
    lean: [{ inputs: { x: wide }, outputs: { y: { type: "int" } }, defs: { steps: STEPS }, defines: { y: { call: "steps", args: [v("in.x")] } } }, { ensures: op("ge", v("out.y"), k(0)), lean: BY_INDUCTION }, (i) => ({ y: steps(i.x) })],
    samples: [{ inputs: { x: wide }, outputs: { y: { type: "int" } } }, { ensures: op("ge", v("out.y"), k(0)) }, (i) => ({ y: i.x })],
  }[decidedBy];
  const report = await verifyOne(c, code, { name: "one", ...model });
  const text = Lastro.renderReceipt(report);
  const [name, before] = { enumeration: [/exhaustive over/, []], z3: [/decided by Z3/, []], cvc5: [/decided by cvc5/, ["z3"]], lean: [/decided by Lean 4/, ["z3", "cvc5"]], samples: [/applicable samples/, TOOLS] }[decidedBy];
  const why = /did not decide: (.*)/.exec(text)?.[1] ?? "";
  if (process.env.ENGINE_SHOW) console.error(text);
  return { coverage: /coverage \d+\/(\d+|∞) inputs/.test(text), digest: /table `sha256:[0-9a-f]+/.test(text), agreeLine: /agree\b.*engine|engines? agree/i.test(text), namesTechnology: name.test(text), saysWhyNotEarlier: before.every((t) => why.includes(t)) };
}

// ---------------------------------------------------------------------------
// I-06: the tools come with init
// ---------------------------------------------------------------------------

const EXE = process.platform === "win32" ? ".exe" : "";
/** A zip with one stored file, which is what a tool's archive holds here. */
function zipOf(name, content) {
  const [path, data] = [Buffer.from(name), Buffer.from(content)];
  const head = (local) => {
    const b = Buffer.alloc(local ? 30 : 46);
    b.writeUInt32LE(local ? 0x04034b50 : 0x02014b50, 0);
    const o = local ? 4 : 6;
    b.writeUInt16LE(20, o);
    b.writeUInt16LE(0x21, o + 8); // 1980-01-01, the first day a zip can say
    b.writeUInt32LE(crc32(data), o + 10);
    b.writeUInt32LE(data.length, o + 14);
    b.writeUInt32LE(data.length, o + 18);
    b.writeUInt16LE(path.length, o + 22);
    return b;
  };
  const local = Buffer.concat([head(true), path, data]);
  const central = Buffer.concat([head(false), path]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

/** Runs f with an empty home and a mirror that offers three small tools; `have` are already installed. */
async function withTools({ have = [], download = "ok" }, f) {
  const base = mkdtempSync(join(tmpdir(), "lastro-tools-"));
  try {
    const [home, root] = [join(base, "home"), join(base, "repo")];
    const installed = (tool) => join(home, ".lastro", "tools", `${tool}-1.0.0`, "bin", tool + EXE);
    for (const d of [home, root]) mkdirSync(d);
    const list = TOOLS.map((tool) => {
      const [file, zip] = [join(base, `${tool}.zip`), zipOf(`${tool}-1.0.0/bin/${tool}${EXE}`, `the ${tool} program`)];
      if (download !== "fails") writeFileSync(file, zip);
      const sha256 = createHash("sha256").update(download === "altered" ? "another file" : zip).digest("hex");
      return { tool, version: "1.0.0", url: pathToFileURL(file).href, sha256 };
    });
    writeFileSync(join(base, "list.json"), JSON.stringify(list));
    for (const tool of have) {
      mkdirSync(join(installed(tool), ".."), { recursive: true });
      writeFileSync(installed(tool), "here before");
    }
    const { LASTRO_TOOLS: _, ...rest } = process.env;
    const env = { ...rest, HOME: home, USERPROFILE: home, LASTRO_TOOLS_LIST: join(base, "list.json"), LASTRO_PROGRAM: engineProgram() };
    const cli = (...args) =>
      new Promise((done) => execFile(process.execPath, [join(REPO, "sdks", "typescript", "dist", "src", "cli.js"), ...args], { cwd: root, env, encoding: "utf8" }, (e, stdout, stderr) => done({ code: e ? e.code : 0, body: JSON.parse(stdout), stderr })));
    return await f({ root, home, cli, isInstalled: (tool) => existsSync(installed(tool)) });
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

/** Every file under a folder, with what it holds. */
const filesOf = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).map((p) => [relative(dir, p), readFileSync(p, "utf8")]));

export async function installTools({ workspace, have, download }) {
  const before = { none: [], some: ["z3"], all: TOOLS }[have];
  return withTools({ have: workspace === "started" ? TOOLS : before, download }, async ({ root, home, cli, isInstalled }) => {
    if (workspace === "started") {
      if ((await cli("init", "--language", "pt-BR")).code !== 0) throw new Error("init failed");
      for (const tool of TOOLS) if (!before.includes(tool)) rmSync(join(home, ".lastro", "tools", `${tool}-1.0.0`), { recursive: true });
    }
    const versioned = () => JSON.stringify(Object.entries(filesOf(root)).filter(([f]) => !f.startsWith(".lastro" + (EXE ? "\\" : "/"))));
    const was = versioned();
    const r = await cli("init");
    const error = String(r.body.error ?? "");
    return {
      exit: r.code,
      installedAll: TOOLS.every(isInstalled),
      downloads: (r.stderr.match(/^downloading /gm) ?? []).length,
      namesTool: TOOLS.some((t) => !before.includes(t) && error.includes(t)),
      versionedUnchanged: workspace === "new" ? existsSync(join(root, ".lastro.yaml")) : versioned() === was,
      insideRepository: Object.keys(filesOf(root)).some((f) => TOOLS.some((t) => f.endsWith(t + EXE))),
    };
  });
}

/** prove and regress on a workspace with one proof, on a machine without one of the tools. */
export async function toolsMissing({ command, missing }) {
  return withTools({ have: TOOLS.filter((t) => t !== missing) }, async ({ root, cli }) => {
    const ws = openWorkspace(join(root, ".lastro"));
    writeFileSync(join(root, "code.mjs"), "export default () => ({ y: true, z: true });\n");
    writeFileSync(join(root, ".lastro.yaml"), "language: en-US\n");
    ws.initDocs();
    ws.writeConfig({ models: { toy: TOY }, subjects: { toy: { module: "./code.mjs" } } });
    const yes = proof("yes", clause(holds("out.y")));
    const id = command === "prove" ? proposal(ws, [yes]).id : ws.writeFeature(FEATURE([yes]));
    const { code, body } = await cli(command, ...(command === "prove" ? [id] : []));
    return { exit: code, proved: ["proved", "no-regressions"].includes(body.status), asksForInit: /run `lastro init`/.test(String(body.error ?? "")) };
  });
}

export async function smtKey({ key }) {
  return withTools({ have: ["z3", "cvc5"] }, async ({ root, cli }) => {
    const ws = openWorkspace(join(root, ".lastro"));
    writeFileSync(join(root, "code.mjs"), "export default () => ({ y: true, z: true });\n");
    writeFileSync(join(root, ".lastro.yaml"), `language: en-US\n${key === "smt" ? 'smt:\n  command: ""\n' : ""}`);
    ws.initDocs();
    ws.writeConfig({ models: { toy: TOY }, subjects: { toy: { module: "./code.mjs" } } });
    ws.writeFeature(FEATURE([proof("yes", clause(holds("out.y")))]));
    const r = await cli("regress");
    return { warned: /unknown key smt/.test(r.stderr + JSON.stringify(r.body)), turnedOff: r.code === 0 };
  });
}
