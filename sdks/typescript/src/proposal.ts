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
import type { EnforcementLevel } from "./config.js";
import type { SmtSolver } from "./smt.js";
import { canonicalJson, hashOf } from "./artifact.js";
import { checkViews, ioModels, type IntentView, type ViewOut } from "./views.js";
import { INTENT_KINDS, isIntentKind, type IntentKind } from "./kinds.js";
import { show, validateExpr, type Expr } from "./spec/expr.js";
import { conditionCount, renderProof } from "./spec/notation.js";
import { sha256Hex } from "./sha256.js";
import type { RustMachineReport, RustProver, StepRow } from "./rust.js";
import { tabulate } from "./rust.js";
import { checkConsistency, verify, type VerifyOptions } from "./verify/engine.js";
import type { Grounds, ProposalOrigin, ProposalSetup } from "./bootstrap.js";
import { reviewDue, type Comparison, type SignOff, type SnapshotRecord, type UnexpectedChange } from "./snapshots.js";
import { affectedBy, featureMap, mergeLinks, surfaceProblems, SURFACE_KINDS, type Surface, type SurfaceKind } from "./features.js";
import { exploreMachine, isMachine, machineClauseProblems, mermaidStatechart, statechart, type MachineClause, type MachineModel, type MachineStep } from "./machine.js";
import { withLanguage, type TranslatedRead } from "./language.js";
import type { AppliedFrom, PullRequestLink, Revision } from "./lifecycle.js";
import {
  BEYOND_PROOF_REASONS,
  isSetupError,
  type BeyondProofReason,
  type ClauseVerdict,
  type DecisionOption,
  type Env,
  type Evidence,
  type IntentArtifact,
  type Model,
  type ProofPlan,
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
  id: string; // "P-007.PF-05"
  slug: string;
  name: string;
  description: string;
  /** The intent it checks; absent on a proof derived straight from its feature (`F-012.PF-01`). */
  intent?: string; // "P-007.I-03"
  feature: string; // "F-012"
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
  id: string; // "F-012"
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
  id: string; // "P-007.I-03"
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
  return [it, ...(it.also ?? [])];
}

/** How the intent affects one feature; undefined when it does not. */
export const affectOf = (it: ProposalIntent, feature: string): IntentAffect | undefined => affectsOf(it).find((a) => a.feature === feature);

const pickAffect = (a: IntentAffect): IntentAffect => ({ change: a.change, feature: a.feature, replaces: a.replaces, ...(a.sentence ? { sentence: a.sentence } : {}) });

/** Take features off an intent's list, remembering them in `dropped`. At least one stays. */
function dropAffects(it: ProposalIntent, features: string[]): void {
  const all = affectsOf(it).map(pickAffect);
  for (const f of features) if (!all.some((a) => a.feature === f)) throw new Error(`${it.id} does not affect ${f}`);
  const [head, ...also] = all.filter((a) => !features.includes(a.feature));
  if (!head) throw new Error(`${it.id}: an intent affects at least one feature; reject it instead`);
  delete it.sentence;
  delete it.also;
  Object.assign(it, head, also.length ? { also } : {});
  it.dropped = [...(it.dropped ?? []), ...all.filter((a) => features.includes(a.feature))];
}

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
}

export interface Thread {
  id: string; // "T1"
  /** An intent id, a proof id, or "prose". */
  on: string;
  by: string;
  comments: ThreadComment[];
  resolved: boolean;
  resolvedBy?: string;
}

/** Names an agent would use. Intents are reviewed by people; the agent is their author, never a reviewer. */
export const AGENT_NAMES = /^(claude|codex|agent|assistant|ai|bot)$/i;
export const isAgentName = (name: string) => AGENT_NAMES.test(name.trim());

/** A reviewer's waiver of a regression that could not run on this machine. */
export interface Waiver {
  proof: string;
  by: string;
  reason: string;
  at: string;
}

/** draft: iterated without review until `lastro propose` extracts it (P-iterate-on-drafts-and-amend-until-merged). */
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
  counterexample?: { input: Env; output: Env | null };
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
  enginesAgree?: boolean;
}

export interface Proposal {
  lastro: "proposal/v1";
  id: string; // "P-007"
  slug: string;
  name: string;
  description: string;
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

/** How the Markdown and the receipt record an apply with proofs that had not passed. */
export function appliedWithLines(a: AppliedWith): string[] {
  return [`Applied under enforcement \`${a.enforcement}\` with proofs that had not passed:`, "", ...a.unpassed.map((id) => `- \`${id}\``)];
}

export class ProposalError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid proposal:\n - ${problems.join("\n - ")}`);
  }
}

// ---------------------------------------------------------------------------
// Ids, slugs, baseline
// ---------------------------------------------------------------------------

export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** A feature's id: its type prefix and its slug (`F-extract-intents`). Ids carry no number. */
export const featureIdOf = (slug: string) => `F-${slug}`;
/** A proposal's id: `P-<proposal-slug>`. */
export const proposalIdOf = (slug: string) => `P-${slug}`;
/** A proof's id: its slug and the feature it guards, `P-<proof-slug>.F-<feature-slug>`. */
export const proofIdOf = (slug: string, feature: string) => `P-${slug}.${feature}`;
/** The slug inside a prefixed id (`F-extract-intents` -> `extract-intents`). */
export const slugOfId = (id: string) => id.replace(/^[A-Z]-/, "");

/** A proof's file name in its feature's proofs/: `<proof-id>.json`. */
export const fileNameOf = (e: { id: string }) => `${e.id}.json`;

/** A feature's passed proofs: its regression tests. Pending and failed ones (derived from its description) are not. */
export const passedProofs = (u: Pick<Feature, "proofs">): ProofEntry[] => u.proofs.filter((x) => x.status === "passed");

/** sha256 over the canonical features without their proofs: what the prose was read against. */
export function baselineOf(features: Feature[]): string {
  const core = [...features].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, slug, name, description }) => ({ id, slug, name, description }));
  return "sha256:" + sha256Hex(canonicalJson(core));
}

export function readPolicy(config: { review?: Partial<ProposalPolicy>; requiredApprovals?: number } | undefined): ProposalPolicy {
  return {
    approvals: Math.max(1, config?.review?.approvals ?? config?.requiredApprovals ?? DEFAULT_POLICY.approvals),
    submitterCanApprove: config?.review?.submitterCanApprove ?? DEFAULT_POLICY.submitterCanApprove,
  };
}

/** Whitespace- and case-insensitive search, so a quote with reflowed lines still anchors. */
export function anchor(prose: string, quote: string): SourceSpan | undefined {
  const exact = prose.indexOf(quote);
  if (quote && exact >= 0) return { quote, start: exact, end: exact + quote.length };
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "i");
  const m = re.exec(prose);
  return m ? { quote: m[0], start: m.index, end: m.index + m[0].length } : undefined;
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
  /** The proposal's id; without one, `P-<slug>` from the answer's slug. */
  id?: string;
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

/**
 * The surfaces and dependencies of one extracted change. An add takes the ones proposed; a modify keeps the feature's
 * own and only adds or removes those the change names; a remove has none. Problems are collected, never thrown.
 */
function linksOf(entry: ProposeOut["features"][number], existing: Feature | undefined, idOf: (slug: string) => string | undefined, problems: string[], at: string): { surfaces?: Surface[]; dependsOn?: string[] } {
  const l = entry.links;
  if (!l || entry.change === "remove") return entry.change === "remove" || !existing ? {} : pickLinks(existing);
  if (entry.change === "add" && (l.removeSurfaces.length || l.removeDependsOn.length)) {
    problems.push(`${at}: an add has no surfaces or dependencies to remove`);
    return {};
  }
  const ids = (slugs: string[]) =>
    slugs.map((s) => {
      const id = idOf(s);
      if (!id) problems.push(`${at}: depends on unknown feature "${s}"`);
      return id ?? s;
    });
  try {
    const merged = mergeLinks(entry.change === "add" ? {} : pickLinks(existing ?? ({} as Feature)), {
      addSurfaces: l.addSurfaces,
      removeSurfaces: l.removeSurfaces,
      addDependsOn: ids(l.addDependsOn),
      removeDependsOn: ids(l.removeDependsOn),
    });
    const bad = surfaceProblems({ id: at, ...merged });
    problems.push(...bad);
    return { ...(merged.surfaces!.length ? { surfaces: merged.surfaces } : {}), ...(merged.dependsOn!.length ? { dependsOn: merged.dependsOn } : {}) };
  } catch (e) {
    problems.push(`${at}: ${(e as Error).message}`);
    return {};
  }
}

function pickLinks(u: Pick<Feature, "surfaces" | "dependsOn">): { surfaces?: Surface[]; dependsOn?: string[] } {
  return { ...(u.surfaces?.length ? { surfaces: u.surfaces } : {}), ...(u.dependsOn?.length ? { dependsOn: u.dependsOn } : {}) };
}

/** Build a proposal from the extract step's answer. Throws ProposalError with every problem found. */
export function proposalFromExtraction(input: ProposeInput, out: ProposeOut): Proposal {
  const { prose, features } = input;
  const id = input.id ?? proposalIdOf(out.slug);
  const problems: string[] = [];
  const bySlug = new Map(features.map((u) => [u.slug, u]));
  const reserved = new Map<string, string>();
  const ucId = (slug: string, change: ChangeKind): string | undefined => {
    const existing = bySlug.get(slug);
    if (existing) return existing.id;
    if (change !== "add") return undefined;
    if (!reserved.has(slug)) reserved.set(slug, featureIdOf(slug));
    return reserved.get(slug);
  };

  if (!SLUG.test(out.slug ?? "")) problems.push(`proposal slug "${out.slug}" is not kebab-case`);
  const affectFrom = (iid: string, a: AffectOut): IntentAffect => {
    if (!CHANGE_KINDS.includes(a.change)) problems.push(`${iid}: unknown change "${a.change}"`);
    const existing = bySlug.get(a.feature);
    if (a.change === "add" && existing) problems.push(`${iid}: add names existing feature ${existing.id} (${a.feature}); an add names a new slug`);
    if (a.change !== "add" && !existing) problems.push(`${iid}: ${a.change} names unknown feature "${a.feature}"`);
    if (a.change === "add" && !SLUG.test(a.feature)) problems.push(`${iid}: new feature slug "${a.feature}" is not kebab-case`);
    const feature = ucId(a.feature, a.change) ?? a.feature;
    let replaces = a.replaces ?? [];
    if (a.change === "remove" && existing) replaces = existing.proofs.map((p) => ({ proof: p.id, reason: "the feature is removed" }));
    else if (a.change === "add" && replaces.length) problems.push(`${iid}: an add cannot replace proofs`);
    else
      for (const r of replaces) {
        const owner = features.find((u) => u.proofs.some((p) => p.id === r.proof));
        if (!owner) problems.push(`${iid}: replaces unknown proof ${r.proof}`);
        else if (owner.id !== feature) problems.push(`${iid}: replaces ${r.proof}, which belongs to ${owner.id}, not ${feature}`);
      }
    return {
      change: a.change,
      feature,
      replaces,
      ...(a.sentenceBefore !== undefined || a.sentenceAfter !== undefined ? { sentence: { before: a.sentenceBefore ?? "", after: a.sentenceAfter ?? "" } } : {}),
    };
  };
  const seen = new Set<string>();
  const intents: ProposalIntent[] = (out.intents ?? []).map((d, n) => {
    const iid = `${id}.I-${pad(n + 1, 2)}`;
    if (!SLUG.test(d.slug)) problems.push(`${iid}: slug "${d.slug}" is not kebab-case`);
    if (seen.has(d.slug)) problems.push(`${iid}: duplicate intent slug "${d.slug}"`);
    seen.add(d.slug);
    const source = anchor(prose, d.quote);
    if (!source) problems.push(`${iid}: quote not found in prose: "${d.quote}"`);
    const reason = d.beyondProofReason && d.beyondProofReason !== "none" ? (d.beyondProofReason as BeyondProofReason) : undefined;
    if (d.provability === "beyond-proof" && !reason) problems.push(`${iid}: beyond-proof intent needs a beyondProofReason`);
    if (reason && !BEYOND_PROOF_REASONS.includes(reason)) problems.push(`${iid}: unknown beyondProofReason "${reason}"`);
    const listed = d.affects ?? [d as AffectOut];
    if (!listed.length) problems.push(`${iid}: an intent affects at least one feature`);
    const affects = (listed.length ? listed : [{ change: "modify" as const, feature: "" }]).map((a, k, all): IntentAffect => {
      if (all.findIndex((x) => x.feature === a.feature) !== k) problems.push(`${iid}: lists ${a.feature} twice`);
      return affectFrom(iid, a);
    });
    const checked = checkViews(iid, d.views, ioModels(input.models));
    input.warnings?.push(...checked.warnings);
    if (d.kinds !== undefined) {
      if (!Array.isArray(d.kinds) || !d.kinds.length) problems.push(`${iid}: an intent has at least one kind`);
      else for (const k of d.kinds) if (!isIntentKind(k)) problems.push(`${iid}: unknown kind "${k}" (kinds: ${INTENT_KINDS.join(", ")})`);
    }
    const kinds = Array.isArray(d.kinds) ? INTENT_KINDS.filter((k) => d.kinds!.includes(k)) : undefined;
    return {
      id: iid,
      slug: d.slug,
      name: d.name,
      description: d.description,
      change: affects[0]!.change,
      feature: affects[0]!.feature,
      provability: d.provability,
      ...(reason ? { beyondProofReason: reason } : {}),
      source: source ?? { quote: d.quote, start: 0, end: 0 },
      replaces: affects[0]!.replaces,
      status: "proposed" as const,
      approvals: [],
      ...(checked.views.length ? { views: checked.views } : {}),
      ...(affects[0]!.sentence ? { sentence: affects[0]!.sentence } : {}),
      ...(kinds?.length ? { kinds } : {}),
      ...(affects.length > 1 ? { also: affects.slice(1) } : {}),
    };
  });

  // Exactly one FeatureChange per touched feature; kinds must fit together.
  const decisions: ProposalDecision[] = [];
  const changes: FeatureChange[] = [];
  const touched = [...new Set(intents.flatMap((i) => affectsOf(i).map((a) => a.feature)))];
  for (const uc of touched) {
    const its = intents.flatMap((i) => affectsOf(i).filter((a) => a.feature === uc).map((a) => ({ id: i.id, change: a.change, sentence: a.sentence })));
    const slug = [...reserved].find(([, v]) => v === uc)?.[0] ?? features.find((u) => u.id === uc)?.slug ?? uc;
    const entries = (out.features ?? []).filter((c) => c.slug === slug);
    if (entries.length !== 1) {
      problems.push(`${uc} (${slug}): expected exactly one feature change, got ${entries.length}`);
      continue;
    }
    const entry = entries[0]!;
    const kinds = [...new Set(its.map((i) => i.change))];
    if (kinds.length > 1) {
      decisions.push({
        id: "",
        slug: `change-kind-${slug}`,
        name: `How ${slug} changes`,
        origin: "extraction",
        question: `The intents on ${uc} (${slug}) disagree on whether it is added, modified or removed. Which one is meant?`,
        options: kinds.map((k) => ({ label: k, consequence: `${uc} is ${k === "add" ? "added" : k === "modify" ? "modified" : "removed"}; reject the intents that say otherwise.` })),
        recommended: 0,
        intents: its.map((i) => i.id),
      });
    } else if (entry.change !== kinds[0]) problems.push(`${uc} (${slug}): the feature change says ${entry.change} but its intents say ${kinds[0]}`);
    const existing = features.find((u) => u.id === uc);
    if (entry.change !== "remove" && !entry.after?.trim()) problems.push(`${uc} (${slug}): ${entry.change} needs the complete after description`);
    for (const i of its.filter((x) => x.sentence)) {
      const { before, after } = i.sentence!;
      if (before && !(existing?.description ?? "").includes(before)) problems.push(`${i.id}: sentenceBefore is not in ${uc}'s description: "${before}"`);
      if (after && !(entry.after ?? "").includes(after)) problems.push(`${i.id}: sentenceAfter is not in ${uc}'s after: "${after}"`);
      if (!before && !after) problems.push(`${i.id}: sentenceBefore and sentenceAfter are both empty`);
      const twin = its.find((x) => x.id < i.id && x.sentence && ((before && x.sentence.before === before) || (after && x.sentence.after === after)));
      if (twin) problems.push(`${twin.id} and ${i.id} change the same sentence of ${uc}: they are one decision, so write one intent`);
    }
    const links = linksOf(entry, existing, (s) => [...reserved].find(([k]) => k === s)?.[1] ?? bySlug.get(s)?.id, problems, `${uc} (${slug})`);
    const renaming = entry.change === "modify" && existing;
    const name = renaming && entry.name?.trim() === existing.name ? existing.name : entry.name || existing?.name || slug;
    changes.push({
      feature: uc,
      slug,
      change: entry.change,
      name,
      ...(renaming && name !== existing.name ? { renamedFrom: existing.name } : {}),
      ...(existing && entry.change !== "add" ? { before: existing.description } : {}),
      ...(entry.change !== "remove" ? { after: entry.after } : {}),
      intents: its.map((i) => i.id),
      ...links,
    });
  }
  for (const c of out.features ?? []) if (!changes.some((x) => x.slug === c.slug) && !problems.some((p) => p.includes(`(${c.slug})`))) problems.push(`feature change "${c.slug}" has no intent`);

  const intentBySlug = new Map(intents.map((i) => [i.slug, i.id]));
  for (const d of out.decisions ?? []) {
    const dslug = d.slug || `decision-${decisions.length + 1}`;
    if (d.options.length < 2) problems.push(`decision "${dslug}" needs at least two options`);
    if (d.recommended < 0 || d.recommended >= d.options.length) problems.push(`decision "${dslug}": recommended out of range`);
    const refs = d.intents.map((s) => intentBySlug.get(s) ?? (intents.some((i) => i.id === s) ? s : undefined));
    d.intents.forEach((s, k) => refs[k] === undefined && problems.push(`decision "${dslug}": unknown intent "${s}"`));
    decisions.unshift({ id: "", slug: dslug, name: d.name || d.question, origin: "extraction", question: d.question, options: d.options, recommended: d.recommended, intents: refs.filter((x): x is string => !!x) });
  }
  if (!intents.length) problems.push("the extraction found no intent");
  if (problems.length) throw new ProposalError(problems);
  decisions.forEach((d, k) => (d.id = `D${k + 1}`));

  const p: Proposal = {
    lastro: "proposal/v1",
    id,
    slug: out.slug,
    name: out.name,
    description: out.description,
    status: "open",
    submittedBy: input.submittedBy,
    prose,
    baseline: baselineOf(features),
    intents,
    features: changes,
    decisions,
    threads: [],
    notPromised: out.notPromised ?? [],
    policy: { ...input.policy },
    proofs: [],
    supersedes: [],
  };
  return p;
}

/** The slug of the feature an intent changes (ids of added features are reserved again on every extraction; slugs are stable). */
export function featureSlugOf(p: Proposal, feature: string): string {
  return p.features.find((c) => c.feature === feature)?.slug ?? slugOfId(feature);
}

/**
 * Take features off an intent's list, in the proposal too: the feature's text is stale while other intents change it,
 * and the proposal no longer changes a feature no intent is left on.
 */
function takeOff(p: Proposal, it: ProposalIntent, features: string[]): void {
  dropAffects(it, features);
  for (const c of p.features.filter((x) => features.includes(x.feature))) {
    c.intents = c.intents.filter((i) => i !== it.id);
    if (c.intents.some((i) => p.intents.find((x) => x.id === i)?.status !== "rejected")) c.stale = true;
    else delete c.stale;
  }
  p.features = p.features.filter((c) => c.intents.length);
}

/**
 * Carry a previous review over to a fresh extraction of edited prose, like a pull
 * request keeps the approvals of untouched files. An intent with the same change,
 * feature slugs and description (ignoring case and spacing) keeps its status and approvals;
 * an amended one is reapplied when the LLM repeats its original reading of the same
 * quote. A change to an intent's views counts like a change to its text. Everything else needs review; an intent that was approved or amended before
 * (same slug, or same quote) comes back with the wording the reviewer approved as
 * `previous`. Decisions with the same question keep their answer, and threads carry over.
 */
export function carryProposalReview(previous: Proposal, next: Proposal): Proposal {
  const out = structuredClone(next);
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const slugsOf = (p: Proposal, i: ProposalIntent) => affectsOf(i).map((a) => featureSlugOf(p, a.feature));
  // The features in any order: a decision does not change when the answer lists them differently.
  const key = (p: Proposal, i: ProposalIntent, d: string, dropped: IntentAffect[] = []) => `${[...affectsOf(i), ...dropped].map((a) => `${a.change}|${featureSlugOf(p, a.feature)}`).sort().join(",")}|${norm(d)}|${canonicalJson(i.views ?? [])}|${canonicalJson(i.kinds ?? [])}`;
  const reviewed = previous.intents.filter((i) => i.status !== "proposed" || i.approvals.length);
  for (const it of out.intents) {
    const same = reviewed.find((p) => key(previous, p, p.description) === key(out, it, it.description));
    const amended = reviewed.find((p) => p.status === "amended" && p.originalDescription && key(previous, p, p.originalDescription, p.dropped) === key(out, it, it.description) && norm(p.source.quote) === norm(it.source.quote));
    const from = same ?? amended;
    if (!from) {
      const before = previous.intents.find((p) => p.slug === it.slug) ?? previous.intents.find((p) => norm(p.source.quote) === norm(it.source.quote));
      if (before && (before.status === "approved" || before.status === "amended"))
        it.previous = { description: before.description, feature: featureSlugOf(previous, before.feature), ...(before.also ? { features: slugsOf(previous, before) } : {}), approvals: [...before.approvals], ...(before.views?.length ? { views: structuredClone(before.views) } : {}) };
      else if (before?.previous && before.status === "proposed") it.previous = structuredClone(before.previous);
      continue;
    }
    if (amended && !same) {
      it.originalDescription = it.description;
      it.description = amended.description;
      if (amended.dropped) {
        const gone = amended.dropped.map((a) => featureSlugOf(previous, a.feature));
        takeOff(out, it, affectsOf(it).map((a) => a.feature).filter((f) => gone.includes(featureSlugOf(out, f))));
      }
      for (const a of affectsOf(it)) a.replaces = structuredClone(affectsOf(amended).find((b) => featureSlugOf(previous, b.feature) === featureSlugOf(out, a.feature))!.replaces);
    } else {
      if (same?.originalDescription) it.originalDescription = same.originalDescription;
      if (same?.dropped) it.dropped = structuredClone(same.dropped);
    }
    it.status = from.status;
    it.approvals = [...from.approvals];
    if (from.reviewNote) it.reviewNote = from.reviewNote;
  }
  for (const d of out.decisions) {
    const prev = previous.decisions.find((p) => norm(p.question) === norm(d.question));
    if (prev?.chosen !== undefined && prev.chosen < d.options.length) {
      d.chosen = prev.chosen;
      if (prev.answeredBy) d.answeredBy = prev.answeredBy;
    }
  }
  out.threads = structuredClone(previous.threads);
  out.policy = { ...previous.policy };
  out.submittedBy = previous.submittedBy;
  return withStatus(out);
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

/** Approvals that count under the proposal's policy. */
export function countedApprovals(p: Proposal, it: ProposalIntent): string[] {
  if (it.status !== "approved" && it.status !== "amended") return [];
  return it.approvals.filter((a) => p.policy.submitterCanApprove || a !== p.submittedBy);
}

/** Intents that go forward to derivation and implementation. */
export function forwardIntents(p: Proposal): ProposalIntent[] {
  return p.intents.filter((i) => i.status === "approved" || i.status === "amended");
}

/** Feature changes that still apply (at least one intent not rejected). */
export function liveChanges(p: Proposal): FeatureChange[] {
  const live = new Set(forwardIntents(p).map((i) => i.id));
  return p.features.filter((c) => c.intents.some((i) => live.has(i)));
}

/** What blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads. */
export function pendingProposal(p: Proposal): string[] {
  const out: string[] = [];
  const need = Math.max(1, p.policy.approvals);
  for (const it of p.intents) {
    if (it.status === "rejected") continue;
    const n = countedApprovals(p, it).length;
    if (it.status === "proposed" && !it.approvals.length) out.push(`${it.id} not reviewed`);
    else if (n < need) out.push(`${it.id} needs ${need - n} more approval(s)${!p.policy.submitterCanApprove ? " from someone other than the submitter" : ""}`);
  }
  for (const c of p.features) if (c.stale && c.intents.some((i) => p.intents.find((x) => x.id === i)?.status !== "rejected")) out.push(`${c.feature} after is stale: rewrite it or recombine it`);
  for (const d of p.decisions) if (d.chosen === undefined) out.push(`${d.id} unanswered: ${d.question}`);
  for (const t of p.threads) if (!t.resolved) out.push(`${t.id} open thread on ${t.on}`);
  return out;
}

/** The part of a proposal that approval binds. */
function reviewCore(p: Proposal) {
  const { id, slug, name, description, submittedBy, prose, baseline, intents, features, decisions, threads, notPromised, policy, supersedes } = p;
  return { lastro: p.lastro, id, slug, name, description, submittedBy, prose, baseline, intents, features, decisions, threads, notPromised, policy, supersedes, ...(p.origin ? { origin: p.origin } : {}), ...(p.setup ? { setup: p.setup } : {}) };
}

export function supersedesOf(p: Proposal): string[] {
  return [...new Set(forwardIntents(p).flatMap((i) => affectsOf(i).flatMap((a) => a.replaces.map((r) => r.proof))))].sort();
}

/** True when the reviewed part has not changed since approval. */
export function isProposalApproved(p: Proposal): boolean {
  return !!p.hash && hashOf(reviewCore(p)) === p.hash;
}

/** Intents beyond proof for human judgment, which wait for a sign-off after the proof run. */
export function judgmentIntents(p: Proposal): string[] {
  return forwardIntents(p).filter((i) => i.provability === "beyond-proof" && i.beyondProofReason === "human-judgment").map((i) => i.id);
}

/** Sign-offs still due, unexpected changes not accepted and intents a reviewer requested changes on (after a run). */
export function dueOf(p: Proposal): ReturnType<typeof reviewDue> {
  if (!p.lastRun) return { signoffs: [], unexpected: [], changesRequested: [] };
  return reviewDue(judgmentIntents(p), p.signoffs ?? [], p.unexpected ?? [], p.policy.approvals);
}

/** The status that follows from the proposal's content (applied and closed are kept). */
export function withStatus(p: Proposal): Proposal {
  if (p.status === "applied" || p.status === "closed" || p.status === "draft") return p;
  if (isProposalApproved(p)) {
    const passed = !!p.lastRun?.ok && p.proofs.every((x) => x.status === "passed");
    const due = dueOf(p);
    p.status = due.changesRequested.length ? "changes-requested" : !p.proofs.length ? "approved" : passed && !due.signoffs.length && !due.unexpected.length ? "proved" : "proving";
  } else {
    delete p.hash;
    const stale = p.features.some((c) => c.stale);
    const raised = p.decisions.some((d) => d.origin !== "extraction" && d.chosen === undefined);
    p.status = stale || raised ? "changes-requested" : "open";
  }
  return p;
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
  return (
    p.intents.some((i) => i.status !== "proposed" || i.approvals.length > 0 || !!i.previous) ||
    p.decisions.some((d) => d.chosen !== undefined) ||
    p.threads.length > 0
  );
}

/**
 * The stage of a proposal, from its status, its review and its proof runs; the status itself does not change.
 * Proposed: none of it reviewed. In review: reviewed, not approved (changes requested included). Implementing:
 * approved, no proof run since. Testing: proofs run, not every one passed. Done: every proof, new and regression,
 * passed. A closed proposal keeps the stage its content reached.
 */
export function proposalStage(p: Proposal): ProposalStage {
  const closed = p.status === "closed";
  const status = closed ? withStatus({ ...p, status: "open" }).status : p.status;
  const at = (stage: ProposalStageName, outcome?: "proved" | "applied"): ProposalStage => ({ stage, ...(outcome ? { outcome } : {}), closed });
  switch (status) {
    case "draft":
      return at("draft");
    case "applied":
      return at("done", "applied");
    case "proved":
      return at("done", "proved");
    case "proving":
      return at(p.lastRun ? "testing" : "implementing");
    case "approved":
      return at("implementing");
    case "changes-requested":
      return at("in-review");
    default:
      return at(isReviewStarted(p) ? "in-review" : "proposed");
  }
}

export const STAGE_LABELS: Record<ProposalStageName, string> = { draft: "Draft, iterating", proposed: "Proposed", "in-review": "In review", implementing: "Implementing", testing: "Testing", done: "Done" };

/** The stage as one line of text, the current stage marked: "✓ Proposed › ● In review › ○ Implementing › ○ Testing › ○ Done". */
export function stageLine(s: ProposalStage): string {
  if (s.stage === "draft") return `● ${STAGE_LABELS.draft} · not ready for review`;
  const k = PROPOSAL_STAGES.indexOf(s.stage);
  const line = PROPOSAL_STAGES.map((x, i) => `${i < k ? "✓" : i === k ? "●" : "○"} ${STAGE_LABELS[x]}${i === k && s.outcome ? ` (${s.outcome})` : ""}`).join(" › ");
  return s.closed ? `${line} · closed` : line;
}

export class ProposalReview {
  private p: Proposal;

  constructor(
    proposal: Proposal,
    private readonly reviewer: string,
  ) {
    if (proposal.status === "applied" || proposal.status === "closed") throw new Error(`${proposal.id} is ${proposal.status}`);
    if (proposal.status === "draft") throw new Error(`${proposal.id} is a draft: nothing to review until \`lastro propose\` extracts it`);
    if (!reviewer) throw new Error("review needs the reviewer's name");
    this.p = structuredClone(proposal);
  }

  private intent(id: string): ProposalIntent {
    const it = this.p.intents.find((x) => x.id === id || x.id === `${this.p.id}.${id}` || x.slug === id);
    if (!it) throw new Error(`Unknown intent ${id}`);
    return it;
  }

  private change(feature: string): FeatureChange {
    const c = this.p.features.find((x) => x.feature === feature || x.slug === feature);
    if (!c) throw new Error(`${feature} is not touched by ${this.p.id}`);
    return c;
  }

  /** Approving an intent accepts the replacement of the proofs it lists. */
  approve(...ids: string[]): this {
    if (this.reviewer === this.p.submittedBy && !this.p.policy.submitterCanApprove)
      throw new Error(`${this.reviewer} submitted ${this.p.id}; under this policy the submitter can amend but not approve`);
    for (const id of ids) {
      const it = this.intent(id);
      if (it.status === "rejected") throw new Error(`${it.id} is rejected; amend it to bring it back`);
      if (it.status === "proposed") it.status = "approved";
      if (!it.approvals.includes(this.reviewer)) it.approvals.push(this.reviewer);
      delete it.previous;
    }
    return this;
  }

  /** Approve every intent that is not rejected. */
  approveAll(): this {
    return this.approve(...this.p.intents.filter((i) => i.status !== "rejected").map((i) => i.id));
  }

  /**
   * Rewrite an intent, or take features off its list (`drop`: ids or slugs). It needs approval again; the after of every
   * feature it affects becomes stale. `replaces` lists the proofs it replaces, in any of its features.
   */
  amend(id: string, description: string, patch: { replaces?: ProofReplacement[]; provability?: Provability; beyondProofReason?: BeyondProofReason; kinds?: string[]; drop?: string[] } = {}, note = "amended by reviewer"): this {
    const it = this.intent(id);
    if (patch.kinds) {
      const bad = patch.kinds.filter((k) => !isIntentKind(k));
      if (bad.length) throw new Error(`unknown kind ${bad.map((k) => `"${k}"`).join(", ")} (kinds: ${INTENT_KINDS.join(", ")})`);
      if (!patch.kinds.length) throw new Error(`${it.id}: an intent has at least one kind`);
    }
    if (patch.drop?.length) takeOff(this.p, it, patch.drop.map((f) => this.change(f).feature));
    it.originalDescription ??= it.description;
    it.description = description;
    // A proof's id ends in its feature's; one no other listed feature owns goes with the first.
    if (patch.replaces) {
      const owner = (r: ProofReplacement) => affectsOf(it).find((a) => r.proof.endsWith(`.${a.feature}`)) ?? it;
      const groups = affectsOf(it).map((a) => patch.replaces!.filter((r) => owner(r) === a));
      affectsOf(it).forEach((a, k) => (a.replaces = groups[k]!));
    }
    if (patch.provability) it.provability = patch.provability;
    if (patch.beyondProofReason) it.beyondProofReason = patch.beyondProofReason;
    if (patch.kinds) it.kinds = INTENT_KINDS.filter((k) => patch.kinds!.includes(k));
    it.status = "amended";
    it.reviewNote = `${note} (${this.reviewer})`;
    it.approvals = [this.reviewer];
    delete it.previous;
    for (const a of affectsOf(it)) this.change(a.feature).stale = true;
    return this;
  }

  /** The intent should not be built, in any feature. Their afters become stale. */
  reject(id: string, note: string): this {
    const it = this.intent(id);
    it.status = "rejected";
    it.reviewNote = `${note} (${this.reviewer})`;
    it.approvals = [];
    delete it.previous;
    for (const a of affectsOf(it)) {
      const c = this.change(a.feature);
      c.stale = c.intents.some((i) => this.p.intents.find((x) => x.id === i)?.status !== "rejected");
    }
    return this;
  }

  /** Write a feature's after by hand (or pass the LLM's recombination). Its intents need review again. */
  rewriteAfter(feature: string, after: string, name?: string): this {
    const c = this.change(feature);
    if (c.change === "remove") throw new Error(`${c.feature} is removed; it has no after`);
    c.after = after;
    if (name) {
      const original = c.renamedFrom ?? c.name;
      c.name = name.trim() === original ? original : name;
      if (c.change === "modify" && c.name !== original) c.renamedFrom = original;
      else delete c.renamedFrom;
    }
    delete c.stale;
    for (const i of c.intents) {
      const it = this.intent(i);
      if (it.status === "rejected") continue;
      it.approvals = [];
      if (it.status === "approved") it.status = "proposed";
    }
    return this;
  }

  answer(decisionId: string, option: number): this {
    const d = this.p.decisions.find((x) => x.id === decisionId || x.slug === decisionId);
    if (!d) throw new Error(`Unknown decision ${decisionId}`);
    if (!Number.isInteger(option) || option < 0 || option >= d.options.length) throw new Error(`Option ${option} out of range for ${d.id}`);
    d.chosen = option;
    d.answeredBy = this.reviewer;
    return this;
  }

  /** Start a thread on an intent, a proof, a feature or the prose. */
  comment(on: string, text: string): this {
    const full = `${this.p.id}.${on}`;
    const target = on === "prose" ? on : (this.p.intents.find((i) => i.id === on || i.id === full || i.slug === on)?.id ?? this.p.proofs.find((x) => x.id === on || x.id === full || x.slug === on)?.id ?? this.p.features.find((c) => c.feature === on || c.slug === on)?.feature);
    if (!target) throw new Error(`Nothing called ${on} in ${this.p.id}`);
    this.p.threads.push({ id: `T${this.p.threads.length + 1}`, on: target, by: this.reviewer, comments: [{ by: this.reviewer, text }], resolved: false });
    return this;
  }

  reply(threadId: string, text: string): this {
    this.thread(threadId).comments.push({ by: this.reviewer, text });
    return this;
  }

  /** Threads are resolved by whoever started them or by the submitter. */
  resolve(threadId: string): this {
    const t = this.thread(threadId);
    if (this.reviewer !== t.by && this.reviewer !== this.p.submittedBy) throw new Error(`${t.id} can be resolved by ${t.by} or ${this.p.submittedBy}`);
    t.resolved = true;
    t.resolvedBy = this.reviewer;
    return this;
  }

  /**
   * After the proof run, sign off an intent beyond proof for human judgment, having looked at its before and after
   * snapshots. The after screenshots listed in `references` become the reference screenshots of their scenario steps.
   */
  signOff(intentId: string, references: string[] = []): this {
    const it = this.judgment(intentId);
    for (const ref of references) this.reference(ref);
    const list = (this.p.signoffs ??= []).filter((s) => !(s.intent === it.id && s.by === this.reviewer));
    list.push({ intent: it.id, by: this.reviewer, verdict: "signed-off", ...(references.length ? { references } : {}) });
    this.p.signoffs = list;
    return this;
  }

  /**
   * Sign off an after screenshot (`docs/<P>/<feature>/<intent>/after/<proof-slug>-<step>.png`): it becomes the reference
   * screenshot of that step, kept in the intent's reference/ folder, for the regressions that follow.
   */
  reference(ref: string): this {
    if (!this.p.lastRun) throw new Error(`${this.p.id} has not been proved yet: screenshots are signed off after the proof run`);
    const m = ref.match(/^(.*)\/after\/([a-z0-9]+(?:-[a-z0-9]+)*)-(\d+)\.png$/);
    const pr = m && this.p.proofs.find((x) => x.slug === m[2] && x.check.kind === "driven");
    const step = pr && (pr.check as Extract<ProofCheck, { kind: "driven" }>).steps[Number(m![3]) - 1];
    if (!m || !step) throw new Error(`${ref} is not an after screenshot of a driven scenario step of ${this.p.id}`);
    if (!(this.p.snapshots ?? []).some((x) => x.path === ref && x.side === "after")) throw new Error(`${ref} is not one of ${this.p.id}'s after snapshots`);
    step.reference = `${m[1]}/reference/${m[2]}-${m[3]}.png`;
    return this;
  }

  /** After the proof run, request changes on an intent beyond proof for human judgment. */
  requestChanges(intentId: string, note: string): this {
    const it = this.judgment(intentId);
    const list = (this.p.signoffs ??= []).filter((s) => !(s.intent === it.id && s.by === this.reviewer));
    list.push({ intent: it.id, by: this.reviewer, verdict: "changes-requested", note });
    this.p.signoffs = list;
    return this;
  }

  /** Accept an unexpected change (U1, U2...): its new output is intended. */
  accept(changeId: string): this {
    const u = (this.p.unexpected ?? []).find((x) => x.id === changeId);
    if (!u) throw new Error(`Unknown unexpected change ${changeId}`);
    if (!u.acceptedBy.includes(this.reviewer)) u.acceptedBy.push(this.reviewer);
    return this;
  }

  private judgment(id: string): ProposalIntent {
    const it = this.intent(id);
    if (!this.p.lastRun) throw new Error(`${this.p.id} has not been proved yet: sign-offs come after the proof run`);
    if (!judgmentIntents(this.p).includes(it.id)) throw new Error(`${it.id} is not beyond proof for human judgment; it needs no sign-off`);
    return it;
  }

  private thread(id: string): Thread {
    const t = this.p.threads.find((x) => x.id === id);
    if (!t) throw new Error(`Unknown thread ${id}`);
    return t;
  }

  done(): Proposal {
    const out = structuredClone(this.p);
    out.supersedes = supersedesOf(out);
    // Any change after approval withdraws it: derived proofs and runs go with it.
    if (out.hash && !isProposalApproved(out)) {
      delete out.hash;
      out.proofs = [];
      delete out.lastRun;
    }
    return withStatus(out);
  }
}

export const reviewProposal = (p: Proposal, reviewer: string) => new ProposalReview(p, reviewer);

/**
 * Approve a fully reviewed proposal. The hash binds the baseline: if the features
 * changed since extraction, the approval is refused and the prose must be
 * extracted again.
 */
export function approveProposal(p: Proposal, features: Feature[]): Proposal {
  if (isProposalApproved(p)) return p;
  const pending = pendingProposal(p);
  if (baselineOf(features) !== p.baseline) pending.push(`the features changed since ${p.id} was extracted: run propose again`);
  if (pending.length) throw new ProposalError(pending);
  const out = structuredClone(p);
  delete out.hash;
  out.supersedes = supersedesOf(out);
  out.proofs = [];
  delete out.lastRun;
  out.hash = hashOf(reviewCore(out));
  return withStatus(out);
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
 * Check the derive step's quotes for one proof: one per condition line, each
 * found in `text` (verbatim, or ignoring case and runs of whitespace). Returns
 * the quotes as found in the text, or undefined (with problems) when they do not fit.
 */
export function becauseFromAnswer(pid: string, because: string[] | undefined, check: ProofCheck, text: string, problems: string[]): string[] | undefined {
  const want = conditionCount(check);
  const got = because ?? [];
  if (!got.length) return undefined;
  if (got.length !== want) {
    problems.push(`${pid}.because: needs ${want} quote${want === 1 ? "" : "s"} (one per condition), got ${got.length}`);
    return undefined;
  }
  const out: string[] = [];
  got.forEach((q, i) => {
    const found = anchor(text, String(q ?? ""));
    if (!found || !String(q ?? "").trim()) problems.push(`${pid}.because[${i}]: "${q}" is not in the text it should quote`);
    else out.push(found.quote);
  });
  return out.length === want ? out : undefined;
}

export function checkFromAnswer(
  pid: string,
  d: Pick<DeriveV1Out["proofs"][number], "kind" | "requires" | "ensures" | "assumptions" | "inputJson" | "expect" | "clauseKind" | "surfaceJson" | "stepsJson" | "actionsJson" | "tolerance">,
  model: Model | MachineModel | undefined,
  problems: string[],
): ProofCheck | undefined {
  const json = <T>(where: string, s: string | undefined): T | undefined => {
    try {
      return (typeof s === "string" ? JSON.parse(s) : s) as T;
    } catch {
      problems.push(`${pid}.${where}: not valid JSON: ${s}`);
      return undefined;
    }
  };
  if (d.kind === "machine") {
    if (!model || !isMachine(model)) {
      problems.push(`${pid}: a machine proof needs a state-machine model`);
      return undefined;
    }
    const clause = d.clauseKind as "invariant" | "step" | "reach";
    if (!["invariant", "step", "reach"].includes(clause)) {
      problems.push(`${pid}: clauseKind must be invariant, step or reach`);
      return undefined;
    }
    const requires = clause === "step" && d.requires && String(d.requires).trim() ? json<Expr>("requires", d.requires) : undefined;
    const ensures = json<Expr>("ensures", d.ensures);
    if (!ensures) return undefined;
    const mc: MachineClause = clause === "invariant" ? { id: pid, kind: clause, holds: ensures } : clause === "reach" ? { id: pid, kind: clause, condition: ensures } : { id: pid, kind: clause, ...(requires ? { requires } : {}), ensures };
    const errs = machineClauseProblems(model, mc).map((e) => `${pid}: ${e}`);
    if (errs.length) {
      problems.push(...errs);
      return undefined;
    }
    return { kind: "machine", clause, ...(requires ? { requires } : {}), ensures };
  }
  if (d.kind === "driven" || d.kind === "property") {
    const surface = json<{ kind: SurfaceKind; locator: string }>("surface", d.surfaceJson);
    if (!surface || !SURFACE_KINDS.includes(surface.kind) || typeof surface.locator !== "string" || !surface.locator) {
      problems.push(`${pid}.surface: needs a kind (screen, route, command or api) and a locator`);
      return undefined;
    }
    if (d.kind === "driven") {
      const steps = json<DrivenStep[]>("steps", d.stepsJson);
      if (!Array.isArray(steps) || !steps.length || steps.some((x) => typeof x?.input !== "object" || typeof x?.expect !== "object")) {
        problems.push(`${pid}.steps: a list of {input, expect} objects`);
        return undefined;
      }
      const tolerance = Number(d.tolerance ?? 0);
      if (!(tolerance >= 0 && tolerance <= 1)) problems.push(`${pid}.tolerance: a share between 0 and 1`);
      return { kind: "driven", surface, steps, ...(tolerance ? { tolerance } : {}) };
    }
    const actions = json<Record<string, unknown>[]>("actions", d.actionsJson);
    const invariant = json<Expr>("ensures", d.ensures);
    if (!Array.isArray(actions) || !actions.length) problems.push(`${pid}.actions: a non-empty list of actions`);
    if (!actions?.length || !invariant) return undefined;
    return { kind: "property", surface, actions, invariant };
  }
  if (!model || isMachine(model)) {
    problems.push(`${pid}: a ${d.kind} proof needs an input/output model`);
    return undefined;
  }
  const parse = (where: string, s: string): Expr | undefined => {
    let e: unknown;
    try {
      e = typeof s === "string" ? JSON.parse(s) : s;
    } catch {
      problems.push(`${pid}.${where}: not valid JSON: ${s}`);
      return undefined;
    }
    const errs = validateExpr(e, model, [], `${pid}.${where}`);
    if (errs.length) {
      problems.push(...errs);
      return undefined;
    }
    return e as Expr;
  };
  let check: ProofCheck | undefined;
  if (d.kind === "clause") {
    const requires = d.requires && String(d.requires).trim() ? parse("requires", d.requires) : undefined;
    const ensures = parse("ensures", d.ensures);
    if (ensures) check = { kind: "clause", ...(requires ? { requires } : {}), ensures, assumptions: d.assumptions ?? [] };
  } else if (d.kind === "scenario") {
    let input: Record<string, Value> | undefined;
    try {
      input = (typeof d.inputJson === "string" ? JSON.parse(d.inputJson) : d.inputJson) as Record<string, Value>;
    } catch {
      problems.push(`${pid}.input: not valid JSON`);
    }
    for (const k of Object.keys(model.inputs)) if (input && !(k in input)) problems.push(`${pid}.input: missing model input ${k}`);
    const expect = parse("expect", d.expect);
    if (input && expect) check = { kind: "scenario", input, expect };
  } else problems.push(`${pid}: unknown kind "${d.kind}"`);
  return check;
}

/**
 * Check the derive step's answer and attach the pending proofs. When derivation
 * returns decisions (a removal the model cannot express, an existing proof the
 * approved behavior breaks but no intent replaces), the proposal goes back to
 * review: a broken proof is added to its intent's `replaces` and that intent
 * needs approval again. Derivation never retires a proof by itself.
 */
export function proofsFromDerivation(p: Proposal, features: Feature[], setup: ProofSetup, out: DeriveV1Out, opts: VerifyOptions = {}): Proposal {
  if (!isProposalApproved(p)) throw new ProposalError([`${p.id} is not approved`]);
  const problems: string[] = [];
  const forward = forwardIntents(p);
  const byId = new Map(forward.map((i) => [i.id, i]));
  const ids = new Set<string>();
  const proofs: ProofEntry[] = [];
  (out.proofs ?? []).forEach((d, n) => {
    const it = byId.get(d.intent);
    const at = it && (d.feature ? affectsOf(it).find((a) => a.feature === d.feature || featureSlugOf(p, a.feature) === d.feature) : it.also ? undefined : it);
    const pid = at ? proofIdOf(d.slug, at.feature) : `${p.id}.proof-${n + 1}`;
    if (!it) problems.push(`${pid}: intent ${d.intent} is not an approved or amended intent of ${p.id}`);
    else if (!at) problems.push(`${pid}: ${d.feature ? `${it.id} does not affect ${d.feature}` : `name the feature it proves; ${it.id} affects ${affectsOf(it).map((a) => a.feature).join(", ")}`}`);
    if (!SLUG.test(d.slug ?? "")) problems.push(`${pid}: slug "${d.slug}" is not kebab-case`);
    if (ids.has(pid)) problems.push(`${pid}: duplicate proof slug "${d.slug}" on ${at?.feature}`);
    ids.add(pid);
    // A proof's slug is unique inside its feature: it may only take the slug of a proof this proposal replaces.
    const owner = at ? features.find((u) => u.id === at.feature) : undefined;
    if (owner?.proofs.some((x) => x.id === pid) && !at!.replaces.some((r) => r.proof === pid) && !d.replaces?.includes(pid))
      problems.push(`${pid}: ${owner.id} already has a proof with slug "${d.slug}"`);
    const driven = d.kind === "driven" || d.kind === "property";
    const model = setup.models[d.model];
    if (!model && !driven) problems.push(`${pid}: unknown model "${d.model}" (declared: ${Object.keys(setup.models).join(", ") || "none"})`);
    if (!driven && !setup.subjects.includes(d.subject)) problems.push(`${pid}: unknown subject "${d.subject}" (declared: ${setup.subjects.join(", ") || "none"})`);
    for (const r of d.replaces ?? []) if (!it || !affectsOf(it).some((a) => a.replaces.some((x) => x.proof === r))) problems.push(`${pid}: replaces ${r}, which its intent does not list`);
    if (!model && !driven) return;
    const check = checkFromAnswer(pid, d, model, problems);
    if (!check || !it || !at) return;
    const because = becauseFromAnswer(pid, d.because, check, it.description, problems);
    proofs.push({
      id: pid,
      slug: d.slug,
      name: d.name,
      description: d.description,
      intent: it.id,
      feature: at.feature,
      model: d.model,
      subject: d.subject,
      check,
      ...(because ? { because } : {}),
      ...(d.replaces?.length ? { replaces: [...d.replaces] } : {}),
      status: "pending",
    });
  });

  const decided = (out.decisions ?? []).map((d) => ({ ...d, intents: d.intents.filter((x) => byId.has(x)) }));
  for (const d of out.decisions ?? []) {
    for (const x of d.intents) if (!byId.has(x)) problems.push(`decision "${d.slug}": unknown or rejected intent ${x}`);
    if (d.options.length < 2) problems.push(`decision "${d.slug}" needs at least two options`);
    if (d.breaks) {
      const owner = features.find((u) => u.proofs.some((x) => x.id === d.breaks));
      if (!owner) problems.push(`decision "${d.slug}": breaks unknown proof ${d.breaks}`);
    }
  }
  // Coverage: every forward intent has a proof in each feature it affects, unless it is beyond proof or a decision covers it.
  for (const it of forward) {
    if (decided.some((d) => d.intents.includes(it.id))) continue;
    for (const a of affectsOf(it)) {
      if (proofs.some((x) => x.intent === it.id && x.feature === a.feature)) continue;
      const on = it.also ? ` on ${a.feature}` : "";
      if (a.change === "remove") problems.push(`${it.id}: a remove needs a proof that the old behavior is gone${on}, or a decision`);
      else if (it.provability !== "beyond-proof") problems.push(`${it.id}: no proof derived${on}`);
    }
  }
  if (problems.length) throw new ProposalError(problems);

  // Contradictions between the new clauses of one model come back as decisions.
  const contradictions: ProposalDecision[] = [];
  for (const [name, plan] of plansByGroup(proofs, setup.models, (x) => x.model)) {
    for (const c of checkConsistency(plan, opts))
      contradictions.push({ id: "", slug: `contradiction-${name}-${contradictions.length + 1}`, name: `Contradiction in ${name}`, origin: "consistency-check", question: c.question, options: c.options, recommended: c.recommended, intents: c.intentIds });
  }

  const next = structuredClone(p);
  const raised = [
    ...decided.map((d) => ({ id: "", slug: d.slug, name: d.name, origin: "derivation" as const, question: d.question, options: d.options, recommended: d.recommended, intents: d.intents, breaks: d.breaks })),
    ...contradictions.map((c) => ({ ...c, breaks: "" })),
  ];
  if (!raised.length) {
    next.proofs = proofs;
    delete next.lastRun;
    return withStatus(next);
  }
  // Back to review: the approval is withdrawn and no proof is kept.
  for (const d of raised) {
    if (next.decisions.some((x) => x.question === d.question)) continue;
    const { breaks, ...card } = d;
    next.decisions.push({ ...card, id: `D${next.decisions.length + 1}` });
    if (breaks)
      for (const iid of d.intents) {
        const it = next.intents.find((x) => x.id === iid)!;
        const owner = features.find((u) => u.proofs.some((x) => x.id === breaks))!.id;
        const a = affectOf(it, owner) ?? it;
        if (!a.replaces.some((r) => r.proof === breaks)) a.replaces.push({ proof: breaks, reason: d.question });
        it.status = "proposed";
        it.approvals = [];
      }
  }
  delete next.hash;
  next.proofs = [];
  delete next.lastRun;
  next.supersedes = supersedesOf(next);
  return withStatus(next);
}

// ---------------------------------------------------------------------------
// Proving: the proposal's proofs plus every feature's (regression)
// ---------------------------------------------------------------------------

function plansByGroup(proofs: ProofEntry[], models: Record<string, Model | MachineModel>, key: (p: ProofEntry) => string): Map<string, ProofPlan> {
  const out = new Map<string, ProofPlan>();
  for (const pr of proofs) {
    const k = key(pr);
    const model = models[pr.model];
    if (!model || isMachine(model) || (pr.check.kind !== "clause" && pr.check.kind !== "scenario")) continue;
    let plan = out.get(k);
    if (!plan) out.set(k, (plan = { lastro: "proof-plan/v0", artifactHash: "", model, clauses: [], assumptions: [], scenarios: [], beyondProof: [] }));
    if (pr.check.kind === "clause")
      plan.clauses.push({ id: pr.id, intentIds: [pr.id], description: pr.description, ...(pr.check.requires ? { requires: pr.check.requires } : {}), ensures: pr.check.ensures });
    else plan.scenarios.push({ id: pr.id, intentIds: [pr.id], given: pr.description, when: "the subject runs", then: show(pr.check.expect), input: pr.check.input, expect: pr.check.expect });
  }
  return out;
}

/** A synthetic approved artifact so the engine can run proofs that are not tied to a v0 artifact. */
function artifactFor(plan: ProofPlan): IntentArtifact {
  const ids = [...plan.clauses.map((c) => c.id), ...plan.scenarios.map((s) => s.id)];
  const a: IntentArtifact = {
    lastro: "intent-artifact/v0",
    prose: "",
    intents: ids.map((id) => ({ id, statement: id, kind: "behavior", provability: "formal", source: { quote: "", start: 0, end: 0 }, status: "approved" })),
    decisions: [],
    notPromised: [],
  };
  return { ...a, hash: hashOf(a) };
}

export interface RunOptions {
  /** The code under proof, by subject name. */
  subjects: Record<string, Subject>;
  models: Record<string, Model | MachineModel>;
  rust?: RustProver;
  verify?: Omit<VerifyOptions, "subject" | "traces">;
  /** Runs driven scenarios and properties through the application's surfaces (see drive.ts; Node only). */
  drive?: DriveRunner;
  /** Proves spaces too large to enumerate from the models' LSL definitions and transitions (see smt.ts). */
  smt?: SmtSolver;
  /** Runs the pairs of model and subject in other processes, or reuses their results (see pairs.ts); by default they run here, one by one. */
  pairs?: PairRunner;
}

/** The proofs of one model on one subject: what runs together, over one table of inputs and outputs. */
export interface ProofPair {
  model: string;
  subject: string;
  proofs: ProofEntry[];
}

/** One run of the code: its output, or the error it threw. */
export type SubjectRow = { input: Env; output: Env } | { input: Env; error: { message: string; name: string } };

export interface PairResult {
  outcomes: Pick<ProofOutcome, "proof" | "verdict" | "passed" | "counterexample" | "note">[];
  enginesAgree?: boolean;
  /** What the code answered, so that nothing after the proofs has to run it again. */
  rows?: SubjectRow[];
  /** When the run this result was reused from happened (ISO 8601). */
  reusedFrom?: string;
}

export interface PairRunner {
  /** The results of the pairs, in their order; `here` runs one in this process. */
  run(pairs: ProofPair[], here: (pair: ProofPair) => Promise<PairResult>): Promise<PairResult[]>;
}

/** The answers of the subjects wrapped by oncePerInput, by input. */
const TABLES = new WeakMap<Subject, Map<string, { input: Env; answer: Promise<Env> }>>();

/** The subject, running the code once per distinct input: a later call gets the same answer, or the same error. */
export function oncePerInput(subject: Subject): Subject {
  if (TABLES.has(subject)) return subject;
  const table = new Map<string, { input: Env; answer: Promise<Env> }>();
  const once: Subject = async (input) => {
    const key = canonicalJson(input);
    let row = table.get(key);
    if (!row) {
      const given = { ...input };
      table.set(key, (row = { input: given, answer: (async () => subject({ ...given }))() }));
    }
    return row.answer;
  };
  TABLES.set(once, table);
  return once;
}

/** What a subject wrapped by oncePerInput has answered so far. */
export async function rowsOf(subject: Subject): Promise<SubjectRow[]> {
  return Promise.all([...(TABLES.get(subject)?.values() ?? [])].map(({ input, answer }) => answer.then((output): SubjectRow => ({ input, output }), (e: Error): SubjectRow => ({ input, error: { message: e.message, name: e.name } }))));
}

/** Adds what another process, or an earlier run, got from the code to a wrapped subject's table. */
function addRows(subject: Subject, rows: SubjectRow[]): void {
  const table = TABLES.get(subject);
  if (!table) return;
  for (const r of rows) {
    const answer = "error" in r ? Promise.reject<Env>(Object.assign(new Error(r.error.message), { name: r.error.name })) : Promise.resolve(r.output);
    answer.catch(() => undefined); // read later, or never
    table.set(canonicalJson(r.input), { input: r.input, answer });
  }
}

const withOnce = (o: RunOptions): RunOptions => ({ ...o, subjects: Object.fromEntries(Object.entries(o.subjects).map(([k, f]) => [k, oncePerInput(f)])) });

/** What a driven scenario or a property check came to. */
export interface DrivenOutcome {
  verdict: ClauseVerdict;
  passed: boolean;
  note?: string;
  counterexample?: { input: Env; output: Env | null };
}

export interface DriveRunner {
  run(proof: ProofEntry & { check: Extract<ProofCheck, { kind: "driven" | "property" }> }): Promise<DrivenOutcome>;
}

/** The machine clause a machine proof checks, named by the proof's id. */
export function machineClauseOf(pr: ProofEntry): MachineClause {
  const c = pr.check as Extract<ProofCheck, { kind: "machine" }>;
  return c.clause === "invariant" ? { id: pr.id, kind: "invariant", holds: c.ensures } : c.clause === "reach" ? { id: pr.id, kind: "reach", condition: c.ensures } : { id: pr.id, kind: "step", ...(c.requires ? { requires: c.requires } : {}), ensures: c.ensures };
}

/** The TS exploration and the Rust prover's agree on the states visited, every verdict and every path. */
export function machinesAgree(ts: { states: number; clauses: { clauseId: string; verdict: string; path?: unknown[] }[] }, rust: RustMachineReport): boolean {
  if (ts.states !== rust.states || rust.missing > 0) return false;
  return ts.clauses.every((c) => {
    const r = rust.clauses.find((x) => x.clauseId === c.clauseId);
    return !!r && r.verdict === c.verdict && canonicalJson(r.path ?? null) === canonicalJson(c.path ?? null);
  });
}

/** The subject, and the first setup error it threw (a subject that cannot run on this machine). */
function guard<F extends (...a: never[]) => unknown>(f: F): { subject: F; error?: Error } {
  const g: { subject: F; error?: Error } = { subject: f };
  g.subject = (async (...a: Parameters<F>) => {
    try {
      return await f(...a);
    } catch (e) {
      if (isSetupError(e)) g.error ??= e;
      throw e;
    }
  }) as unknown as F;
  return g;
}

/** Run the proofs of one model on one subject on the engine (and the Rust prover, if given). */
async function runPair(pair: ProofPair, o: RunOptions): Promise<PairResult> {
  const outcomes: PairResult["outcomes"] = [];
  let agree: boolean | undefined;
  const model = o.models[pair.model]!;
  const code = o.subjects[pair.subject]!;
  const notRun = (id: string, note: string) => outcomes.push({ proof: id, verdict: "not-run", passed: false, note });
  // State-machine clauses: every interleaving of the actors, breadth first.
  const prs = pair.proofs.filter((x) => x.check.kind === "machine");
  if (prs.length && !isMachine(model)) for (const pr of prs) notRun(pr.id, `model ${pair.model} is not a state machine`);
  else if (prs.length && isMachine(model)) {
    // Every step the code is asked about is recorded: with a complete exploration, the Rust prover walks the same
    // space over that table on its own and must visit the same states and reach the same verdicts and paths.
    const steps: StepRow[] = [];
    const setup = guard(code);
    const step = setup.subject as MachineStep;
    const recorded: MachineStep = async (x) => {
      const input = { ...x };
      const out = await step(x);
      steps.push({ input, output: out ?? null });
      return out;
    };
    const clauses = prs.map((pr) => machineClauseOf(pr));
    const report = await exploreMachine(model, o.rust?.proveMachine ? recorded : step, clauses, o.smt ? { smt: o.smt } : {});
    if (setup.error) for (const pr of prs) notRun(pr.id, `setup: ${setup.error.message}`);
    else {
      if (o.rust?.proveMachine && report.complete && !report.errors.length) agree = machinesAgree(report, o.rust.proveMachine({ machine: model, clauses, table: steps }));
      for (const r of report.clauses)
        outcomes.push({
          proof: r.clauseId,
          verdict: r.verdict,
          passed: r.verdict === "proved" || r.verdict === "evidenced",
          ...(r.path && r.verdict === "violated" ? { counterexample: { input: { path: r.path.map((e) => `${e.event}${Object.keys(e.input).length ? canonicalJson(e.input) : ""}@${e.actor}`).join(" ") }, output: r.state ?? null } } : {}),
          note: [`${r.method}: ${r.checked} ${r.method === "random-walk" ? "steps" : r.kind === "step" ? "steps checked" : "states"}`, r.note, report.errors[0]].filter(Boolean).join("; "),
        });
    }
  }
  for (const plan of plansByGroup(pair.proofs, o.models, () => "").values()) {
    const setup = guard(code);
    const subject = setup.subject;
    const artifact = artifactFor(plan);
    plan.artifactHash = artifact.hash!;
    const report = await verify(artifact, plan, { ...o.verify, subject, ...(o.smt ? { smt: o.smt } : {}) });
    if (setup.error) {
      // The subject cannot run here: every clause and scenario of the pair is not-run, none violated (F-report-proofs-not-run-here).
      for (const x of [...plan.clauses, ...plan.scenarios]) notRun(x.id, `setup: ${setup.error.message}`);
      continue;
    }
    if (o.rust && plan.clauses.length) {
      // No table (a space too large to tabulate, or a subject that throws): nothing for the Rust prover to check.
      const table = await tabulate(plan.model, subject).catch(() => undefined);
      if (table) {
        const rust = o.rust.prove(plan, table);
        agree = (agree ?? true) && report.clauses.every((c) => rust.clauses.find((r) => r.clauseId === c.clauseId)?.verdict === c.verdict);
      }
    }
    for (const r of report.clauses)
      outcomes.push({ proof: r.clauseId, verdict: r.verdict, passed: r.verdict === "proved" || r.verdict === "evidenced", ...(r.counterexample ? { counterexample: r.counterexample } : {}), ...(r.note ? { note: r.note } : {}) });
    for (const r of report.scenarios)
      outcomes.push({
        proof: r.scenarioId,
        verdict: r.status === "passed" ? "evidenced" : "violated",
        passed: r.status === "passed",
        ...(r.status === "failed" ? { counterexample: { input: plan.scenarios.find((x) => x.id === r.scenarioId)!.input as Env, output: r.output ?? null } } : {}),
        ...(r.error ? { note: r.error } : {}),
      });
  }
  return { outcomes, ...(agree !== undefined ? { enginesAgree: agree } : {}) };
}

/**
 * Run proofs, grouped in pairs of model and subject. The code runs once per distinct input of a pair, and that table
 * serves every clause, every scenario and the Rust prover. The order of the outcomes is the order of the proofs,
 * wherever and whenever each pair ran.
 */
export async function runProofs(proofs: { proof: ProofEntry; role: ProofOutcome["role"] }[], options: RunOptions): Promise<{ outcomes: ProofOutcome[]; enginesAgree?: boolean }> {
  const o = withOnce(options);
  const outcomes: ProofOutcome[] = [];
  let agree: boolean | undefined;
  const role = new Map(proofs.map((x) => [x.proof.id, x.role]));
  const all = proofs.map((x) => x.proof);
  const outcome = (pr: ProofEntry, r: DrivenOutcome, reusedFrom?: string): ProofOutcome => ({ proof: pr.id, feature: pr.feature, ...(pr.intent ? { intent: pr.intent } : {}), role: role.get(pr.id)!, verdict: r.verdict, passed: r.passed, ...(r.counterexample ? { counterexample: r.counterexample } : {}), ...(r.note ? { note: r.note } : {}), ...(reusedFrom ? { reusedFrom } : {}) });
  const missing = (pr: ProofEntry, note: string): ProofOutcome => outcome(pr, { verdict: "not-run", passed: false, note });
  const pairs = new Map<string, ProofPair>();
  for (const pr of all) {
    if (pr.check.kind === "driven" || pr.check.kind === "property") {
      if (!o.drive) outcomes.push(missing(pr, "no driver runner: driven scenarios and properties run from the CLI or with lastro/drive"));
      else {
        try {
          outcomes.push(outcome(pr, await o.drive.run(pr as ProofEntry & { check: Extract<ProofCheck, { kind: "driven" | "property" }> })));
        } catch (e) {
          outcomes.push(isSetupError(e) ? missing(pr, `setup: ${e.message}`) : { ...missing(pr, (e as Error).message), verdict: "violated" });
        }
      }
    } else if (!o.models[pr.model]) outcomes.push(missing(pr, `model ${pr.model} is not declared`));
    else if (!o.subjects[pr.subject]) outcomes.push(missing(pr, `subject ${pr.subject} is not available`));
    else {
      const key = `${pr.model}\u0000${pr.subject}`;
      const pair = pairs.get(key);
      if (pair) pair.proofs.push(pr);
      else pairs.set(key, { model: pr.model, subject: pr.subject, proofs: [pr] });
    }
  }
  const list = [...pairs.values()];
  const here = (pair: ProofPair) => runPair(pair, o);
  const results: PairResult[] = [];
  if (o.pairs && list.length) results.push(...(await o.pairs.run(list, async (pair) => ({ ...(await here(pair)), rows: await rowsOf(o.subjects[pair.subject]!) }))));
  else for (const pair of list) results.push(await here(pair));
  results.forEach((r, i) => {
    const pair = list[i]!;
    if (r.rows) addRows(o.subjects[pair.subject]!, r.rows);
    if (r.enginesAgree !== undefined) agree = (agree ?? true) && r.enginesAgree;
    for (const x of r.outcomes) outcomes.push(outcome(pair.proofs.find((pr) => pr.id === x.proof)!, x, r.reusedFrom));
  });
  const order = new Map(all.map((x, i) => [x.id, i]));
  outcomes.sort((a, b) => order.get(a.proof)! - order.get(b.proof)!);
  return { outcomes, ...(agree !== undefined ? { enginesAgree: agree } : {}) };
}

/** The results a run reused from earlier runs, each with the date of the run it comes from. */
export const reusedOf = (outcomes: ProofOutcome[]): { proof: string; at: string }[] => outcomes.flatMap((x) => (x.reusedFrom ? [{ proof: x.proof, at: x.reusedFrom }] : []));

/** The features as they would be after apply (proofs not yet attached). */
function resultingFeatures(p: Proposal, features: Feature[]): { id: string; proofs: number }[] {
  const sup = new Set(p.supersedes);
  const changes = liveChanges(p);
  const out: { id: string; proofs: number }[] = [];
  for (const u of features) {
    const c = changes.find((x) => x.feature === u.id);
    if (c?.change === "remove") continue;
    out.push({ id: u.id, proofs: passedProofs(u).filter((x) => !sup.has(x.id)).length + p.proofs.filter((x) => x.feature === u.id).length });
  }
  for (const c of changes) if (c.change === "add") out.push({ id: c.feature, proofs: p.proofs.filter((x) => x.feature === c.feature).length });
  return out;
}

/**
 * Run the proposal's proofs and every feature's proofs except the superseded
 * ones (a failing one is a regression). Superseded proofs run too, only to note
 * the ones that still pass. Returns the proposal with each proof's verdict and
 * the run.
 */
export async function proveProposal(p: Proposal, features: Feature[], options: RunOptions): Promise<{ proposal: Proposal; run: ProposalRun }> {
  const o = withOnce(options); // the statecharts read the table of the run
  if (!isProposalApproved(p)) throw new ProposalError([`${p.id} is not approved`]);
  if (!p.proofs.length && forwardIntents(p).some((i) => i.provability !== "beyond-proof")) throw new ProposalError([`${p.id} has no proofs: run derive first`]);
  const sup = new Set(p.supersedes);
  const removed = new Set(liveChanges(p).filter((c) => c.change === "remove").map((c) => c.feature));
  const existing = features.flatMap(passedProofs);
  const set = [
    ...p.proofs.map((proof) => ({ proof, role: "proposal" as const })),
    ...existing.filter((x) => !sup.has(x.id) && !removed.has(x.feature)).map((proof) => ({ proof, role: "regression" as const })),
    ...existing.filter((x) => sup.has(x.id)).map((proof) => ({ proof, role: "superseded" as const })),
  ];
  const { outcomes, enginesAgree } = await runProofs(set, o);
  const regressions = outcomes.filter((x) => x.role === "regression" && !x.passed).map((x) => x.proof);
  const replacedStillPass = outcomes.filter((x) => x.role === "superseded" && x.passed).map((x) => x.proof);
  const unproved = resultingFeatures(p, features).filter((u) => !u.proofs).map((u) => u.id);
  const own = outcomes.filter((x) => x.role === "proposal");
  const ok = own.every((x) => x.passed) && !regressions.length && enginesAgree !== false;
  const run: ProposalRun = { ok, outcomes, regressions, notRun: notRunOf(outcomes), replacedStillPass, unproved, ...(enginesAgree !== undefined ? { enginesAgree } : {}) };
  const next = structuredClone(p);
  // A waiver holds only while its regression still cannot run here.
  if (next.waivers) {
    const still = new Set(outcomes.filter((x) => x.role === "regression" && x.verdict === "not-run").map((x) => x.proof));
    next.waivers = next.waivers.filter((w) => still.has(w.proof));
    if (!next.waivers.length) delete next.waivers;
  }
  for (const pr of next.proofs) {
    const r = own.find((x) => x.proof === pr.id);
    if (!r) continue;
    pr.status = r.passed ? "passed" : "failed";
    pr.verdict = r.verdict;
    pr.evidence = r.verdict === "proved" ? "formal" : r.verdict === "not-run" ? "none" : "empirical";
  }
  next.lastRun = run;
  const charts: Record<string, string> = {};
  for (const pr of p.proofs.filter((x) => x.check.kind === "machine")) {
    const model = o.models[pr.model];
    const step = o.subjects[pr.subject];
    if (!model || !isMachine(model) || !step || charts[pr.model]) continue;
    const clauses = p.proofs.filter((x) => x.model === pr.model && x.check.kind === "machine").map(machineClauseOf);
    const bad = outcomes.find((x) => x.proof !== undefined && clauses.some((c) => c.id === x.proof) && x.verdict === "violated" && x.counterexample);
    const path = bad ? parsePath(String(bad.counterexample!.input.path ?? "")) : [];
    charts[pr.model] = mermaidStatechart(await statechart(model, step as MachineStep, clauses, path));
  }
  if (Object.keys(charts).length) next.statecharts = charts;
  else delete next.statecharts;
  return { proposal: withStatus(next), run };
}

/** "read@1 write{\"v\":1}@2" back into events. */
function parsePath(s: string): { actor: number; event: string; input: Env }[] {
  return s
    .split(" ")
    .filter(Boolean)
    .map((t) => {
      const at = t.lastIndexOf("@");
      const head = t.slice(0, at);
      const brace = head.indexOf("{");
      return { actor: Number(t.slice(at + 1)), event: brace < 0 ? head : head.slice(0, brace), input: brace < 0 ? {} : (JSON.parse(head.slice(brace)) as Env) };
    });
}

/** Run every feature's proofs alone (`lastro regress`). */
export async function regress(features: Feature[], o: RunOptions): Promise<ProposalRun> {
  const { outcomes, enginesAgree } = await runProofs(features.flatMap((u) => passedProofs(u).map((proof) => ({ proof, role: "regression" as const }))), o);
  const regressions = outcomes.filter((x) => !x.passed).map((x) => x.proof);
  return { ok: !regressions.length && enginesAgree !== false, outcomes, regressions, notRun: notRunOf(outcomes), replacedStillPass: [], unproved: features.filter((u) => !passedProofs(u).length).map((u) => u.id), ...(enginesAgree !== undefined ? { enginesAgree } : {}) };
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

/**
 * Attach the proofs and sync the features. Refuses unless the proposal is
 * approved, its baseline still matches and its last run passed every proof,
 * new and regression.
 */
function linksOfChange(c: FeatureChange): Pick<Feature, "surfaces" | "dependsOn"> {
  return { ...(c.surfaces?.length ? { surfaces: structuredClone(c.surfaces) } : {}), ...(c.dependsOn?.length ? { dependsOn: [...c.dependsOn] } : {}) };
}

/** The proofs, of any role, that could not run on this machine. */
function notRunOf(outcomes: ProofOutcome[]): string[] {
  return outcomes.filter((x) => x.verdict === "not-run").map((x) => x.proof);
}

/** The last run's failures that block apply: every failing proposal proof or regression, except a waived not-run regression. */
export function blockingOf(p: Proposal): ProofOutcome[] {
  const waived = new Set((p.waivers ?? []).map((w) => w.proof));
  return (p.lastRun?.outcomes ?? []).filter((x) => (x.role === "proposal" || x.role === "regression") && !x.passed && !(x.role === "regression" && x.verdict === "not-run" && waived.has(x.proof)));
}

/** Why the last run blocks apply: the violated proofs apart from the ones that did not run here, each with its note. */
function lastRunProblem(p: Proposal, blocking: ProofOutcome[]): string {
  const violated = blocking.filter((x) => x.verdict !== "not-run").map((x) => x.proof);
  const notRun = blocking.filter((x) => x.verdict === "not-run").map((x) => `${x.proof}${x.note ? ` (${x.note})` : ""}`);
  const parts = [
    ...(violated.length ? [`violated: ${violated.join(", ")}`] : []),
    ...(notRun.length ? [`not run here: ${notRun.join(", ")}${notRun.length ? "; a reviewer can waive a regression that cannot run here (lastro waive)" : ""}`] : []),
    ...(p.lastRun?.enginesAgree === false ? ["the engines disagree"] : []),
  ];
  return `${p.id}'s last run failed: ${parts.join("; ")}`;
}

/** The regressions of the last run that could not run here: the ones a reviewer can waive, each with its waiver if given. */
export function waivableOf(p: Proposal): { outcome: ProofOutcome; waiver?: Waiver }[] {
  return (p.lastRun?.outcomes ?? []).filter((x) => x.role === "regression" && x.verdict === "not-run").map((outcome) => {
    const waiver = p.waivers?.find((w) => w.proof === outcome.proof);
    return waiver ? { outcome, waiver } : { outcome };
  });
}

/**
 * Waive a regression that could not run on this machine: a reviewer records why it may be applied anyway. Only a
 * regression whose verdict in the last run is not-run can be waived; the submitter only when the policy lets the
 * submitter approve; never an agent. A waived proof stays not-run: it is never proved or evidenced.
 */
export function waiveNotRun(p: Proposal, proof: string, by: string, reason: string, at: string = new Date().toISOString()): Proposal {
  const problems: string[] = [];
  const o = p.lastRun?.outcomes.find((x) => x.proof === proof);
  if (!p.lastRun) problems.push(`${p.id} has not been proved: run prove first`);
  else if (!o) problems.push(`${proof} is not in ${p.id}'s last run`);
  else if (o.role !== "regression") problems.push(`${proof} is one of ${p.id}'s own proofs: it must run here`);
  else if (o.verdict !== "not-run") problems.push(`${proof} ${o.passed ? "passed" : `is ${o.verdict}`}: only a regression that could not run here can be waived`);
  if (!by.trim() || isAgentName(by)) problems.push(`a waiver needs a person's name, not "${by}"`);
  else if (by === p.submittedBy && !p.policy.submitterCanApprove) problems.push(`${by} submitted ${p.id}, and the policy does not let the submitter approve`);
  if (!reason.trim()) problems.push("a waiver needs a reason");
  if (problems.length) throw new ProposalError(problems);
  const next = structuredClone(p);
  next.waivers = [...(p.waivers ?? []).filter((w) => w.proof !== proof), { proof, by, reason: reason.trim(), at }];
  return next;
}

export function applyProposal(p: Proposal, features: Feature[], enforcement: EnforcementLevel = "required"): Applied {
  const problems: string[] = [];
  if (!isProposalApproved(p)) problems.push(`${p.id} is not approved`);
  if (baselineOf(features) !== p.baseline) problems.push(`the features changed since ${p.id} was extracted: run propose again`);
  // The proofs, by enforcement level: required, all passed (a waived not-run regression aside); warn, run even if some failed; none, not needed.
  const unpassed = [...p.proofs.filter((x) => x.status !== "passed").map((x) => x.id), ...(p.lastRun?.regressions ?? [])];
  if (enforcement !== "none" && !p.lastRun) problems.push(`${p.id} has not been proved: run prove first`);
  else if (enforcement === "required" && p.lastRun) {
    const blocking = blockingOf(p);
    if (blocking.length || p.lastRun.enginesAgree === false) problems.push(lastRunProblem(p, blocking));
  }
  if (enforcement === "required") for (const pr of p.proofs) if (pr.status !== "passed") problems.push(`${pr.id} is ${pr.status}`);
  const reused = reusedOf(p.lastRun?.outcomes ?? []);
  if (reused.length) problems.push(`${p.id}'s last run reused ${reused.length} result(s) from earlier runs: run prove --fresh first`);
  const due = dueOf(p);
  for (const i of due.changesRequested) problems.push(`${i}: a reviewer requested changes after looking at its snapshots`);
  for (const i of due.signoffs) problems.push(`${i} waits for its sign-off`);
  for (const u of due.unexpected) problems.push(`unexpected change ${u} is not accepted`);
  if (problems.length) throw new ProposalError(problems);

  const sup = new Set(p.supersedes);
  const out: Feature[] = structuredClone(features);
  const written: string[] = [];
  const removed: string[] = [];
  // A proof that had not passed joins as pending: not proved and not a regression until `prove --features` passes it.
  const joined = (x: ProofEntry): ProofEntry => {
    const c = structuredClone(x);
    if (c.status === "passed") return c;
    c.status = "pending";
    delete c.verdict;
    delete c.evidence;
    return c;
  };
  const attach = (u: Feature) => {
    u.proofs = [...u.proofs.filter((x) => !sup.has(x.id)), ...p.proofs.filter((x) => x.feature === u.id).map(joined)];
    if (!u.history.includes(p.id)) u.history.push(p.id);
    written.push(u.id);
  };
  for (const c of liveChanges(p)) {
    const i = out.findIndex((u) => u.id === c.feature);
    if (c.change === "remove") {
      if (i >= 0) out.splice(i, 1);
      removed.push(c.feature);
    } else if (c.change === "add") {
      const u: Feature = { id: c.feature, slug: c.slug, name: c.name, description: c.after!, proofs: [], history: [], ...linksOfChange(c) };
      withLanguage(u, p.language);
      attach(u);
      out.push(u);
    } else {
      const u = out[i]!;
      u.name = c.name;
      u.description = c.after!;
      delete u.surfaces;
      delete u.dependsOn;
      Object.assign(u, linksOfChange(c));
      withLanguage(u, p.language);
      attach(u);
    }
  }
  // A superseded proof of a feature the proposal does not otherwise change is deleted too (F-050).
  for (const u of out) {
    if (written.includes(u.id) || !u.proofs.some((x) => sup.has(x.id))) continue;
    u.proofs = u.proofs.filter((x) => !sup.has(x.id));
    if (!u.history.includes(p.id)) u.history.push(p.id);
    written.push(u.id);
  }
  out.sort((a, b) => a.id.localeCompare(b.id));
  try {
    featureMap(out);
  } catch (e) {
    throw new ProposalError([`the feature map after ${p.id} is invalid: ${(e as Error).message}`]);
  }
  const next = structuredClone(p);
  next.status = "applied";
  if (unpassed.length) next.appliedWith = { enforcement, unpassed };
  // What apply replaced, so an amendment can take it back (lifecycle.ts).
  next.appliedFrom = { features: structuredClone(features.filter((u) => written.includes(u.id) || removed.includes(u.id))), added: written.filter((id) => !features.some((u) => u.id === id)) };
  return { proposal: next, features: out, written, removed, baseline: baselineOf(out), unpassed, ...(p.setup ? { setup: structuredClone(p.setup) } : {}) };
}

// ---------------------------------------------------------------------------
// Feedback and receipt
// ---------------------------------------------------------------------------

export function formalOf(pr: Pick<ProofEntry, "check">): string {
  const c = pr.check;
  switch (c.kind) {
    case "clause":
      return `${c.requires ? `requires ${show(c.requires)}; ` : ""}ensures ${show(c.ensures)}`;
    case "scenario":
      return `input ${JSON.stringify(c.input)}; expect ${show(c.expect)}`;
    case "machine":
      return `${c.clause} ${c.requires ? `requires ${show(c.requires)}; ` : ""}${c.clause === "reach" ? "reaches" : "ensures"} ${show(c.ensures)}`;
    case "driven":
      return `${c.surface.kind} ${c.surface.locator}: ${c.steps.map((s) => `${canonicalJson(s.input)} -> ${canonicalJson(s.expect)}${s.reference ? ` ~ ${s.reference}` : ""}`).join("; ")}${c.tolerance ? ` (tolerance ${c.tolerance})` : ""}`;
    case "property":
      return `${c.surface.kind} ${c.surface.locator}: after every action of ${c.actions.map((a) => canonicalJson(a)).join(" | ")}, ${show(c.invariant)}${c.machine ? ` (model ${c.machine})` : ""}`;
  }
}

/** The last run's failures as a brief for whoever writes the code. */
export function proposalFeedback(p: Proposal, features: Feature[]): string {
  const run = p.lastRun;
  if (!run) return `${p.id} has not been proved yet.`;
  const all = [...p.proofs, ...features.flatMap((u) => u.proofs)];
  const failing = run.outcomes.filter((x) => x.role !== "superseded" && !x.passed && x.verdict !== "not-run");
  const notRun = run.outcomes.filter((x) => x.role !== "superseded" && x.verdict === "not-run");
  const notRunSection = notRun.length
    ? ["", "These proofs did not run on this machine (not a failure of the code; a reviewer can waive a regression with lastro waive):", ...notRun.map((x) => `- ${x.proof}${x.note ? `: ${x.note}` : ""}`)]
    : [];
  if (!failing.length) return [(notRun.length ? "No proof is violated." : "Every proof passes.") + (run.unproved.length ? ` Features with no proofs yet: ${run.unproved.join(", ")}.` : ""), ...notRunSection].join("\n");
  return [
    "The implementation breaks these proofs. Fix the code so each holds, without breaking the others:",
    ...failing.map((f) => {
      const pr = all.find((x) => x.id === f.proof);
      const what = f.role === "regression" ? `regression in ${f.feature}` : `${f.intent}`;
      return `- ${f.proof} (${what}): ${pr?.description ?? ""}\n  ${pr ? formalOf(pr) : ""}${f.counterexample ? `\n  counterexample: ${JSON.stringify(f.counterexample.input)} returned ${JSON.stringify(f.counterexample.output)}` : f.note ? `\n  ${f.note}` : ""}`;
    }),
    ...notRunSection,
  ].join("\n");
}

const VERDICT_MARK: Record<string, string> = { proved: "✅ proved", evidenced: "🟡 evidenced", violated: "❌ violated", vacuous: "⚠️ vacuous", weak: "⚠️ weak", "not-run": "⏸ not run" };

/** Markdown receipt: the feature diff, proofs gained and replaced, regressions. */
/** How each forward intent is covered: proved formally, evidenced, or beyond proof, with the reason when not formal. */
export function formalCoverage(p: Proposal, run: ProposalRun): { formal: string[]; evidenced: { intent: string; reason: string }[]; beyond: { intent: string; reason: string }[] } {
  const out = { formal: [] as string[], evidenced: [] as { intent: string; reason: string }[], beyond: [] as { intent: string; reason: string }[] };
  for (const it of forwardIntents(p)) {
    const proofs = p.proofs.filter((x) => x.intent === it.id);
    const outcomes = run.outcomes.filter((x) => x.role === "proposal" && x.intent === it.id);
    if (!proofs.length) {
      out.beyond.push({ intent: it.id, reason: it.beyondProofReason ?? (it.provability === "beyond-proof" ? "unstated" : "no proof derived") });
      continue;
    }
    const informal = outcomes.filter((x) => x.verdict !== "proved");
    if (!informal.length && outcomes.length === proofs.length) out.formal.push(it.id);
    else out.evidenced.push({ intent: it.id, reason: informal.map((x) => `${x.proof}: ${x.note ?? informalReason(proofs.find((pr) => pr.id === x.proof)?.check.kind, x.verdict)}`).join("; ") || "not every proof ran" });
  }
  return out;
}

/** Why a proof that passed is not formal, when its outcome carries no note of its own. */
function informalReason(kind: ProofCheck["kind"] | undefined, verdict: string): string {
  if (verdict !== "evidenced") return verdict;
  if (kind === "scenario" || kind === "driven") return "a scenario: empirical evidence";
  if (kind === "property") return "a property with no model: action sequences only";
  return "sampled: the domain is too large to enumerate";
}

function coverageSection(p: Proposal, run: ProposalRun): string[] {
  const c = formalCoverage(p, run);
  const L = ["## Formal coverage", "", `${c.formal.length} intent(s) proved formally, ${c.evidenced.length} evidenced, ${c.beyond.length} beyond proof.`, ""];
  for (const e of c.evidenced) L.push(`- ${e.intent} evidenced: ${e.reason}`);
  for (const b of c.beyond) L.push(`- ${b.intent} beyond proof: ${b.reason}`);
  if (c.evidenced.length || c.beyond.length) L.push("");
  return L;
}

function featureMapSection(p: Proposal, features: Feature[]): string[] {
  const after = features.map((u) => {
    const c = p.features.find((x) => x.feature === u.id && x.change === "modify");
    return c ? { ...u, surfaces: c.surfaces, dependsOn: c.dependsOn } : u;
  });
  const added = p.features.filter((c) => c.change === "add").map((c) => ({ id: c.feature, slug: c.slug, name: c.name, surfaces: c.surfaces, dependsOn: c.dependsOn }));
  const removed = p.features.filter((c) => c.change === "remove").map((c) => c.feature);
  if (![...after, ...added].some((u) => u.surfaces?.length || u.dependsOn?.length)) return [];
  const L = ["## Feature map", ""];
  try {
    const map = featureMap([...after, ...added], removed);
    const changed = p.features.map((c) => c.feature);
    const affected = affectedBy(map, changed);
    L.push(affected.length ? `Affected: ${affected.join(", ")} (their proofs and snapshots run again with this proposal's).` : "No other feature depends on the ones this proposal changes.", "");
    for (const f of map.features.filter((x) => changed.includes(x.id) || affected.includes(x.id)))
      L.push(`- ${f.id} ${f.name}: ${f.surfaces.map((s) => `${s.kind} \`${s.locator}\``).join(", ") || "no surface"}${f.dependsOn.length ? `; depends on ${f.dependsOn.join(", ")}` : ""}`);
  } catch (e) {
    L.push(`The map is invalid: ${(e as Error).message}`);
  }
  L.push("");
  return L;
}

function evidenceSections(p: Proposal): string[] {
  const L: string[] = [];
  for (const [name, mermaid] of Object.entries(p.statecharts ?? {}).sort(([a], [b]) => a.localeCompare(b))) L.push(`## State machine: ${name}`, "", "```mermaid", mermaid.trimEnd(), "```", "");
  if (p.snapshots?.length) {
    L.push("## Snapshots", "");
    for (const s of p.snapshots) L.push(`- ${s.side} ${s.kind} \`${s.path}\` sha256:${s.sha256}`);
    for (const c of p.comparisons ?? []) {
      const what = c.kind === "screen" ? `${((c.pixelShare ?? 0) * 100).toFixed(2)}% of pixels changed` : c.kind === "examples" ? `${c.changedRows?.length ?? 0} row(s) changed` : `${c.diff?.length ?? 0} field change(s)${c.breaking ? ", breaking" : ""}`;
      L.push(`- ${c.intent}${c.feature ? ` ${c.feature}` : ""} ${c.kind} ${c.name}: ${what}`);
      for (const d of c.diff ?? []) L.push(`  - ${d.change} \`${d.path}\`${d.before ? ` ${d.before}` : ""}${d.after ? ` → ${d.after}` : ""}${d.breaking ? " (breaking)" : ""}`);
    }
    L.push("");
  }
  if (p.unexpected?.length) {
    L.push("## Unexpected changes", "");
    for (const u of p.unexpected) L.push(`- **${u.id}** (${u.intent}) \`${JSON.stringify(u.input)}\`: \`${JSON.stringify(u.before ?? null)}\` → \`${JSON.stringify(u.after ?? null)}\` · ${u.acceptedBy.length ? `accepted by ${u.acceptedBy.join(", ")}` : "not accepted"}`);
    L.push("");
  }
  if (p.signoffs?.length || judgmentIntents(p).length) {
    L.push("## Sign-offs", "");
    for (const i of judgmentIntents(p)) {
      const by = (p.signoffs ?? []).filter((s) => s.intent === i);
      L.push(`- ${i}: ${by.length ? by.map((s) => `${s.verdict} by ${s.by}${s.note ? ` (${s.note})` : ""}`).join("; ") : "waiting"}`);
    }
    L.push("");
  }
  return L;
}

/** The receipt's lines on the revision the proofs ran on and the pull requests, in stack order. */
function receiptLifecycle(p: Proposal): string[] {
  const n = p.revisions?.at(-1)?.n ?? 0;
  const prs = p.pullRequests ?? [];
  return [`Revision: **${n}**`, ...(prs.length ? [`Pull requests: ${prs.map((x, i) => `${i + 1}. ${x.url} (${x.state})`).join(" · ")}`] : []), ""];
}

export function renderProposalReceipt(p: Proposal, features: Feature[], models: Record<string, Model | MachineModel> = {}): string {
  const L: string[] = [`# Receipt: ${p.id} ${p.name}`, "", `Status: **${p.status}** · submitted by ${p.submittedBy} · baseline \`${p.baseline}\`${p.hash ? ` · approval \`${p.hash}\`` : ""}`, "", ...receiptLifecycle(p), p.description, ""];
  if (p.appliedWith) L.push(...appliedWithLines(p.appliedWith), "");
  const run = p.lastRun;
  const all = [...p.proofs, ...features.flatMap((u) => u.proofs)];
  L.push("## Features", "");
  for (const c of p.features) {
    const its = p.intents.filter((i) => c.intents.includes(i.id));
    const live = its.filter((i) => i.status !== "rejected");
    L.push(`### ${c.change === "add" ? "➕" : c.change === "remove" ? "➖" : "✏️"} ${c.feature} ${c.name} (${c.change}${live.length ? "" : ", every intent rejected"})`, "");
    if (c.before) L.push(`- Before: ${c.before}`);
    if (c.after && c.change !== "remove") L.push(`- After: ${c.after}`);
    for (const i of its) {
      L.push(`- **${i.id}** \`${i.status}\` ${i.description}`);
      for (const r of affectOf(i, c.feature)?.replaces ?? []) {
        const old = all.find((x) => x.id === r.proof);
        const by = p.proofs.filter((x) => x.replaces?.includes(r.proof)).map((x) => x.id);
        L.push(`  - replaces ${r.proof}${old ? ` (${old.description})` : ""}: ${r.reason}${by.length ? `; now guarded by ${by.join(", ")}` : ""}`);
      }
    }
    const gained = p.proofs.filter((x) => x.feature === c.feature);
    if (gained.length) L.push(`- Gains: ${gained.map((x) => x.id).join(", ")}`);
    L.push("");
  }
  if (p.proofs.length) {
    L.push("## Proofs", "");
    for (const pr of p.proofs) {
      const r = run?.outcomes.find((x) => x.proof === pr.id);
      L.push(`- **${pr.id}** ${r ? VERDICT_MARK[r.verdict] : pr.status} — ${pr.description} (${pr.intent}, ${pr.model}/${pr.subject})${r?.reusedFrom ? `, reused from the run of ${r.reusedFrom}` : ""}`, "", "  ```", ...renderProof(pr, models[pr.model]).text.split("\n").map((x) => `  ${x}`), "  ```", "");
      if (r?.counterexample) L.push(`  - Counterexample: \`${JSON.stringify(r.counterexample.input)}\` → \`${JSON.stringify(r.counterexample.output)}\``);
      if (r?.note) L.push(`  - Note: ${r.note}`);
    }
    L.push("");
  }
  if (run) {
    const reg = run.outcomes.filter((x) => x.role === "regression");
    L.push("## Regression", "", `${reg.length} feature proof(s) ran; ${run.regressions.length} failed.${run.enginesAgree !== undefined ? ` Engines agree: ${run.enginesAgree ? "yes" : "NO"}.` : ""}`, "");
    for (const id of run.regressions) {
      const r = run.outcomes.find((x) => x.proof === id)!;
      if (r.verdict === "not-run") continue;
      L.push(`- ❌ **${id}** (${r.feature})${r.counterexample ? `: \`${JSON.stringify(r.counterexample.input)}\` → \`${JSON.stringify(r.counterexample.output)}\`` : r.note ? `: ${r.note}` : ""}`);
    }
    for (const id of run.replacedStillPass) L.push(`- ⚠️ **${id}** is superseded but still passes: the behavior it guarded may not have changed.`);
    for (const x of reusedOf(reg)) L.push(`- **${x.proof}** reused from the run of ${x.at}`);
    if (run.unproved.length) L.push(`- Unproved features (no proofs yet): ${run.unproved.join(", ")}`);
    L.push("");
    const notRun = run.outcomes.filter((x) => x.role !== "superseded" && x.verdict === "not-run");
    if (notRun.length) {
      L.push("## Not run on this machine", "", "These proofs could not run here. They are neither proved nor evidenced.", "");
      for (const r of notRun) {
        const w = p.waivers?.find((x) => x.proof === r.proof);
        L.push(`- ⏸ **${r.proof}** (${r.feature})${r.note ? `: ${r.note}` : ""}${w ? ` · not run here, waived by ${w.by}: ${w.reason}` : ""}`);
      }
      L.push("");
    }
  }
  // Counted on a passing run: a failing one has no coverage to report yet.
  if (run?.ok) L.push(...coverageSection(p, run));
  L.push(...featureMapSection(p, features));
  L.push(...evidenceSections(p));
  if (p.decisions.length) {
    L.push("## Decisions", "");
    for (const d of p.decisions) L.push(`- **${d.id}** ${d.question} → ${d.chosen !== undefined ? `${d.options[d.chosen]!.label}${d.answeredBy ? ` (${d.answeredBy})` : ""}` : "unanswered"}`);
    L.push("");
  }
  if (p.notPromised.length) L.push("## Not promised", "", ...p.notPromised.map((n) => `- ${n}`), "");
  return L.join("\n");
}
