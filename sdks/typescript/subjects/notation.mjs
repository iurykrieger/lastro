// The readable notation (P-010) as subjects Lastro can prove: each export takes a model's inputs and runs the real SDK
// (dist/, so build it first with `npm run build -w lastro`) to produce the model's outputs. The models are in
// .lastro/models/notation_*.json and friends; P-010's proofs name them and these subjects.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO, runTool } from "./toolchain.mjs";
import { spawnSync } from "node:child_process";
import * as Lastro from "../dist/src/index.js";

const v = (name) => ({ var: name });
const c = (x) => ({ const: x });
const op = (o, ...args) => ({ op: o, args });
const all = (parts) => (parts.length === 1 ? parts[0] : op("and", ...parts));
const MODEL = { name: "m", inputs: { a: { type: "bool" }, b: { type: "bool" }, x: { type: "int", min: 0, max: 9 }, z: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const clause = (requires, ensures, because) => ({ id: "P-001.PF-01", model: "m", check: { kind: "clause", ...(requires ? { requires } : {}), ensures, assumptions: [] }, ...(because ? { because } : {}) });
const lines = (text) => text.split("\n");

// I-01, I-09: a clause's blocks, one condition per line, and a comment line above each quoted condition.
export function notationLayout({ hasRequires, requiresParts, ensuresParts, quoted }) {
  const req = Array.from({ length: requiresParts }, (_, i) => op("gt", v("in.x"), c(i)));
  const ens = Array.from({ length: ensuresParts }, (_, i) => op("lt", v("out.y"), c(9 - i)));
  const n = (hasRequires ? requiresParts : 0) + ensuresParts;
  const because = quoted ? Array.from({ length: n }, (_, i) => `quote ${i}`) : undefined;
  const ls = lines(Lastro.renderProof(clause(hasRequires ? all(req) : undefined, all(ens), because), MODEL).text);
  return {
    header: ls[0] === "proof P-001.PF-01 on m",
    whenLine: ls.includes("when"),
    ensuresLine: ls.includes("ensures") && (!ls.includes("when") || ls.indexOf("when") < ls.indexOf("ensures")),
    conditionLines: ls.filter((l) => l.startsWith("  ") && !l.startsWith("  -- ")).length,
    commentLines: ls.filter((l) => l.startsWith("  -- ")).length,
  };
}

// I-02: a scenario prints given, one input field per line (sorted), then expect.
export function notationScenario({ fields, quoted }) {
  const names = ["z", "x", "b", "a"].slice(0, fields);
  const input = Object.fromEntries(names.map((k) => [k, k === "a" || k === "b" ? true : 3]));
  const ls = lines(Lastro.renderProof({ id: "P-001.PF-01", model: "m", check: { kind: "scenario", input, expect: op("eq", v("out.y"), c(1)) }, ...(quoted ? { because: ["the example"] } : {}) }, MODEL).text);
  const given = ls.indexOf("given");
  const expect = ls.indexOf("expect");
  const fieldLines = given < 0 || expect < 0 ? [] : ls.slice(given + 1, expect);
  return {
    givenLine: given > 0,
    expectLine: expect > given && ls[expect + 1] === "  output.y = 1",
    fieldLines: fieldLines.length,
    sorted: fieldLines.every((l, i) => i === 0 || l > fieldLines[i - 1]) && fieldLines.every((l) => /^  input\.[a-z] = \S+$/.test(l)),
    commentAboveGiven: ls[1] === '-- "the example"' && given === 2,
  };
}

// I-03: how each operator, a def call and a variable print. The forms are the ones the intent lists.
const FORMS = [
  ["and", "input.a and input.b"],
  ["or", "input.a or input.b"],
  ["not", "not input.a"],
  ["if then else", "output.y = (if input.a then 1 else 2)"],
  ["implies", "input.a implies input.b"],
  ["exactly when", "input.a exactly when input.b"],
  ["=", "input.x = 1"],
  ["!=", "input.x != 1"],
  ["<", "input.x < 1"],
  ["<=", "input.x <= 1"],
  [">", "input.x > 1"],
  [">=", "input.x >= 1"],
  ["+", "output.y = input.x + 1"],
  ["-", "output.y = input.x - 1"],
  ["*", "output.y = input.x * 2"],
  ["is one of", "input.x is one of {1, 2}"],
  ["name(args)", "twice(input.x, 1)"],
  ["input.<name>", "input.a"],
  ["output.<name>", "output.y = 1"],
];
const EXPR = {
  and: op("and", v("in.a"), v("in.b")),
  or: op("or", v("in.a"), v("in.b")),
  not: op("not", v("in.a")),
  ite: op("eq", v("out.y"), op("ite", v("in.a"), c(1), c(2))),
  implies: op("implies", v("in.a"), v("in.b")),
  iff: op("iff", v("in.a"), v("in.b")),
  eq: op("eq", v("in.x"), c(1)),
  neq: op("neq", v("in.x"), c(1)),
  lt: op("lt", v("in.x"), c(1)),
  le: op("le", v("in.x"), c(1)),
  gt: op("gt", v("in.x"), c(1)),
  ge: op("ge", v("in.x"), c(1)),
  add: op("eq", v("out.y"), op("add", v("in.x"), c(1))),
  sub: op("eq", v("out.y"), op("sub", v("in.x"), c(1))),
  mul: op("eq", v("out.y"), op("mul", v("in.x"), c(2))),
  in: op("in", v("in.x"), c(1), c(2)),
  call: { call: "twice", args: [v("in.x"), c(1)] },
  input: v("in.a"),
  output: op("eq", v("out.y"), c(1)),
};
export function notationOperator({ op: name }) {
  // Not split into lines: a top-level `and` is one expression here, printed as the proof's only condition.
  const text = Lastro.notationExpr(EXPR[name], MODEL);
  return { form: FORMS.find(([, shown]) => shown === text)?.[0] ?? "none" };
}

// I-04: a label prints in place of the name, and changes neither the plan hash nor the verdict.
export async function labelEffect({ labeled, where }) {
  const model = (l) => ({
    name: "m",
    inputs: { x: { type: "int", min: 0, max: 9, ...(l && where === "input" ? { label: "the count" } : {}) } },
    outputs: { y: { type: "int", min: 0, max: 9, ...(l && where === "output" ? { label: "the result" } : {}) } },
  });
  const ensures = op("eq", v("out.y"), v("in.x"));
  const text = Lastro.renderProof(clause(undefined, ensures), model(labeled)).text;
  const a = Lastro.approve(Lastro.review(Lastro.createArtifact("Echo the count.", [{ statement: "echo", kind: "behavior", provability: "formal", quote: "Echo the count." }])).approveAll().done());
  const plan = (m) => ({ lastro: "proof-plan/v0", artifactHash: a.hash, model: m, clauses: [{ id: "C1", intentIds: ["I1"], description: "echo", ensures }], assumptions: [], scenarios: [], beyondProof: [] });
  const subject = (i) => ({ y: i.x });
  const plain = await Lastro.verify(a, plan(model(false)), { subject });
  const mine = await Lastro.verify(a, plan(model(labeled)), { subject });
  return {
    printsLabel: text.includes(where === "input" ? 'input "the count"' : 'output "the result"'),
    sameHash: plain.planHash === mine.planHash,
    sameVerdict: plain.clauses[0].verdict === mine.clauses[0].verdict && mine.clauses[0].verdict === "proved",
  };
}

// I-07, I-08: derive keeps `because` quotes found verbatim in the text and rejects the others. An answer with no
// `because` (from before quotes existed) derives proofs without them.
const TEXT = "Members ship free when the order is paid.";
const PROSE = "Members ship free when the order is paid.";
const intentOut = { slug: "members-free", name: "Members free", description: TEXT, change: "add", feature: "members-free", provability: "formal", beyondProofReason: "none", quote: PROSE, replaces: [] };
function approvedProposal() {
  const p = Lastro.proposalFromExtraction(
    { id: "P-001", prose: PROSE, submittedBy: "ana", features: [], policy: { approvals: 1, submitterCanApprove: true } },
    { name: "Members", slug: "members", description: "Members.", intents: [intentOut], features: [{ slug: "members-free", change: "add", name: "Members free", after: TEXT }], decisions: [], notPromised: [] },
  );
  return Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), []);
}
export function becauseCheck({ source, quote, count }) {
  const words = quote === "verbatim" ? ["Members", "ship free"] : ["Gold members", "pay nothing"];
  const because = quote === "none" ? undefined : count === "exact" ? words : count === "fewer" ? words.slice(0, 1) : [...words, "paid"];
  const toy = { name: "toy", inputs: { member: { type: "bool" } }, outputs: { fee: { type: "int", min: 0, max: 5 } } };
  const setup = { models: { toy }, subjects: ["toy"] };
  const shape = { slug: "free", name: "Free", description: "Free.", model: "toy", subject: "toy", kind: "clause", requires: JSON.stringify(v("in.member")), ensures: JSON.stringify(op("eq", v("out.fee"), c(0))), assumptions: [], inputJson: "", expect: "", ...(because ? { because } : {}) };
  try {
    if (source === "intent") {
      const p = approvedProposal();
      const out = Lastro.proofsFromDerivation(p, [], setup, { proofs: [{ intent: p.intents[0].id, ...shape, replaces: [] }], decisions: [] });
      return { accepted: true, quotesKept: JSON.stringify(out.proofs[0].because) === JSON.stringify(because) };
    }
    const uc = { id: "F-001", slug: "members-free", name: "Members free", description: TEXT, proofs: [], history: [] };
    const out = Lastro.proofsFromFeatures([uc], ["F-001"], setup, { proofs: [{ feature: "F-001", ...shape }], unprovable: [] });
    return { accepted: true, quotesKept: JSON.stringify(out.derived[0].because) === JSON.stringify(because) };
  } catch (e) {
    if (e instanceof Lastro.ProposalError) return { accepted: false, quotesKept: false };
    throw e;
  }
}

// I-11: the receipt prints each proof's statement in the notation, in a code block, and no longer the symbol line.
export function receiptNotation({ kind, quoted }) {
  const p = approvedProposal();
  const check = kind === "clause" ? { kind, requires: v("in.member"), ensures: op("eq", v("out.fee"), c(0)), assumptions: [] } : { kind, input: { member: true }, expect: op("eq", v("out.fee"), c(0)) };
  const because = quoted ? (kind === "clause" ? ["Members", "ship free"] : ["Members ship free"]) : undefined;
  p.proofs = [{ id: "P-001.PF-01", slug: "free", name: "Free", description: "Members ship free.", intent: p.intents[0].id, feature: p.intents[0].feature, model: "toy", subject: "toy", check, ...(because ? { because } : {}), status: "pending" }];
  const toy = { name: "toy", inputs: { member: { type: "bool" } }, outputs: { fee: { type: "int", min: 0, max: 5 } } };
  const receipt = Lastro.renderProposalReceipt(p, [], { toy });
  const block = ["  ```", ...Lastro.renderProof(p.proofs[0], toy).text.split("\n").map((l) => `  ${l}`), "  ```"].join("\n");
  return { codeBlock: receipt.includes(block), symbolLine: /; ensures |; expect |⇒|∧/.test(receipt) };
}

// I-14: lastro show prints one proof from a feature's proofs/ or a proposal; --json adds the map; an unknown id exits 1.
export async function showCommand({ where, json }) {
  const { main } = await import("../dist/src/cli.js");
  const { openWorkspace } = await import("../dist/src/workspace.js");
  const dir = join(mkdtempSync(join(tmpdir(), "lastro-show-")), ".lastro");
  mkdirSync(dir, { recursive: true });
  const toy = { name: "toy", inputs: { member: { type: "bool" } }, outputs: { fee: { type: "int", min: 0, max: 5 } } };
  writeFileSync(join(dir, "..", ".lastro.yaml"), "");
  mkdirSync(join(dir, "..", "docs", "models"), { recursive: true });
  writeFileSync(join(dir, "..", "docs", "models", "M-toy.json"), JSON.stringify(toy));
  const ws = openWorkspace(dir);
  const proof = (id, intent) => ({ id, slug: "free", name: "Free", description: "Members ship free.", ...(intent ? { intent } : {}), feature: "F-001", model: "toy", subject: "toy", check: { kind: "clause", requires: v("in.member"), ensures: op("eq", v("out.fee"), c(0)), assumptions: [] }, because: ["Members", "ship free"], status: "passed" });
  if (where === "established") ws.writeFeature({ id: "F-001", slug: "members-free", name: "Members free", description: TEXT, proofs: [proof("F-001.PF-01")], history: [] });
  if (where === "proposal") {
    const p = approvedProposal();
    p.proofs = [{ ...proof("P-001.PF-01", p.intents[0].id), status: "pending" }];
    ws.writeProposal(p);
  }
  const id = where === "established" ? "F-001.PF-01" : "P-001.PF-01";
  const r = await main(["show", id, ...(json ? ["--json"] : []), "--dir", dir]);
  const expected = Lastro.renderProof(proof(id), toy);
  return {
    code: r.code,
    printsNotation: r.body.text === expected.text,
    hasLines: JSON.stringify(r.body.lines) === JSON.stringify(expected.lines) && Array.isArray(r.body.lines),
  };
}

// I-05, I-16: what each prompt carries. Prompts keep the symbol notation (show); only derive asks for quotes.
export function promptNotation({ step }) {
  const proof = { id: "F-001.PF-01", slug: "free", name: "Free", description: "Members ship free.", feature: "F-001", model: "toy", subject: "toy", check: { kind: "clause", requires: v("in.member"), ensures: op("eq", v("out.fee"), c(0)), assumptions: [] }, status: "passed" };
  const uc = { id: "F-001", slug: "members-free", name: "Members free", description: TEXT, proofs: [proof], history: [] };
  const toy = { name: "toy", inputs: { member: { type: "bool" } }, outputs: { fee: { type: "int", min: 0, max: 5 } } };
  const p = approvedProposal();
  const prompt =
    step === "extract" ? Lastro.PROPOSE_SYSTEM + Lastro.proposeUserPrompt(PROSE, [uc])
    : step === "derive" ? Lastro.DERIVE_PROOFS_SYSTEM + Lastro.deriveProofsUserPrompt({ ...p, intents: p.intents.map((i) => ({ ...i, feature: "F-001", change: "modify" })), features: [{ feature: "F-001", slug: "members-free", change: "modify", name: "Members free", before: TEXT, after: TEXT, intents: [p.intents[0].id] }] }, [uc], { toy }, ["toy"])
    : step === "derive-features" ? Lastro.DERIVE_FEATURE_PROOFS_SYSTEM + Lastro.deriveFeatureProofsUserPrompt([uc], [uc], { toy }, ["toy"])
    : Lastro.QUOTE_PROOFS_SYSTEM + Lastro.quoteProofsUserPrompt(Lastro.quoteTargets([uc], []), { toy });
  return {
    readable: /\binput\.member\b|\boutput\.fee\b|exactly when|is one of \{/.test(prompt),
    asksQuotes: /"because"|quote per condition/.test(prompt),
  };
}

// I-06: the Go and .NET CLIs print the same notation as the TypeScript one, for a proof of this repository.
export function sdkParity({ cli }) {
  const root = REPO;
  const id = "P-free.F-fee";
  const repo = mkdtempSync(join(tmpdir(), "lastro-parity-"));
  const dir = join(repo, ".lastro");
  mkdirSync(dir, { recursive: true });
  const model = { name: "shipping", inputs: { subtotal: { type: "int", min: 0, max: 200, label: 'order "subtotal"' }, member: { type: "bool" }, tier: { type: "enum", values: ["gold", "basic"] } }, outputs: { fee: { type: "int", min: 0, max: 50 } } };
  // The docs/ layout (P-026): the model in docs/models, the feature in docs/features/fee/ with its proof.
  writeFileSync(join(repo, ".lastro.yaml"), "");
  mkdirSync(join(repo, "docs", "models"), { recursive: true });
  writeFileSync(join(repo, "docs", "models", "M-shipping.json"), JSON.stringify(model));
  const folder = join(repo, "docs", "features", "fee");
  mkdirSync(join(folder, "proofs"), { recursive: true });
  writeFileSync(join(folder, "F-fee.json"), JSON.stringify({ id: "F-fee", slug: "fee", name: "Fee", description: "Gold members never pay.", history: [] }));
  const check = { kind: "clause", requires: op("and", op("in", v("in.tier"), c("gold")), op("or", v("in.member"), op("ge", v("in.subtotal"), c(100.5)))), ensures: op("eq", v("out.fee"), op("ite", v("in.member"), c(0), op("sub", c(25), op("sub", c(2), c(1))))), assumptions: [] };
  writeFileSync(join(folder, "proofs", `${id}.json`), JSON.stringify({ id, slug: "free", name: "Free", description: "Free.", model: "shipping", subject: "shipping", check, because: ["Gold", "members", "never pay"], status: "passed" }));
  const ts = spawnSync(process.execPath, [join(root, "sdks/typescript/dist/src/cli.js"), "show", id, "--dir", dir], { encoding: "utf8" });
  const other =
    cli === "go"
      ? runTool("go", ["run", "./cmd/lastro-go", "show", id, "--dir", dir], { cwd: join(root, "sdks", "go") })
      : runTool("dotnet", ["run", "--project", join(root, "sdks", "dotnet", "src", "Lastro.Cli"), "--", "show", id, "--dir", dir]);
  return { same: ts.status === 0 && ts.stdout.length > 0 && other === ts.stdout };
}

// I-10: the review app finds each condition's quote in the intent's text to highlight it (apps/review/src/lib/quote.ts),
// for the quotes renderProof maps to condition lines, however the text wraps.
export async function reviewQuote({ spacing, present }) {
  const { quoteRange } = await import("../../../apps/review/src/lib/quote.ts");
  const intent = { none: "Members ship free when the order is paid.", wrapped: "Members ship\n  free when the order is paid.", double: "Members  ship free when the order is paid." }[spacing];
  const quote = present ? "Members ship free" : "Gold members pay nothing";
  const { lines } = Lastro.renderProof(clause(undefined, op("eq", v("out.y"), c(0)), [quote]), MODEL);
  const at = quoteRange(intent, lines[0]?.quote);
  return { highlighted: !!at && intent.slice(at.start, at.end).replace(/\s+/g, " ") === quote };
}

// I-12: the plugin's review in the chat shows the notation of the proofs an intent replaces and, once derived, of the
// proposal's proofs (the real renderReview, which asks the CLI: `lastro show <id> --json`).
export async function pluginReviewNotation({ replaces, derived }) {
  const { renderReview } = await import("../../../plugins/lastro/scripts/lib.mjs");
  const root = mkdtempSync(join(tmpdir(), "lastro-review-"));
  const dir = join(root, ".lastro");
  mkdirSync(dir, { recursive: true });
  const toy = { name: "toy", inputs: { member: { type: "bool" } }, outputs: { fee: { type: "int", min: 0, max: 5 } } };
  writeFileSync(join(dir, "..", ".lastro.yaml"), "");
  mkdirSync(join(dir, "..", "docs", "models"), { recursive: true });
  writeFileSync(join(dir, "..", "docs", "models", "M-toy.json"), JSON.stringify(toy));
  const check = { kind: "clause", requires: v("in.member"), ensures: op("eq", v("out.fee"), c(0)), assumptions: [] };
  const old = { id: "F-001.PF-01", slug: "old", name: "Old", description: "Members ship free.", feature: "F-001", model: "toy", subject: "toy", check, status: "passed" };
  const { openWorkspace } = await import("../dist/src/workspace.js");
  openWorkspace(dir).writeFeature({ id: "F-001", slug: "members-free", name: "Members free", description: TEXT, proofs: [old], history: [] });
  const p = approvedProposal();
  p.intents[0].replaces = replaces ? [{ proof: old.id, reason: "members now pay 1" }] : [];
  p.proofs = derived ? [{ ...old, id: "P-001.PF-01", intent: p.intents[0].id, status: "pending", because: ["Members", "ship free"] }] : [];
  openWorkspace(dir).writeProposal(p);
  const cli = `node "${fileURLToPath(new URL("../dist/src/cli.js", import.meta.url))}"`;
  const ws = { root, dir, config: { cli }, file: (f) => join(dir, f) };
  const features = [{ id: "F-001", slug: "members-free", name: "Members free", description: TEXT, proofs: [old], history: [] }];
  const md = renderReview({ ws, proposal: p, features, pending: [] });
  const block = (id) => md.includes(`proof ${id} on toy`) && md.includes("```");
  return { showsReplaced: block(old.id), showsDerived: md.includes("**Derived proofs**") && block("P-001.PF-01") };
}

// I-13: the Lastro pane carries each proof's notation, written by the plugin when it proves, for the current proposal
// only (plugins/lastro-board/hooks/board.ts); the board keeps one row per proof.
export async function boardNotation({ written, sameProposal }) {
  const { readBoard } = await import("../../../plugins/lastro-board/hooks/board.ts");
  const p = approvedProposal();
  const check = { kind: "clause", requires: v("in.member"), ensures: op("eq", v("out.fee"), c(0)), assumptions: [] };
  p.proofs = ["P-001.PF-01", "P-001.PF-02"].map((id) => ({ id, slug: id.slice(-5).toLowerCase(), name: id, description: "Members ship free.", intent: p.intents[0].id, feature: "F-001", model: "toy", subject: "toy", check, status: "pending" }));
  const notation = written ? JSON.stringify({ proposal: sameProposal ? "P-001" : "P-002", proofs: { "P-001.PF-01": "proof P-001.PF-01 on toy\nwhen\n  input.member\nensures\n  output.fee = 0" } }) : undefined;
  const board = readBoard({ config: JSON.stringify({ models: {} }), proposal: JSON.stringify(p), notation });
  return { opensNotation: board.proofs[0].notation?.startsWith("proof P-001.PF-01 on toy") === true, oneRowPerProof: board.proofs.length === 2 && board.proofs[1].notation === undefined };
}

// I-15: the docs page on reading proofs is in the sidebar, and its examples are what the SDK renders.
export async function docsNotation({ page }) {
  const { NAV } = await import("../../../apps/docs/src/content/nav.ts");
  const N = await import("../../../apps/docs/src/content/notation.ts");
  const listed = NAV.some((s) => s.pages.some((x) => x.slug === page));
  return { listed, examplesMatch: Lastro.renderProof(N.REGIONAL_PROOF, N.LABELED_MODEL).text === N.REGIONAL_TEXT && Lastro.renderProof(N.SCENARIO_PROOF).text === N.SCENARIO_TEXT };
}
