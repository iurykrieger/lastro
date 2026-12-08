// A proposal's stages (UC-084, P-017) as subjects Lastro can prove: the SDK's proposalStage and stage log on real
// proposals built through the SDK (extract, review, approve, derive, prove, apply), the CLI's `status` on throwaway
// workspaces, the shared fixture the Go and .NET SDKs check, and the UI tests that keep the graph and the boards.
// The models are in .lastro/models/.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { main } from "../dist/src/cli.js";
import { applyProposal, approveProposal, carryProposalReview, deriveProofs, extractProposal, proposalStage, proveProposal, reviewProposal, stageLine } from "../dist/src/index.js";
import { stageRecord } from "../dist/src/workspace.js";

const SDK = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(SDK, "..", "..");

const MODEL = { name: "fee", inputs: { subtotal: { type: "int", min: 0, max: 20 }, member: { type: "bool" } }, outputs: { fee: { type: "enum", values: [0, 15] } } };
const models = { fee: MODEL };
const setup = { models, subjects: ["fee"] };
const policy = { approvals: 1, submitterCanApprove: true };
const PROSE = "Orders of 10 or more ship free. Every other order pays 15.";
const j = (e) => JSON.stringify(e);
const FREE = j({ op: "eq", args: [{ var: "out.fee" }, { const: 0 }] });
const PAYS = j({ op: "eq", args: [{ var: "out.fee" }, { const: 15 }] });

const extraction = (second = "Every other order pays 15.") => ({
  name: "Fee",
  slug: "fee",
  description: "",
  intents: [
    { slug: "free-from-10", name: "Free from 10", description: "Orders of 10 or more ship free.", change: "add", useCase: "fee", provability: "formal", beyondProofReason: "none", quote: "Orders of 10 or more ship free.", replaces: [], views: [] },
    { slug: "pays-15", name: "Pays 15", description: second, change: "add", useCase: "fee", provability: "formal", beyondProofReason: "none", quote: "Every other order pays 15.", replaces: [], views: [] },
  ],
  useCases: [{ slug: "fee", change: "add", name: "Fee", after: "Orders of 10 or more ship free; every other order pays 15." }],
  decisions: [],
  notPromised: [],
});

const proof = (intent, slug, requires, ensures, because) => ({ intent, slug, name: slug, description: slug, model: "fee", subject: "fee", kind: "clause", requires, ensures, assumptions: [], inputJson: "", expect: "", because, replaces: [], clauseKind: "", surfaceJson: "", stepsJson: "", actionsJson: "", tolerance: 0 });
const DERIVE = {
  proofs: [
    proof("P-001.I-01", "free", j({ op: "ge", args: [{ var: "in.subtotal" }, { const: 10 }] }), FREE, ["Orders of 10 or more", "ship free"]),
    proof("P-001.I-02", "pays", j({ op: "lt", args: [{ var: "in.subtotal" }, { const: 10 }] }), PAYS, ["Every other order", "pays 15"]),
  ],
  decisions: [],
};
const RAISING = {
  proofs: [DERIVE.proofs[0]],
  decisions: [{ slug: "members", name: "Members", question: "Do members pay too?", options: [{ label: "Yes", consequence: "a" }, { label: "No", consequence: "b" }], recommended: 0, intents: ["P-001.I-02"], breaks: "" }],
};
const ask = (extract, derive) => async (req) => structuredClone(req.step === "extract" ? extract : derive);
const right = ({ subtotal }) => ({ fee: subtotal >= 10 ? 0 : 15 });
const wrong = ({ subtotal }) => ({ fee: subtotal > 10 ? 0 : 15 });

const extracted = () => extractProposal(ask(extraction(), DERIVE), { id: "P-001", prose: PROSE, submittedBy: "ana", useCases: [], policy });
const approved = async () => approveProposal(reviewProposal(await extracted(), "ana").approveAll().done(), []);
const derived = async (derive = DERIVE) => deriveProofs(ask(extraction(), derive), await approved(), [], setup);
const run = async (p, subject) => (await proveProposal(p, [], { subjects: { fee: subject }, models })).proposal;

/** A real proposal whose status the SDK computed: reached through review, derivation, runs and apply. */
async function reach(reached, reviewed, ran) {
  switch (reached) {
    case "open":
      return reviewed ? reviewProposal(await extracted(), "ana").approve("P-001.I-01").done() : await extracted();
    case "changes-requested":
      return reviewProposal(await extracted(), "ana").amend("P-001.I-02", "Every other order pays 15 at checkout.").done();
    case "approved":
      return approved();
    case "proving":
      return ran ? run(await derived(), wrong) : derived();
    case "proved":
      return run(await derived(), right);
    case "applied":
      return applyProposal(await run(await derived(), right), []).proposal;
  }
}

// I-01, I-02, I-04: the stage of a proposal at each status, closed or not; the status itself does not change.
export async function proposalStageOf({ reached, reviewed, ran, closed }) {
  const open = await reach(reached, reviewed, ran);
  const p = closed ? { ...open, status: "closed" } : open;
  const before = JSON.stringify(p);
  const s = proposalStage(p);
  const o = proposalStage(open);
  return { stage: s.stage, outcome: s.outcome ?? "none", closed: s.closed, statusKept: JSON.stringify(p) === before && p.status === (closed ? "closed" : open.status), sameAsOpen: s.stage === o.stage && (s.outcome ?? "") === (o.outcome ?? "") };
}

// I-03: intents sent back to review by a re-extraction or a derivation move the proposal back to In review, and the
// stage log marks the step back.
export async function stageStepBack({ from, via }) {
  const p = from === "testing" ? await run(await derived(), wrong) : await approved();
  let next;
  if (via === "re-extraction") {
    const fresh = await extractProposal(ask(extraction("Every other order pays 15 at checkout."), DERIVE), { id: "P-001", prose: PROSE, submittedBy: "ana", useCases: [], policy, previous: p });
    next = carryProposalReview(p, fresh);
  } else next = await deriveProofs(ask(extraction(), RAISING), p, [], setup);
  const record = stageRecord(p, next, "T");
  return { stage: proposalStage(next).stage, back: record?.back === true, logged: record?.stage === "in-review" };
}

/** One proposal per stage, from the shared fixture the three SDKs check. */
const FIXTURE = join(SDK, "test", "stages.fixture.json");
const fixture = () => JSON.parse(readFileSync(FIXTURE, "utf8"));
const CASE_OF = { proposed: 0, "in-review": 1, implementing: 4, testing: 6, done: 8 };

// I-04: TypeScript gives every fixture case its stage, line and records; the Go and .NET tests check the same fixture.
export function stageSdks({ sdk, at }) {
  const fx = fixture();
  if (sdk === "typescript") {
    const c = fx.cases[at];
    const steps = fx.steps.every((s) => JSON.stringify(stageRecord(s.before < 0 ? undefined : fx.cases[s.before].proposal, fx.cases[s.after].proposal, "T") ?? null) === JSON.stringify(s.record));
    return { agrees: JSON.stringify(proposalStage(c.proposal)) === JSON.stringify(c.stage) && stageLine(c.stage) === c.line && steps };
  }
  const [file, call] = sdk === "go" ? [join(SDK, "..", "go", "proposal_test.go"), /ProposalStageOf\(c\.Proposal\)[\s\S]*StageRecordOf\(/] : [join(SDK, "..", "dotnet", "tests", "Lastro.Tests", "CoreTests.cs"), /ProposalStages\.Of\(c\.Proposal\)[\s\S]*ProposalStages\.RecordOf\(/];
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  return { agrees: text.includes("stages.fixture.json") && call.test(text) };
}

// I-05: `lastro status` shows each proposal's stage next to its status, in the list and for one proposal.
export async function statusStage({ stage, one }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-stage-"));
  const lastro = join(root, ".lastro");
  try {
    await main(["init", "--dir", lastro]);
    const p = fixture().cases[CASE_OF[stage]].proposal;
    mkdirSync(join(lastro, "proposals"), { recursive: true });
    writeFileSync(join(lastro, "proposals", `${p.id}-${p.slug}.json`), JSON.stringify(p));
    const r = await main(one ? ["status", p.id, "--dir", lastro] : ["status", "--dir", lastro]);
    const entry = one ? r.body.proposal : r.body.proposals?.[0];
    return { shows: entry?.status === p.status && entry?.stage?.stage === stage };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// I-06..I-09: the UI tests that keep the graph, its selection, the list and the boards exist.
const REVIEW_SPEC = join(REPO, "apps", "review", "e2e", "review.spec.ts");
const TESTS = {
  graph: [REVIEW_SPEC, /test\("the proposal page draws its stages: done filled, the current one highlighted, later ones empty"/],
  "step-back": [REVIEW_SPEC, /test\("an intent rejected while the proofs run sends the proposal back to In review, live, and the step is logged"/],
  closed: [REVIEW_SPEC, /test\("a closed proposal shows the stage it reached and that it was closed there"/],
  select: [REVIEW_SPEC, /test\("selecting a stage opens the review, the proofs or the receipt"/],
  list: [REVIEW_SPEC, /test\("each row of the proposals list shows a small graph of the same stages"/],
  board: [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /Stage: ● Proposed › ○ In review › ○ Implementing › ○ Testing › ○ Done/],
  pane: [join(REPO, "plugins", "lastro-board", "tests", "board.test.tsx"), /test\("the SDK's stage log wins over the phase: a step back to review"/],
};
export function stageUiTests({ test }) {
  const [file, pattern] = TESTS[test];
  return { present: existsSync(file) && pattern.test(readFileSync(file, "utf8")) };
}

// ---------------------------------------------------------------------------
// P-021: the stages as a vertical checklist in the review card
// ---------------------------------------------------------------------------

// I-02: how a stage and the line below it look, from the real kit module (no JSX, so Node loads it as is).
const LOOK = await import(pathToFileURL(join(REPO, "packages", "ui", "src", "lib", "stage-look.ts")).href);
export function stageLook({ state, next, closed }) {
  const last = next === "none";
  return { look: LOOK.lookOf(state, last, closed), line: LOOK.lineBelow(last ? undefined : next) };
}

// I-01..I-05: the review app's Playwright tests that keep the checklist exist.
const CHECKLIST_TESTS = {
  checklist: /test\("the review card lists the stages vertically, joined by a line: passed green, running yellow, not started gray"[\s\S]*?getByTestId\("review-box"\)\.getByTestId\("stage-steps"\)[\s\S]*?\.react-flow/,
  colors: /expect\(await looks\(page\)\)\.toEqual\(\["passed", "passed", "passed", "running", "waiting"\]\)[\s\S]*?expect\(await lines\(page\)\)\.toEqual\(\["true", "true", "true", "false"\]\)/,
  "review-checks": /toContainText\("2 of 2 intents settled"\)[\s\S]*?toContainText\("Every decision answered"\)/,
  "sent-back": /node\(page, "in-review"\)\.getByTestId\("stage-back"\)\)\.toHaveText\(\/\^Sent back from Testing on/,
  dots: /row\("P-003"\)\.locator\('\[data-look="running"\]'\)\)\.toHaveAttribute\("data-stage", "testing"\)/,
};
export function stageChecklistTests({ test }) {
  return { present: existsSync(REVIEW_SPEC) && CHECKLIST_TESTS[test].test(readFileSync(REVIEW_SPEC, "utf8")) };
}
