// Proofs that cannot run on this machine (P-aplicar-com-regressoes-de-ambiente): the setup error, the run's notRun list,
// the reports, apply with waived regressions and the waiver itself, as subjects Lastro can prove. Each export takes a
// model's inputs (docs/models/M-<name>.json) and runs the real SDK and CLI (dist/, so build it first with
// `npm run build -w lastro`) to produce the model's outputs.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Lastro from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { createReviewApi } from "../dist/src/ui/server.js";

const TOY = { name: "toy", inputs: { x: { type: "int", min: 0, max: 3 } }, outputs: { y: { type: "bool" } } };
const Y = { op: "eq", args: [{ var: "out.y" }, { const: true }] };
const POLICY = (submitterCanApprove = true) => ({ approvals: 1, submitterCanApprove });

/** A clause proof on the toy model, run by `subject`. */
const proofOf = (id, feature, subject, status = "passed") => ({
  id, slug: id.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: id, description: `${id} holds`, intent: "P-000.I-01", feature,
  model: "toy", subject, check: { kind: "clause", ensures: Y, assumptions: [] }, status,
});
const feature = (id, slug, proofs = []) => ({ id, slug, name: slug, description: `What ${slug} does.`, proofs, history: [] });

/** What a subject does: passes, breaks the proof, or is not on this machine at all. */
const SUBJECTS = { pass: "ok", violated: "broken", notrun: "elsewhere" };
const subjects = { ok: () => ({ y: true }), broken: () => ({ y: false }) };

const REG = "P-old.F-checkout";
const OWN = "P-new.F-checkout";

/** An approved proposal that changes F-checkout, whose own proof runs on `own` and whose kept proof on `regression`. */
function setupOf(own, regression, { extra = [], policy = POLICY(), submittedBy = "ana" } = {}) {
  const features = [feature("F-checkout", "checkout", [proofOf(REG, "F-checkout", SUBJECTS[regression]), ...extra])];
  let p = Lastro.proposalFromExtraction(
    { id: "P-001", prose: "Change the checkout.", submittedBy, features, policy },
    {
      name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
      intents: [{ slug: "the-change", name: "The change", description: "The checkout changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }],
      features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }],
    },
  );
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "bruno").approveAll().done(), features);
  p.proofs = [{ ...proofOf(OWN, "F-checkout", SUBJECTS[own], "pending"), intent: p.intents[0].id }];
  return { p, features };
}

const proved = async (own, regression, o = {}) => {
  const { p, features } = setupOf(own, regression, o);
  const { proposal } = await Lastro.proveProposal(p, features, { subjects, models: { toy: TOY } });
  return { p: proposal, features };
};

const refused = (f) => {
  try {
    return [undefined, f()];
  } catch (e) {
    if (e instanceof Lastro.ProposalError) return [e.problems, undefined];
    throw e;
  }
};

async function withWorkspace(f, init = []) {
  const root = mkdtempSync(join(tmpdir(), "lastro-not-run-"));
  const dir = join(root, ".lastro");
  try {
    writeFileSync(join(root, "toy.json"), JSON.stringify(TOY));
    writeFileSync(join(root, "ok.mjs"), "export default () => ({ y: true });\n");
    const r = await main(["init", "--model", join(root, "toy.json"), "--subject", "./ok.mjs", ...init, "--dir", dir]);
    if (r.code !== 0) throw new Error(`init failed: ${JSON.stringify(r.body)}`);
    return await f({ root, dir, ws: openWorkspace(dir), cli: (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// I-01, I-02, I-03, I-05: a subject or a driver that throws the setup error makes its proofs not-run; a plain error does not.
export async function setupErrorRun({ thrown, where }) {
  const fail = () => {
    if (thrown === "setup") throw new Lastro.SetupError("go is not on PATH");
    if (thrown === "plain") throw new Error("boom");
  };
  const base = { id: "P-x.F-x", slug: "x", name: "x", description: "x", intent: "P-x.I-01", feature: "F-x", model: "toy", subject: "toy", status: "pending" };
  const proof =
    where === "clause" ? { ...base, check: { kind: "clause", ensures: Y, assumptions: [] } }
    : where === "scenario" ? { ...base, check: { kind: "scenario", input: { x: 2 }, expect: Y, assumptions: [] } }
    : { ...base, check: { kind: "driven", surface: { kind: "command", locator: "x" }, steps: [{ input: { x: 2 }, expect: { y: true } }] } };
  const o = {
    models: { toy: TOY },
    // The subject fails on one input only: a setup error anywhere is enough.
    subjects: { toy: ({ x }) => (x === 2 && fail(), { y: true }) },
    drive: { run: async () => (fail(), { verdict: "evidenced", passed: true }) },
  };
  const { outcomes } = await Lastro.runProofs([{ proof, role: "proposal" }], o);
  const r = outcomes[0];
  return { verdict: r.verdict === "weak" || r.verdict === "vacuous" ? "violated" : r.verdict, setupNote: (r.note ?? "").startsWith("setup: go is not on PATH") };
}

// The CLI's prove output keeps the not-run proofs apart from the failures (I-04), once per process.
let separates;
async function proveSeparates() {
  separates ??= withWorkspace(async ({ ws, cli }) => {
    const { p, features } = setupOf("pass", "notrun");
    p.proofs[0].subject = "toy";
    for (const u of features) ws.writeFeature(u);
    ws.writeProposal(p);
    const r = await cli("prove", p.id);
    const notRun = (r.body.notRun ?? []).map((x) => x.proof);
    const failures = (r.body.failures ?? []).map((x) => x.proof);
    return notRun.includes(REG) && !failures.includes(REG) && (r.body.notRun ?? []).every((x) => !!x.note);
  });
  return separates;
}

// I-04: the run lists the proofs that did not run apart; regressions and ok stay as strict as before.
export async function notRunList({ own, regression }) {
  const { p } = await proved(own, regression);
  const run = p.lastRun;
  return {
    ok: run.ok,
    regressionNotRun: run.notRun.includes(REG),
    ownNotRun: run.notRun.includes(OWN),
    regressionListed: run.regressions.includes(REG),
    proveSeparates: await proveSeparates(),
  };
}

/** The proposal proved with a kept proof that is `regression`, waived by bruno when `waived` (refused unless not-run). */
async function waivedRun(regression, waived) {
  const { p, features } = await proved("pass", regression);
  const [, w] = waived ? refused(() => Lastro.waiveNotRun(p, REG, "bruno", "roda no CI")) : [];
  return { p: w ?? p, features };
}

// I-06, I-07, I-14: the feedback shows the proofs that did not run apart, and the summary marks each one, a waived one with who and why.
export async function notRunReports({ regression, waived }) {
  const { p, features } = await waivedRun(regression, waived);
  const feedback = Lastro.proposalFeedback(p, features);
  const [fix, notRun = ""] = feedback.split("did not run on this machine");
  // The kept proof's line in the summary (its name is its id here), under the other changes' proofs.
  const line = Lastro.renderProposalSummary(p, features).split("Other changes' proofs")[1]?.split("\n").find((l) => l.includes(REG)) ?? "";
  return {
    feedbackNotRun: notRun.includes(REG),
    feedbackFix: fix.includes("breaks these proofs") && fix.includes(REG),
    receiptNotRun: line.startsWith("- ⏳") && line.includes(waived ? "roda no CI" : "subject elsewhere is not available"),
    receiptWaived: line.includes("waived by bruno: roda no CI"),
    receiptProved: /✅|🟡/.test(line),
  };
}

// I-08, I-09: apply goes through when every failure is a waived not-run regression, and otherwise says which failed how.
export async function applyWaivers({ approved, sameBaseline, own, regression, waived }) {
  let { p, features } = await proved(own, regression);
  if (waived) p = refused(() => Lastro.waiveNotRun(p, REG, "bruno", "roda no CI"))[1] ?? p;
  if (!approved) p = { ...p, hash: "sha256:changed" };
  const now = sameBaseline ? features : [...features, feature("F-later", "later")];
  const [problems, applied] = refused(() => Lastro.applyProposal(p, now));
  const message = (problems ?? []).find((x) => x.includes("last run failed")) ?? "";
  const failing = Lastro.blockingOf(p);
  const violatedPart = /violated: ([^;]*)/.exec(message)?.[1] ?? "";
  const notRunPart = /not run here: ([^;]*)/.exec(message)?.[1] ?? "";
  const ok = failing.every((x) => (x.verdict === "not-run" ? notRunPart.includes(x.proof) && (!x.note || notRunPart.includes(x.note)) && !violatedPart.includes(x.proof) : violatedPart.includes(x.proof) && !notRunPart.includes(x.proof)));
  return {
    applied: !problems,
    separates: ok,
    proofsJoined: !!applied?.features.find((u) => u.id === "F-checkout")?.proofs.some((x) => x.id === OWN),
  };
}

// I-10, I-11, I-12: `lastro waive` records a waiver only for a not-run regression, only by a reviewer the policy allows.
export async function waiveRules({ target, by, submitterCanApprove }) {
  const VIOLATED = "P-broken.F-checkout";
  const { p, features } = await proved("pass", "notrun", { extra: [proofOf(VIOLATED, "F-checkout", "broken")], policy: POLICY(submitterCanApprove) });
  const proof = { "notrun-regression": REG, "violated-regression": VIOLATED, "notrun-own": OWN, outside: "P-nope.F-checkout" }[target];
  if (target === "notrun-own") {
    // An own proof that did not run: the run as it would be with the proposal's subject missing.
    const o = p.lastRun.outcomes.find((x) => x.proof === OWN);
    Object.assign(o, { verdict: "not-run", passed: false, note: "subject elsewhere is not available" });
  }
  const name = { reviewer: "bruno", submitter: "ana", agent: "claude" }[by];
  return withWorkspace(async ({ ws, cli }) => {
    for (const u of features) ws.writeFeature(u);
    ws.writeProposal(p);
    const r = await cli("waive", proof, "--reason", "roda no CI", "--as", name, "--proposal", p.id);
    const w = (ws.proposal(p.id).waivers ?? []).find((x) => x.proof === proof);
    return {
      recorded: r.code === 0 && !!w,
      complete: !!w && w.by === name && w.reason === "roda no CI" && !Number.isNaN(Date.parse(w.at)),
    };
  });
}

// I-13: a new run keeps a waiver only while its regression still does not run.
export async function waiverReprove({ next }) {
  const { p, features } = await waivedRun("notrun", true);
  const later = { ...subjects, elsewhere: next === "proved" ? subjects.ok : next === "violated" ? subjects.broken : undefined };
  if (!later.elsewhere) delete later.elsewhere;
  const { proposal } = await Lastro.proveProposal(p, features, { subjects: later, models: { toy: TOY } });
  return { kept: (proposal.waivers ?? []).some((w) => w.proof === REG) };
}

// I-15: the review app lists the regressions that did not run and records a person's waiver, never an agent's.
export async function reviewWaive({ verdict, reviewer }) {
  const { p, features } = await proved("pass", verdict === "not-run" ? "notrun" : "violated");
  return withWorkspace(async ({ dir, ws }) => {
    for (const u of features) ws.writeFeature(u);
    ws.writeProposal(p);
    const name = reviewer === "person" ? "bruno" : "claude";
    const api = createReviewApi(dir, { reviewer: { reviewer: name, avatar: "", source: "env" } });
    const listed = Lastro.waivableOf(api.snapshot().proposals.find((x) => x.id === p.id)).some((w) => w.outcome.proof === REG);
    let recorded = false;
    try {
      const r = await api.review(p.id, api.snapshot().reviewer, { type: "waive", proof: REG, reason: "roda no CI" });
      recorded = (r.proposal.waivers ?? []).some((w) => w.proof === REG && w.by === name) && (ws.proposal(p.id).waivers ?? []).some((w) => w.proof === REG);
    } catch {
      recorded = false;
    }
    return { listed, recorded };
  });
}
