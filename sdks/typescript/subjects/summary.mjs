// The proposal's summary and the problem it states (P-summary-instead-of-receipt) as subjects Lastro can prove. Each
// export takes a model's inputs (docs/models/M-su_*.json) and runs the real SDK and CLI (dist/, so build it first with
// `npm run build -w lastro`) to produce the model's outputs.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { runTool } from "./toolchain.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PROSE = "Change the checkout. Change it again. Drop the old one.";
const QUOTES = ["Change the checkout.", "Change it again.", "Drop the old one."];
const PROBLEM = "Buyers could not tell the fee.";
const REG = "P-old.F-checkout";
const TOY = { name: "toy", inputs: { x: { type: "int", min: 0, max: 3 } }, outputs: { y: { type: "bool" } } };
const CHECK = { kind: "clause", ensures: { op: "eq", args: [{ var: "out.y" }, { const: true }] }, assumptions: [] };

const proofOf = (id, name, intent, status = "pending") => ({
  id, slug: id.split(".")[0].slice(2), name, description: `${name}, described.`, intent, feature: "F-checkout", model: "toy", subject: "toy", check: CHECK, status,
});
const FEATURES = [{
  id: "F-checkout", slug: "checkout", name: "Checkout", description: "The old checkout.", history: [],
  proofs: [proofOf(REG, "The kept rule", "P-000.I-01", "passed")],
}];

/** The extraction's answer with `n` intents on the checkout; the ones in `beyond` cannot be proved. */
const answerOf = ({ n = 1, beyond = [], problem = PROBLEM, notPromised = [] } = {}) => ({
  name: "Checkout fee", slug: "fee", description: "A change.", decisions: [], notPromised,
  ...(problem === null ? {} : { problem }),
  intents: Array.from({ length: n }, (_, k) => ({
    slug: `intent-${k + 1}`, name: `Title ${k + 1}`, description: `Intent ${k + 1} changes it.`, change: "modify", feature: "checkout",
    provability: beyond.includes(k) ? "beyond-proof" : "formal", beyondProofReason: beyond.includes(k) ? "human-judgment" : "none", quote: QUOTES[k], replaces: [],
  })),
  features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "The new checkout." }],
});
const extracted = (answer) => Lastro.proposalFromExtraction({ id: "P-fee", prose: PROSE, submittedBy: "ana", features: FEATURES, policy: { approvals: 1, submitterCanApprove: true } }, answer);
const reviewed = (p, act = (r) => r) => Lastro.approveProposal(act(Lastro.reviewProposal(p, "ana")).approveAll().done(), FEATURES);

const INPUT = { x: 2 };
const outcomeOf = (id, role, verdict) => ({
  proof: id, role, feature: "F-checkout", verdict, passed: verdict === "proved" || verdict === "evidenced",
  ...(verdict === "violated" ? { counterexample: { input: INPUT, output: { y: false } } } : {}),
  ...(verdict === "not-run" ? { note: "setup: go is not on PATH" } : {}),
});
/** `p` after a run whose proofs ended as `verdicts` says: [intent index, verdict] each. */
function ran(p, verdicts, others = []) {
  const proofs = verdicts.map(([k], n) => proofOf(`P-p${n + 1}.F-checkout`, `Proof ${n + 1}`, p.intents[k].id));
  const outcomes = [...verdicts.map(([, v], n) => outcomeOf(proofs[n].id, "proposal", v)), ...others.map((v) => outcomeOf(REG, "regression", v))];
  return { ...p, proofs, lastRun: { ok: outcomes.every((o) => o.passed), outcomes, regressions: outcomes.filter((o) => o.role === "regression" && !o.passed).map((o) => o.proof), replacedStillPass: [], unproved: [] } };
}

const PROBLEM_TITLES = ["## Problem\n", "## Problema\n"];
// What the receipt carried and the summary leaves to the other tabs: ids, hashes, rules, description diffs, quotes.
const DETAIL = [/\b[PF]-[a-z0-9]/, /\bI-\d/, /sha256/, /out\.y|in\.x|ensures|requires|∧|⇒/, /The old checkout\.|The new checkout\./, /, described\./, /```/, /changes it\./];

// I-01: what the text has, by whether the proofs ran, whether the problem is known, the language and a rejected intent.
export function summaryText({ ran: hasRun, problem, language, rejected }) {
  let p = extracted(answerOf({ n: 3, notPromised: ["speed"], ...(problem ? {} : { problem: "" }) }));
  // Rejecting an intent makes the feature's text stale; written again, it is approved with the rest.
  p = reviewed(p, (r) => (rejected ? r.reject("I-03", "out of scope").rewriteAfter("F-checkout", "The new checkout.") : r));
  if (hasRun) p = ran(p, [[0, "proved"], [1, "evidenced"]]);
  const text = Lastro.renderProposalSummary(p, FEATURES, language);
  return {
    problemSection: PROBLEM_TITLES.some((t) => text.includes(t)),
    heading: /^## ((?:What|O que) .*)$/m.exec(text)?.[1] ?? "none",
    proofsListed: text.includes("- ✅ Proof 1") && text.includes("- 🟡 Proof 2"),
    rejectedListed: rejected && text.includes("Title 3"),
    detail: DETAIL.some((re) => re.test(text)),
    notPromised: /speed|not promised|não prometido/i.test(text),
  };
}

// I-01: prove and apply write P-<slug>.summary.md, name it in their output, and write no receipt; git ignores the file.
const fileRuns = new Map();
async function filesOf(command) {
  const root = mkdtempSync(join(tmpdir(), "lastro-summary-"));
  const dir = join(root, ".lastro");
  const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
  try {
    writeFileSync(join(root, "toy.json"), JSON.stringify(TOY));
    writeFileSync(join(root, "ok.mjs"), "export default () => ({ y: true });\n");
    await cli("init", "--model", join(root, "toy.json"), "--subject", "./ok.mjs");
    const ws = openWorkspace(dir);
    for (const f of FEATURES) ws.writeFeature(f);
    const p = reviewed(extracted(answerOf()));
    p.proofs = [proofOf("P-new.F-checkout", "The new rule", p.intents[0].id)];
    ws.writeProposal(p);
    let r = await cli("prove", p.id);
    const file = join(dir, "proposals", "P-fee.summary.md");
    if (command === "apply" && r.code === 0) {
      rmSync(file, { force: true });
      r = await cli("apply", p.id);
    }
    if (r.code !== 0) throw new Error(`${command} failed: ${JSON.stringify(r.body)}`);
    execFileSync("git", ["init", "-q", root]);
    const status = execFileSync("git", ["-C", root, "status", "--porcelain", "-uall"], { encoding: "utf8" });
    return {
      summary: existsSync(file) && readFileSync(file, "utf8").startsWith("# Checkout fee\n✅ Proved\n"),
      receipt: existsSync(join(dir, "proposals", "P-fee.receipt.md")) || "receipt" in r.body,
      named: String(r.body.summary ?? "").endsWith("P-fee.summary.md"),
      local: existsSync(file) && !status.includes("summary.md"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
export function summaryFiles({ command }) {
  if (!fileRuns.has(command)) fileRuns.set(command, filesOf(command));
  return fileRuns.get(command);
}

const SYMBOL = { "✅": "proved", "🟡": "sampled", "⚪": "beyond", "❌": "failed", "⏳": "not-run" };

// I-02: the mark a proof's verdict gets, in the data and in the text, and its counterexample.
export function summaryMark({ verdict }) {
  const p = ran(reviewed(extracted(answerOf())), [[0, verdict]]);
  const line = Lastro.renderProposalSummary(p, FEATURES).split("\n").find((l) => l.includes("Proof 1")) ?? "";
  const mark = Lastro.summarizeProposal(p, FEATURES).intents[0].proofs[0].mark;
  if (SYMBOL[[...line][2]] !== mark) throw new Error(`the text and the data disagree: ${line} / ${mark}`);
  return { mark, counterexample: line.includes(JSON.stringify(INPUT)) };
}

const VERDICT = { proved: "proved", sampled: "evidenced", failed: "violated", "not-run": "not-run" };
const OTHER = { none: ["proved"], broken: ["violated"], "not-run": ["not-run"], waived: ["not-run"] };
const STATUS = { "✅ Proved": "proved", "🟡 Partly proved": "partial", "❌ Failed": "failed", "⏳ Not proved": "unproved" };

// I-02: the status of two intents, `a` and `b`, with another change's proof, and what is said of it.
export function summaryStatus({ ran: hasRun, a, b, other }) {
  const marks = [a, b];
  let p = reviewed(extracted(answerOf({ n: 2, beyond: [0, 1].filter((k) => marks[k] === "beyond") })));
  if (hasRun) {
    p = ran(p, marks.flatMap((m, k) => (m === "beyond" ? [] : [[k, VERDICT[m]]])), OTHER[other]);
    if (other === "waived") p = Lastro.waiveNotRun(p, REG, "bruno", "it runs in CI");
  }
  const text = Lastro.renderProposalSummary(p, FEATURES);
  return {
    status: STATUS[text.split("\n")[1]],
    otherShown: text.includes("Other changes' proofs") && text.includes("The kept rule"),
    waiver: text.includes("waived by bruno: it runs in CI"),
    beyondReason: text.includes("- ⚪ cannot be proved: it needs a person's judgment"),
  };
}

// I-02: how many of an intent's `proofs` are listed and how many are left out, when the proof at position `bad` fails
// (0: none does), and whether that one is listed.
export function summaryShown({ proofs, bad }) {
  const verdicts = Array.from({ length: proofs }, (_, k) => [0, k + 1 === bad ? "violated" : "proved"]);
  const p = ran(reviewed(extracted(answerOf())), verdicts);
  const text = Lastro.renderProposalSummary(p, FEATURES);
  const listed = text.split("\n").filter((l) => /^- . Proof \d/u.test(l));
  return {
    shown: listed.length,
    more: Number(/^- and (\d+) more$/m.exec(text)?.[1] ?? 0),
    badShown: listed.some((l) => l.startsWith(`- ❌ Proof ${bad}`)),
  };
}

// I-03: the extraction asks for the problem and records it; an answer without one is still valid, and the approval hash
// never depends on it.
export function problemExtracted({ answered }) {
  const without = reviewed(extracted(answerOf({ problem: null })));
  let p;
  try {
    p = reviewed(extracted(answerOf({ problem: { absent: null, blank: "  ", text: PROBLEM }[answered] })));
  } catch {
    return { recorded: false, valid: false, hashSame: false, asks: false };
  }
  return {
    recorded: p.problem?.text === PROBLEM,
    valid: Lastro.isProposalApproved(p),
    hashSame: p.hash === without.hash,
    asks: Lastro.instructions("propose").schema.required.includes("problem") && /^- problem: .*Never describe the solution/m.test(Lastro.instructions("propose").system),
  };
}

// I-04: a correction at any stage, through the SDK and the CLI, keeps the whole review.
const NEW_TEXT = "The fee was a surprise.";
export async function problemCorrected({ status, text, via }) {
  let p = extracted(answerOf());
  if (status === "open") p = Lastro.reviewProposal(p, "ana").approve("I-01").done();
  else p = reviewed(p);
  if (status === "open") p = { ...p, status: "open" };
  if (status === "proved" || status === "applied") p = { ...ran(p, [[0, "proved"]]), status };
  const words = text === "new" ? NEW_TEXT : "  ";
  const kept = (next) => {
    const { problem: _a, ...before } = p;
    const { problem: _b, ...after } = next;
    return JSON.stringify(after) === JSON.stringify(before);
  };
  const recorded = (next) => next.problem?.text === NEW_TEXT && next.problem.by === "bruno" && next.problem.original === PROBLEM;
  if (via === "sdk") {
    try {
      const next = Lastro.correctProblem(p, "bruno", words);
      return { accepted: true, recorded: recorded(next), reviewKept: kept(next) };
    } catch {
      return { accepted: false, recorded: recorded(p), reviewKept: true };
    }
  }
  const root = mkdtempSync(join(tmpdir(), "lastro-problem-"));
  try {
    const dir = join(root, ".lastro");
    await main(["init", "--dir", dir]);
    const file = join(dir, "proposals", "P-fee.json");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(p));
    const r = await main(["review", "P-fee", "--as", "bruno", "problem", words, "--dir", dir]).catch(() => ({ code: 2 }));
    const next = JSON.parse(readFileSync(file, "utf8"));
    return { accepted: r.code === 0, recorded: recorded(next), reviewKept: kept(next) };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// I-04: the problem after the prose is extracted again, by how the new answer reads it and whether it was corrected.
const READING = { same: PROBLEM, "case-and-space": `  ${PROBLEM.toUpperCase().replace(" ", "   ")} `, other: "Shipping was never charged.", none: null };
export function problemCarried({ reading, corrected }) {
  let before = reviewed(extracted(answerOf()));
  if (corrected) before = Lastro.correctProblem(before, "bruno", NEW_TEXT);
  const next = Lastro.carryProposalReview(before, extracted(answerOf({ problem: READING[reading] })));
  const said = next.problem?.text;
  return { text: said === NEW_TEXT ? "corrected" : said === READING.other ? "new" : said?.toLowerCase().replace(/\s+/g, " ") === PROBLEM.toLowerCase() ? "first" : "none" };
}

// I-01, I-03: the Go and .NET suites compare the summary, the prompts, the correction and the CLIs' files with this SDK's.
const sdkRuns = new Map();
export function summarySdks({ sdk }) {
  if (!sdkRuns.has(sdk)) {
    try {
      const o = { env: { ...process.env, LASTRO_REQUIRE_CROSSCHECK: "1" } };
      if (sdk === "go") runTool("go", ["test", "-count=1", "-run", "Summary|CorrectingTheProblem|SharedWorkspace", "./..."], { ...o, cwd: join(ROOT, "sdks", "go") });
      else runTool("dotnet", ["test", join(ROOT, "sdks", "dotnet"), "--filter", "FullyQualifiedName~SummaryTests|FullyQualifiedName~BothSdksSendTheSameLlmRequests|FullyQualifiedName~OneWorkspaceShared"], o);
      sdkRuns.set(sdk, true);
    } catch (e) {
      if (e.name === "LastroSetupError") throw e;
      console.error(e.message);
      sdkRuns.set(sdk, false);
    }
  }
  return { same: sdkRuns.get(sdk) };
}
