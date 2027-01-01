/**
 * Features, proposals, intents and proofs (proposal/v1).
 *
 *   prose ─▶ PROPOSAL ─extract─▶ INTENTS (add / modify / remove one feature) ─▶ review ─▶ approve
 *         ─derive─▶ PROOFS (pending) ─▶ code (anyone) ─▶ prove (+ every feature's proofs) ─▶ apply
 *
 * Everything here is pure and deterministic: no file system, no LLM. The LLM
 * answers come in through `proposalFromExtraction` and `proofsFromDerivation`
 * (see llm/proposal.ts), which check them before anything is kept. The proofs
 * run on the existing engine: each (model, subject) group becomes a ProofPlan
 * over a synthetic approved artifact, so verdicts are the engine's verdicts.
 */
import { call, runEngine } from "./engine.js";
import { type ChatAnswer } from "./chat.js";
import type { EnforcementLevel } from "./config.js";
import { type IntentView, type ViewOut } from "./views.js";
import { type IntentKind } from "./kinds.js";
import { type Expr } from "./spec/expr.js";
import { engineOptions, type VerifyOptions } from "./verify/engine.js";
import type { Grounds, ProposalOrigin, ProposalSetup } from "./bootstrap.js";
import { reviewDue, type Comparison, type SignOff, type SnapshotRecord, type UnexpectedChange } from "./snapshots.js";
import { type Surface, type SurfaceKind } from "./features.js";
import { isMachine, type MachineClause, type MachineModel } from "./machine.js";
import { type TranslatedRead } from "./language.js";
import type { AppliedFrom, PullRequestLink, Revision } from "./lifecycle.js";
import {
  isSetupError,
  type BeyondProofReason,
  type ClauseVerdict,
  type DecisionOption,
  type Env,
  type Evidence,
  type Model,
  type Provability,
  type SourceSpan,
  type Subject,
  type Value,
} from "./types.js";

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

export type ChangeKind = "add" | "modify" | "remove";
export const CHANGE_KINDS: readonly ChangeKind[] = ["add", "modify", "remove"];

/** How proposals are reviewed, from the `review` block of `.lastro.yaml`. */
export interface ProposalPolicy {
  /** Distinct reviewers who must approve each intent. Default 1. */
  approvals: number;
  /** Whether the person who submitted the prose counts as a reviewer. Default true. */
  submitterCanApprove: boolean;
}

export const DEFAULT_POLICY: ProposalPolicy = { approvals: 1, submitterCanApprove: true };

export type ProofCheck =
  | { kind: "clause"; requires?: Expr; ensures: Expr; assumptions: string[] }
  | { kind: "scenario"; input: Record<string, Value>; expect: Expr }
  /** A clause over a state-machine model (see machine.ts), checked across every interleaving of its actors. */
  | { kind: "machine"; clause: "invariant" | "step" | "reach"; requires?: Expr; ensures: Expr }
  /** A scenario driven through a surface: each step an input and the output expected from it. */
  | { kind: "driven"; surface: { kind: SurfaceKind; locator: string }; steps: DrivenStep[]; tolerance?: number }
  /** A property over fixed-seed action sequences on a surface; `invariant` reads the observed state as out.*. */
  | { kind: "property"; surface: { kind: SurfaceKind; locator: string }; actions: Record<string, unknown>[]; invariant: Expr; machine?: string; events?: string[] };

/** One step of a driven scenario. `reference` is a snapshot path (under .lastro/) the screen must match. */
export interface DrivenStep {
  input: Record<string, unknown>;
  expect: Record<string, unknown>;
  reference?: string;
}

/** A deterministic check of one intent. After it passes, it belongs to its feature as a regression test. */
export interface ProofEntry {
  /** A letter and a number, given when it is first written; no reference and no hash has it. */
  id?: string; // "PRF412"
  slug: string;
  name: string;
  description: string;
  /** The intent it checks; absent on a proof derived straight from its feature. */
  intent?: string; // "review-from-the-chat.I3"
  /** The slug of its feature. */
  feature: string;
  model: string;
  subject: string;
  check: ProofCheck;
  /**
   * The words each condition comes from: one quote per condition line of the
   * readable notation (each top-level part of requires, then of ensures; one for
   * a scenario), copied from the intent's text or, for a proof derived from a feature
   * , from its description. Display-only: never part of a check or a verdict.
   */
  because?: string[];
  /** The proof in Lean 4 (tactics) the derivation wrote, kept even when the kernel refuses it. */
  lean?: string;
  /** The superseded proofs this one takes the place of. */
  replaces?: string[];
  status: "pending" | "passed" | "failed";
  verdict?: ClauseVerdict;
  evidence?: Evidence;
  /** The language its name and description were written in (P-022); absent means en-US. */
  language?: string;
}

/** One thing the application does, as the code implements it, with the proofs that keep it working. */
export interface Feature {
  /** A letter and a number, given when it is first written; no reference and no hash has it. */
  id?: string; // "F81"
  slug: string;
  name: string;
  description: string;
  proofs: ProofEntry[];
  /** Applied proposals that added or changed it. */
  history: string[];
  /** How a user or client reaches it (see features.ts). Optional: files written before surfaces stay valid. */
  surfaces?: Surface[];
  /** The ids of the features it needs to work. */
  dependsOn?: string[];
  /** The language its name and description were written in (P-022); absent means en-US. */
  language?: string;
}

export interface ProofReplacement {
  proof: string;
  reason: string;
}

export type ProposalIntentStatus = "proposed" | "approved" | "amended" | "rejected";

/** One feature an intent affects: how, the sentence it changes there, and the proofs of that feature it replaces. */
export interface IntentAffect {
  change: ChangeKind;
  feature: string;
  replaces: ProofReplacement[];
  /**
   * The sentence of the feature's description the intent changes, before and after, copied verbatim ("" for a sentence
   * it adds or removes). Covered by the proposal's hash. Absent on intents extracted before P-024 (D5).
   */
  sentence?: IntentSentence;
}

/**
 * An intent is one decision of the change. Its own `change`, `feature`, `replaces` and `sentence` are the first feature
 * it affects and `also` holds the others, so an intent on one feature keeps the format and the hash it always had.
 * Read them all with `affectsOf`.
 */
export interface ProposalIntent extends IntentAffect {
  id: string; // "review-from-the-chat.I3": the proposal's slug and its place
  slug: string;
  name: string;
  description: string;
  /** The other features the decision affects; absent when there is only one. */
  also?: IntentAffect[];
  /** Features a reviewer took off the list when amending. */
  dropped?: IntentAffect[];
  provability: Provability;
  beyondProofReason?: BeyondProofReason;
  source: SourceSpan;
  status: ProposalIntentStatus;
  approvals: string[];
  reviewNote?: string;
  originalDescription?: string;
  /** Set when an approved or amended intent came back to review after a re-extraction: what the reviewer had approved. Cleared by the next review of the intent. */
  previous?: PreviousWording;
  /** Bootstrap: the files, tests and commits the behavior was read from. */
  grounds?: Grounds;
  /** Pictures extracted with the intent (P-009). Covered by the proposal's hash, so approving the intent approves them. */
  views?: IntentView[];
  /**
   * What the intent changes, from Lastro's fixed list (P-025): they decide its required demonstrations. Covered by the
   * proposal's hash. Absent on intents extracted before P-025, which require none.
   */
  kinds?: IntentKind[];
}

export interface IntentSentence {
  before: string;
  after: string;
}

/** Every feature an intent affects, the first one first. */
export function affectsOf(it: ProposalIntent): IntentAffect[] {
  return call("affectsOf", it);
}

/** How the intent affects one feature; undefined when it does not. */
export const affectOf = (it: ProposalIntent, feature: string): IntentAffect | undefined => affectsOf(it).find((a) => a.feature === feature);

/** The wording a reviewer approved before a re-extraction sent the intent back to review. */
export interface PreviousWording {
  description: string;
  /** The slug of the (first) feature the approved intent changed. */
  feature: string;
  /** The slugs of every feature it affected, when there were several. */
  features?: string[];
  approvals: string[];
  /** The views the reviewer approved, when the approved intent had any. */
  views?: IntentView[];
}

export interface FeatureChange {
  feature: string;
  slug: string;
  change: ChangeKind;
  name: string;
  /** modify: the feature's name before this change, set only when the change renames it (absent otherwise, so hashes stay). */
  renamedFrom?: string;
  /** modify/remove: copied from the feature by the SDK, never by the LLM. */
  before?: string;
  /** add/modify: the complete new description, every intent combined. */
  after?: string;
  intents: string[];
  /** Set when an intent of this feature was amended or rejected: `after` must be rewritten. */
  stale?: boolean;
  /** add/modify: the surfaces and dependencies after the change (a modify keeps the existing ones it does not remove). */
  surfaces?: Surface[];
  dependsOn?: string[];
}

export interface ProposalDecision {
  id: string; // "D1"
  slug: string;
  name: string;
  origin: "extraction" | "derivation" | "consistency-check";
  question: string;
  options: DecisionOption[];
  recommended: number;
  intents: string[];
  chosen?: number;
  answeredBy?: string;
}

export interface ThreadComment {
  by: string;
  text: string;
  /** An agent's reply: the pieces of the intent's text it changed since the thread started, or since its last reply. */
  change?: { before: string; after: string }[];
}

/** What a thread asks for: an answer, which changes nothing, or a change. */
export type ThreadType = "question" | "change";

export interface Thread {
  id: string; // "T1"
  /** An intent's id, a proof's slug, or "prose". */
  on: string;
  by: string;
  /** Missing in threads started before types: they count as change requests. */
  type?: ThreadType;
  /** What the intent said when the thread started: its description, then its sentence in each feature. */
  wording?: string[];
  comments: ThreadComment[];
  resolved: boolean;
  resolvedBy?: string;
}

export const isAgentName = (name: string): boolean => call("isAgentName", name);

/** A reviewer's waiver of a regression that could not run on this machine. */
export interface Waiver {
  proof: string;
  by: string;
  reason: string;
  at: string;
}

/** draft: iterated without review until `lastro propose` extracts it (iterate-on-drafts-and-amend-until-merged). */
export type ProposalStatus = "draft" | "open" | "changes-requested" | "approved" | "proving" | "proved" | "applied" | "closed";

/** One proof's outcome in the last run. */
export interface ProofOutcome {
  proof: string;
  feature: string;
  intent?: string;
  /**
   * "proposal": derived for this proposal; "regression": a feature's passed proof; "superseded": replaced by this
   * proposal; "feature": a feature's pending or failed proof, derived from its description (`lastro prove --features`).
   */
  role: "proposal" | "regression" | "superseded" | "feature";
  verdict: ClauseVerdict;
  passed: boolean;
  counterexample?: { input: Env; output: Env | null; error?: string };
  note?: string;
  /** When the run this result was reused from happened (ISO 8601); absent when the proof ran now. */
  reusedFrom?: string;
}

export interface ProposalRun {
  ok: boolean;
  outcomes: ProofOutcome[];
  /** Feature proofs (not superseded) that failed, not-run ones included. */
  regressions: string[];
  /** Proofs of any role that could not run on this machine (verdict not-run). Absent in runs recorded before it existed. */
  notRun?: string[];
  /** Superseded proofs that still pass: the behavior they guarded may not have changed. */
  replacedStillPass: string[];
  /** Features that would have no proofs after apply. Reported, never blocking. */
  unproved: string[];
}

/** The problem a proposal solves, in one or two sentences, and who corrected the extraction's reading of it. */
export interface ProblemStatement {
  text: string;
  /** What the extraction wrote, once a reviewer corrected it. */
  original?: string;
  by?: string;
}

export interface Proposal {
  lastro: "proposal/v1";
  /** A letter and a number, given when it is first written; no reference and no hash has it. */
  id?: string; // "P12"
  slug: string;
  name: string;
  description: string;
  /** Written by the extraction, corrected by a reviewer. Outside the reviewed core; absent in proposals written before it existed. */
  problem?: ProblemStatement;
  status: ProposalStatus;
  submittedBy: string;
  prose: string;
  baseline: string;
  intents: ProposalIntent[];
  features: FeatureChange[];
  decisions: ProposalDecision[];
  threads: Thread[];
  notPromised: string[];
  policy: ProposalPolicy;
  proofs: ProofEntry[];
  supersedes: string[];
  lastRun?: ProposalRun;
  /** Regressions a reviewer waived because they could not run here (not-run in the last run). Outside the approval hash. */
  waivers?: Waiver[];
  hash?: string;
  /** Where the proposal came from; a bootstrap proposal was read from the repository (see bootstrap.ts). */
  origin?: ProposalOrigin;
  /** Models and subjects the proposal adds to `docs/models/` and `docs/subjects/` at apply, reviewed with its intents. */
  setup?: ProposalSetup;
  /** Before and after snapshots, kept under .lastro/docs/, with their SHA-256 (see snapshots.ts). */
  snapshots?: SnapshotRecord[];
  /** The deterministic comparison of each before and after pair, from the last proof run. */
  comparisons?: Comparison[];
  /** Example outputs that changed although no approved clause applies to their input. */
  unexpected?: UnexpectedChange[];
  /** Reviewers' sign-offs on intents beyond proof for human judgment. */
  signoffs?: SignOff[];
  /** The statechart of each state-machine model the proofs use, in Mermaid, from the last proof run. */
  statecharts?: Record<string, string>;
  /** The language its texts were written in (P-022); absent means en-US. Outside the reviewed core. */
  language?: string;
  /** Reviewers who read it in translation (P-022). Outside the reviewed core: it never changes the hash. */
  readInTranslation?: TranslatedRead[];
  /** Reviews given in the chat, each with the reviewer's exact phrase (see chat.ts). Outside the reviewed core. */
  chatAnswers?: ChatAnswer[];
  /** Where its document was published (`lastro share --at`): updated there, never published twice. Outside the reviewed core. */
  document?: { url: string };
  /** The branch it is worked on, when it is not the main one. Outside the reviewed core. */
  branch?: string;
  /** The pull requests that carry its work, in stack order (`lastro link`). Outside the reviewed core. */
  pullRequests?: PullRequestLink[];
  /** Every extraction since it left draft, oldest first. Outside the reviewed core. */
  revisions?: Revision[];
  /** Set by apply: what it replaced, so an amendment can take the apply back. Outside the reviewed core. */
  appliedFrom?: AppliedFrom;
  /** Set when it was applied with proofs that had not passed: the enforcement level then and those proofs. */
  appliedWith?: AppliedWith;
}

/** The enforcement level an apply ran under and the proofs, new and regression, that had not passed. */
export interface AppliedWith {
  enforcement: EnforcementLevel;
  unpassed: string[];
}

/** How the Markdown records an apply with proofs that had not passed. */
export function appliedWithLines(a: AppliedWith): string[] {
  return call("appliedWithLines", a);
}

export { ProposalError } from "./errors.js";

// ---------------------------------------------------------------------------
// Ids, slugs, baseline
// ---------------------------------------------------------------------------

export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** What has an id and a slug. */
export type ItemKind = "proposal" | "feature" | "proof";

/** Whether the text is an id: `P12`, `F81`, `PRF412`. */
export const isId = (text: string): boolean => call("isId", text);

/** The item a person names by its slug, its id in any case, or its old prefixed id (`P-<slug>`, `F-<slug>`). */
export const itemOf = <T extends { id?: string; slug: string }>(items: T[], kind: ItemKind, text: string): T | undefined => call<T | null>("itemOf", items, kind, text) ?? undefined;

/** A proposal written before ids had numbers, as it is written now, with its approval as valid as it was. */
export const modernProposal = (p: Proposal): Proposal => call("modernProposal", p);

/** A proof's file name in its feature's proofs/: `<slug>.json`. */
export const fileNameOf = (e: { slug: string }) => `${e.slug}.json`;

/** A feature's passed proofs: its regression tests. Pending and failed ones (derived from its description) are not. */
export const passedProofs = (u: Pick<Feature, "proofs">): ProofEntry[] => u.proofs.filter((x) => x.status === "passed");

/** sha256 over the canonical features without their proofs: what the prose was read against. */
export function baselineOf(features: Feature[]): string {
  return call("baselineOf", features);
}

export function readPolicy(config: { review?: Partial<ProposalPolicy>; requiredApprovals?: number } | undefined): ProposalPolicy {
  return call("readPolicy", config);
}

/** Whitespace- and case-insensitive search, so a quote with reflowed lines still anchors. */
export function anchor(prose: string, quote: string): SourceSpan | undefined {
  return call("anchor", prose, quote);
}

// ---------------------------------------------------------------------------
// Extraction: the LLM's answer, checked
// ---------------------------------------------------------------------------

/** One feature an extracted intent affects, by slug: existing for modify/remove, new for add. */
export interface AffectOut {
  change: ChangeKind;
  feature: string;
  /** The feature's sentence before and after, verbatim; optional so that answers without them (bootstrap, older handoffs) still read. */
  sentenceBefore?: string;
  sentenceAfter?: string;
  replaces?: ProofReplacement[];
}

/** What the extract step returns. Features are named by slug; the SDK assigns ids. */
export interface ProposeOut {
  name: string;
  slug: string;
  description: string;
  /** What was wrong or missing before the change; optional so that answers without it (bootstrap, older handoffs) still read. */
  problem?: string;
  /** Each intent lists the features it affects; an answer written before `affects` existed names its only one directly. */
  intents: (Partial<AffectOut> & {
    affects?: AffectOut[];
    slug: string;
    name: string;
    description: string;
    provability: Provability;
    beyondProofReason: string; // "none" unless beyond-proof
    quote: string;
    /** The intent's kinds (P-025); optional so that answers without them (bootstrap, older handoffs) still read. */
    kinds?: string[];
    /** Views bound to the intent; optional so that answers without them (bootstrap) still read. */
    views?: ViewOut[];
  })[];
  features: { slug: string; change: ChangeKind; name: string; after: string; links?: LinksOut }[];
  decisions: { slug: string; name: string; question: string; options: DecisionOption[]; recommended: number; intents: string[] }[];
  notPromised: string[];
}

/** The surfaces and dependencies an extracted feature change adds or removes. Dependencies name feature slugs. */
export interface LinksOut {
  addSurfaces: Surface[];
  removeSurfaces: string[];
  addDependsOn: string[];
  removeDependsOn: string[];
}

export interface ProposeInput {
  /** The proposal's slug; without one, the answer's. */
  slug?: string;
  prose: string;
  submittedBy: string;
  features: Feature[];
  policy: ProposalPolicy;
  /** On a re-extraction: the proposal as reviewed so far. Its reviewed intents go into the request so the AI keeps their wording. */
  previous?: Proposal;
  /** The models views may name; a view naming another model or an unknown field is dropped. */
  models?: Record<string, Model | MachineModel>;
  /** Filled with one line per dropped view. */
  warnings?: string[];
}

/** Build a proposal from the extract step's answer. Throws ProposalError with every problem found. */
export function proposalFromExtraction(input: ProposeInput, out: ProposeOut): Proposal {
  return warned(input.warnings, call("proposalFromExtraction", input, out));
}

/** Adds what the engine warned about, as one line per dropped view, to the caller's list. */
export function warned(warnings: string[] | undefined, x: { proposal: Proposal; warnings: string[] }): Proposal {
  warnings?.push(...x.warnings);
  return x.proposal;
}

/**
 * Carry a previous review over to a fresh extraction of edited prose, like a pull
 * request keeps the approvals of untouched files. An intent with the same change,
 * feature slugs and description (ignoring case and spacing) keeps its status and approvals;
 * an amended one is reapplied when the LLM repeats its original reading of the same
 * quote. A change to an intent's views counts like a change to its text. Everything else needs review; an intent that was approved or amended before
 * (same slug, or same quote) comes back with the wording the reviewer approved as
 * `previous`. Decisions with the same question keep their answer, and threads carry over. A corrected problem
 * stays unless the extraction now reads another one.
 */
export function carryProposalReview(previous: Proposal, next: Proposal): Proposal {
  return call("carryProposalReview", previous, next);
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

/** Approvals that count under the proposal's policy. */
export function countedApprovals(p: Proposal, it: ProposalIntent): string[] {
  return call("countedApprovals", p, it);
}

/** Intents that go forward to derivation and implementation. */
export function forwardIntents(p: Proposal): ProposalIntent[] {
  return call("forwardIntents", p);
}

/** Feature changes that still apply (at least one intent not rejected). */
export function liveChanges(p: Proposal): FeatureChange[] {
  return call("liveChanges", p);
}

/** What blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads. */
export function pendingProposal(p: Proposal): string[] {
  return call("pendingProposal", p);
}

export function supersedesOf(p: Proposal): string[] {
  return call("supersedesOf", p);
}

/** True when the reviewed part has not changed since approval. */
export function isProposalApproved(p: Proposal): boolean {
  return call("isProposalApproved", p);
}

/** Intents beyond proof for human judgment, which wait for a sign-off after the proof run. */
export function judgmentIntents(p: Proposal): string[] {
  return call("judgmentIntents", p);
}

/** Sign-offs still due, unexpected changes not accepted and intents a reviewer requested changes on (after a run). */
export function dueOf(p: Proposal): ReturnType<typeof reviewDue> {
  return call("dueOf", p);
}

/** The status that follows from the proposal's content (applied and closed are kept). */
export function withStatus(p: Proposal): Proposal {
  return call("withStatus", p);
}

/** The five stages every proposal goes through, in order (P-017). */
export const PROPOSAL_STAGES = ["proposed", "in-review", "implementing", "testing", "done"] as const;
/** "draft" comes before the five: a draft is iterated, not reviewed, and is in none of them yet. */
export type ProposalStageName = (typeof PROPOSAL_STAGES)[number] | "draft";

/** Where a proposal is: its stage, how a Done proposal ended, and whether it was closed at that stage. */
export interface ProposalStage {
  stage: ProposalStageName;
  /** Done only: every proof passed ("proved"), and the features were synced too ("applied"). */
  outcome?: "proved" | "applied";
  closed: boolean;
}

/** True once anyone reviewed the proposal: an intent reviewed (or sent back after a review), a decision answered, a thread started. */
export function isReviewStarted(p: Proposal): boolean {
  return call("isReviewStarted", p);
}

/**
 * The stage of a proposal, from its status, its review and its proof runs; the status itself does not change.
 * Proposed: none of it reviewed. In review: reviewed, not approved (changes requested included). Implementing:
 * approved, no proof run since. Testing: proofs run, not every one passed. Done: every proof, new and regression,
 * passed. A closed proposal keeps the stage its content reached.
 */
export function proposalStage(p: Proposal): ProposalStage {
  return call("proposalStage", p);
}

export const STAGE_LABELS: Record<ProposalStageName, string> = { draft: "Draft, iterating", proposed: "Proposed", "in-review": "In review", implementing: "Implementing", testing: "Testing", done: "Done" };

/** The stage as one line of text, the current stage marked: "✓ Proposed › ● In review › ○ Implementing › ○ Testing › ○ Done". */
export function stageLine(s: ProposalStage): string {
  return call("stageLine", s);
}

export class ProposalReview {
  private p: Proposal;

  constructor(
    proposal: Proposal,
    private readonly reviewer: string,
  ) {
    this.p = call("review", proposal, reviewer, {});
  }

  private act(action: Record<string, unknown>): this {
    this.p = call("review", this.p, this.reviewer, action);
    return this;
  }

  /** Approving an intent accepts the replacement of the proofs it lists. */
  approve(...ids: string[]): this {
    return this.act({ type: "approve", intents: ids });
  }

  /** Approve every intent that is not rejected. */
  approveAll(): this {
    return this.act({ type: "approve-all" });
  }

  /**
   * Rewrite an intent, or take features off its list (`drop`: ids or slugs). It needs approval again; the after of every
   * feature it affects becomes stale. `replaces` lists the proofs it replaces, in any of its features.
   */
  amend(id: string, description: string, patch: { replaces?: ProofReplacement[]; provability?: Provability; beyondProofReason?: BeyondProofReason; kinds?: string[]; drop?: string[] } = {}, note?: string): this {
    return this.act({ ...patch, type: "amend", intent: id, description, note });
  }

  /** The intent should not be built, in any feature. Their afters become stale. */
  reject(id: string, note: string): this {
    return this.act({ type: "reject", intent: id, note });
  }

  /** Write a feature's after by hand (or pass the LLM's recombination). Its intents need review again. */
  rewriteAfter(feature: string, after: string, name?: string): this {
    return this.act({ type: "rewrite", feature, after, name });
  }

  answer(decisionId: string, option: number): this {
    return this.act({ type: "answer", decision: decisionId, option });
  }

  /** Start a thread on an intent, a proof, a feature or the prose: a question, which changes nothing, or a change request. */
  comment(on: string, text: string, kind?: ThreadType): this {
    return this.act({ type: "comment", on, text, ...(kind ? { kind } : {}) });
  }

  /** The one action an agent may take under its own name. */
  reply(threadId: string, text: string): this {
    return this.act({ type: "reply", thread: threadId, text });
  }

  /** Threads are resolved by whoever started them or by the submitter. */
  resolve(threadId: string): this {
    return this.act({ type: "resolve", thread: threadId });
  }

  /**
   * After the proof run, sign off an intent beyond proof for human judgment, having looked at its before and after
   * snapshots. The after screenshots listed in `references` become the reference screenshots of their scenario steps.
   */
  signOff(intentId: string, references: string[] = []): this {
    return this.act({ type: "signoff", intent: intentId, references });
  }

  /**
   * Sign off an after screenshot (`docs/<P>/<feature>/<intent>/after/<proof-slug>-<step>.png`): it becomes the reference
   * screenshot of that step, kept in the intent's reference/ folder, for the regressions that follow.
   */
  reference(ref: string): this {
    return this.act({ type: "reference", reference: ref });
  }

  /** After the proof run, request changes on an intent beyond proof for human judgment. */
  requestChanges(intentId: string, note: string): this {
    return this.act({ type: "request-changes", intent: intentId, note });
  }

  /** Accept an unexpected change (U1, U2...): its new output is intended. */
  accept(changeId: string): this {
    return this.act({ type: "accept", change: changeId });
  }

  done(): Proposal {
    return call("reviewed", this.p);
  }
}

export const reviewProposal = (p: Proposal, reviewer: string) => new ProposalReview(p, reviewer);

/**
 * Correct the problem the proposal solves, at any stage after the draft. It is outside what approval binds: the hash,
 * the status and every approval stay as they are.
 */
export function correctProblem(p: Proposal, by: string, text: string): Proposal {
  return call("correctProblem", p, by, text);
}

/**
 * Approve a fully reviewed proposal. The hash binds the baseline: if the features
 * changed since extraction, the approval is refused and the prose must be
 * extracted again.
 */
export function approveProposal(p: Proposal, features: Feature[]): Proposal {
  return call("approveProposal", p, features);
}

// ---------------------------------------------------------------------------
// Derivation: the LLM's proofs, checked
// ---------------------------------------------------------------------------

export interface DeriveV1Out {
  proofs: {
    intent: string;
    /** The feature the proof is kept in, one its intent affects; absent or "" when the intent affects only one. */
    feature?: string;
    slug: string;
    name: string;
    description: string;
    model: string;
    subject: string;
    kind: "clause" | "scenario" | "machine" | "driven" | "property";
    requires: string; // LSL JSON string, "" for none (clause, machine step)
    ensures: string; // LSL JSON string (clause; machine: the invariant, the step's then-part or the reach condition; property: the invariant)
    assumptions: string[];
    inputJson: string; // scenario
    expect: string; // scenario
    lean?: string; // the proof in Lean 4, when the space is too large to enumerate
    because?: string[]; // one quote per condition; absent or empty in answers written before quotes existed
    replaces: string[];
    /** machine: "invariant", "step" or "reach"; "" otherwise. Absent in answers written before state machines. */
    clauseKind?: string;
    /** driven and property: {"kind": "screen" | "route" | "command" | "api", "locator": "..."}. */
    surfaceJson?: string;
    /** driven: [{"input": {...}, "expect": {...}}]. */
    stepsJson?: string;
    /** property: the actions to sequence, [{...}]. */
    actionsJson?: string;
    /** driven: the share of pixels a screenshot may change, 0..1. */
    tolerance?: number;
  }[];
  decisions: { slug: string; name: string; question: string; options: DecisionOption[]; recommended: number; intents: string[]; breaks: string }[];
}

export interface ProofSetup {
  models: Record<string, Model | MachineModel>;
  /** Subject names declared in `docs/subjects/`. */
  subjects: string[];
}

/** The check of one derived proof (clause or scenario), parsed and validated against its model; problems are pushed. */

/**
 * Check the derive step's answer and attach the pending proofs. When derivation
 * returns decisions (a removal the model cannot express, an existing proof the
 * approved behavior breaks but no intent replaces), the proposal goes back to
 * review: a broken proof is added to its intent's `replaces` and that intent
 * needs approval again. Derivation never retires a proof by itself.
 */
export function proofsFromDerivation(p: Proposal, features: Feature[], setup: ProofSetup, out: DeriveV1Out, opts: VerifyOptions = {}): Proposal {
  return call("proofsFromDerivation", p, features, setup, out, opts);
}

// ---------------------------------------------------------------------------
// Proving: the proposal's proofs plus every feature's (regression)
// ---------------------------------------------------------------------------

export interface RunOptions {
  /** The code under proof, by subject name. */
  subjects: Record<string, Subject>;
  models: Record<string, Model | MachineModel>;
  verify?: Omit<VerifyOptions, "subject" | "traces">;
  /** Runs driven scenarios and properties through the application's surfaces (`driveRunner` of "lastro/workspace", Node only). */
  drive?: DriveRunner;
}

/** What a driven scenario or a property check came to. */
export interface DrivenOutcome {
  verdict: ClauseVerdict;
  passed: boolean;
  note?: string;
  counterexample?: { input: Env; output: Env | null; error?: string };
}

export interface DriveRunner {
  run(proof: ProofEntry & { check: Extract<ProofCheck, { kind: "driven" | "property" }> }): Promise<DrivenOutcome>;
}

/** The machine clause a machine proof checks, named by the proof's slug. */
export function machineClauseOf(pr: ProofEntry): MachineClause {
  return call("machineClauseOf", pr);
}

/** A run: its proofs, the ones driven through a surface, the pairs of model and subject, and what is known without running code. */
interface Work {
  proofs: { proof: ProofEntry; role: ProofOutcome["role"] }[];
  driven: number[];
  pairs: { model: string; subject: string; proofs: number[] }[];
  known: [number, DrivenOutcome][];
}

type DrivenProof = Parameters<DriveRunner["run"]>[0];

async function driven(proof: DrivenProof, drive?: DriveRunner): Promise<DrivenOutcome> {
  if (!drive) return { verdict: "not-run", passed: false, note: "no driver runner: driven scenarios and properties run from the CLI or with driveRunner of lastro/workspace" };
  try {
    return await drive.run(proof);
  } catch (e) {
    const { message } = e as Error;
    return isSetupError(e) ? { verdict: "not-run", passed: false, note: `setup: ${message}` } : { verdict: "violated", passed: false, note: message };
  }
}

/** Runs what a run needs, in this process: the outcomes in the order of the proofs, and the diagrams of the machines `draw` asks for. */
export async function runWork(work: Work, o: RunOptions, draw = false): Promise<{ outcomes: ProofOutcome[]; charts: Record<string, string> }> {
  const outcomes = new Array<ProofOutcome>(work.proofs.length);
  const charts: Record<string, string> = {};
  const keep = (i: number, r: DrivenOutcome) => (outcomes[i] = call("outcome", work.proofs[i], r));
  for (const [i, r] of work.known) keep(i, r);
  for (const i of work.driven) keep(i, await driven(work.proofs[i]!.proof as DrivenProof, o.drive));
  for (const pair of work.pairs) {
    const model = o.models[pair.model]!;
    const code = o.subjects[pair.subject]!;
    const proofs = pair.proofs.map((i) => work.proofs[i]!);
    const drawn = draw ? proofs.filter((x) => x.role === "proposal" && x.proof.check.kind === "machine").map((x) => x.proof.slug) : [];
    const request = { model, proofs: proofs.map((x) => x.proof), drawn, options: engineOptions(o.verify ?? {}) };
    const r = await runEngine<{ outcomes: (DrivenOutcome & { proof: string })[]; chart?: string }>({ pair: request }, isMachine(model) ? async (x) => (await code(x)) || null : code);
    for (const x of r.outcomes) keep(pair.proofs[proofs.findIndex((p) => p.proof.slug === x.proof)]!, x);
    if (r.chart) charts[pair.model] ??= r.chart;
  }
  return { outcomes, charts };
}

/** Run proofs. The code runs once per distinct input of a pair of model and subject. The outcomes keep the proofs' order. */
export async function runProofs(proofs: { proof: ProofEntry; role: ProofOutcome["role"] }[], o: RunOptions): Promise<{ outcomes: ProofOutcome[] }> {
  const { outcomes } = await runWork(call("listedRun", proofs, o.models, Object.keys(o.subjects)), o);
  return { outcomes };
}

/** The results a run reused from earlier runs, each with the date of the run it comes from. */
export const reusedOf = (outcomes: ProofOutcome[]): { proof: string; at: string }[] => call("reusedOf", outcomes);

/**
 * Run the proposal's proofs and every feature's proofs except the superseded
 * ones (a failing one is a regression). Superseded proofs run too, only to note
 * the ones that still pass. Returns the proposal with each proof's verdict and
 * the run.
 */
export async function proveProposal(p: Proposal, features: Feature[], o: RunOptions): Promise<{ proposal: Proposal; run: ProposalRun }> {
  const { outcomes, charts } = await runWork(call("proposalRun", p, features, o.models, Object.keys(o.subjects)), o, true);
  const proposal = call<Proposal>("afterProposalRun", p, features, outcomes, charts);
  return { proposal, run: proposal.lastRun! };
}

/** Run every feature's proofs alone (`lastro regress`). */
export async function regress(features: Feature[], o: RunOptions): Promise<ProposalRun> {
  const { outcomes } = await runWork(call("regressRun", features, o.models, Object.keys(o.subjects)), o);
  return call("afterRegressRun", features, outcomes);
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

export interface Applied {
  proposal: Proposal;
  /** The whole catalog after the change. */
  features: Feature[];
  /** Features whose files must be written, and ids whose files must be deleted. */
  written: string[];
  removed: string[];
  baseline: string;
  /** The proofs, new and regression, that had not passed (only under warn or none). */
  unpassed: string[];
  /** Models and subjects to write to docs/models and docs/subjects (a bootstrap's reviewed setup). */
  setup?: ProposalSetup;
}

/** The last run's failures that block apply: every failing proposal proof or regression, except a waived not-run regression. */
export function blockingOf(p: Proposal): ProofOutcome[] {
  return call("blockingOf", p);
}

/** The regressions of the last run that could not run here: the ones a reviewer can waive, each with its waiver if given. */
export function waivableOf(p: Proposal): { outcome: ProofOutcome; waiver?: Waiver }[] {
  return call("waivableOf", p);
}

/**
 * Waive a regression that could not run on this machine: a reviewer records why it may be applied anyway. Only a
 * regression whose verdict in the last run is not-run can be waived; the submitter only when the policy lets the
 * submitter approve; never an agent. A waived proof stays not-run: it is never proved or evidenced.
 */
export function waiveNotRun(p: Proposal, proof: string, by: string, reason: string, at: string = new Date().toISOString()): Proposal {
  return call("waiveNotRun", p, proof, by, reason, at);
}

export function applyProposal(p: Proposal, features: Feature[], enforcement: EnforcementLevel = "required"): Applied {
  return call("applyProposal", p, features, enforcement);
}

// ---------------------------------------------------------------------------
// Feedback and coverage
// ---------------------------------------------------------------------------

export function formalOf(pr: Pick<ProofEntry, "check">): string {
  return call("formalOf", pr);
}

/** The last run's failures as a brief for whoever writes the code. */
export function proposalFeedback(p: Proposal, features: Feature[]): string {
  return call("proposalFeedback", p, features);
}

/** How each forward intent is covered: proved formally, evidenced, or beyond proof, with the reason when not formal. */
export function formalCoverage(p: Proposal, run: ProposalRun): { formal: string[]; evidenced: { intent: string; reason: string }[]; beyond: { intent: string; reason: string }[] } {
  return call("formalCoverage", p, run);
}

