/**
 * Bootstrap: features and proofs for a repository that already exists.
 *
 *   repository ─scan─▶ DIGEST (files, tests, commits; deterministic, hashed)
 *              ─survey─▶ a BOOTSTRAP PROPOSAL: one intent per behavior the code shows today,
 *                        each grounded in files, tests and commits of the digest
 *              ─▶ review ─▶ derive ─▶ prove (against the code as it is) ─▶ apply
 *
 * The survey is the extract step reading code instead of prose: the LLM proposes,
 * people review. Nothing it says becomes a feature until a reviewer approves it,
 * a proof derived from it passes against today's code, and the proposal is applied.
 * A proof that fails here does not ask for a code change: it means the description
 * is wrong, or the code has a bug the team now has to decide about.
 *
 * Everything in this file is pure; scanning the disk and git lives in bootstrap/scan.ts.
 */
import { call } from "./engine.js";
import { warned } from "./proposal.js";
import { type Proposal, type ProposalPolicy, type Feature } from "./proposal.js";
import { type DecisionOption, type Model, type Provability } from "./types.js";
import type { MachineModel } from "./machine.js";

// ---------------------------------------------------------------------------
// The digest (written by bootstrap/scan.ts)
// ---------------------------------------------------------------------------

export interface RepoFile {
  path: string;
  role: "source" | "test" | "doc" | "config" | "other";
  language?: string;
  lines: number;
  /** Exported or public names, read with simple per-language patterns. */
  symbols: string[];
}

export interface RepoTest {
  /** "<file>::<test name>" */
  id: string;
  file: string;
  name: string;
}

export interface RepoCommit {
  sha: string;
  date: string;
  subject: string;
  body?: string;
  files: string[];
  moreFiles?: number;
}

export interface RepoManifest {
  path: string;
  kind: "npm" | "go" | "cargo" | "dotnet" | "python" | "unknown";
  name?: string;
  entries: string[];
  scripts: string[];
}

export interface RepoArea {
  path: string;
  files: number;
  lines: number;
  tests: number;
  commits: number;
}

export interface RepoDigest {
  lastro: "repo-digest/v1";
  /** The commit the digest was read at (null outside git). */
  head: string | null;
  scope: string[];
  totals: { files: number; commits: number };
  truncated: { files: boolean; commits: boolean };
  since?: string;
  manifests: RepoManifest[];
  areas: RepoArea[];
  files: RepoFile[];
  tests: RepoTest[];
  commits: RepoCommit[];
  hash: string;
}

export function digestHash(d: Omit<RepoDigest, "hash"> & { hash?: string }): string {
  return call("digestHash", d);
}

// ---------------------------------------------------------------------------
// What a bootstrap proposal adds to a proposal
// ---------------------------------------------------------------------------

/** Where a proposal came from. Absent on proposals written from prose before bootstrap existed. */
export interface ProposalOrigin {
  kind: "prose" | "bootstrap";
  /** bootstrap: the commit the repository was read at. */
  head?: string | null;
  /** bootstrap: the digest's hash. */
  digest?: string;
  /** bootstrap: the folders it covers (empty: the whole repository). */
  scope?: string[];
  /** bootstrap --surfaces: the proposal only adds surfaces and dependencies. */
  surfaces?: boolean;
}

/** Where in the repository a bootstrap intent was read: the reviewer checks these. */
export interface Grounds {
  files: string[];
  /** Test ids, "<file>::<test name>". */
  tests: string[];
  /** Full commit hashes. */
  commits: string[];
  confidence: "high" | "medium" | "low";
}

export interface SubjectDecl {
  /** Module path, relative to the folder that holds the workspace. */
  module: string;
  export?: string;
}

/** Models and subjects a proposal writes to docs/models and docs/subjects when it is applied. Reviewed with the intents. */
export interface ProposalSetup {
  models: Record<string, Model | MachineModel>;
  subjects: Record<string, SubjectDecl>;
}

// ---------------------------------------------------------------------------
// The survey step's answer, checked
// ---------------------------------------------------------------------------

export interface SurveyOut {
  name: string;
  slug: string;
  description: string;
  features: {
    slug: string;
    change: "add" | "modify";
    name: string;
    /** The complete current behavior, as the code implements it. */
    description: string;
    confidence: "high" | "medium" | "low";
    behaviors: {
      slug: string;
      name: string;
      description: string;
      provability: Provability;
      beyondProofReason: string;
      files: string[];
      tests: string[];
      commits: string[];
    }[];
  }[];
  decisions: { slug: string; name: string; question: string; options: DecisionOption[]; recommended: number; behaviors: string[] }[];
  notCovered: { path: string; reason: string }[];
  models: { name: string; json: string }[];
  subjects: { name: string; module: string; export: string; model: string }[];
}

export interface SurveyInput {
  /** The proposal's id; without one, `P-<slug>` from the survey's slug. */
  id?: string;
  digest: RepoDigest;
  submittedBy: string;
  features: Feature[];
  policy: ProposalPolicy;
  /** Models and subjects already declared in docs/models and docs/subjects. */
  config: { models: Record<string, Model | MachineModel>; subjects: Record<string, SubjectDecl> };
  /** Filled with one line per dropped view. */
  warnings?: string[];
}

/** Check a model's shape (the expressions in its defs are checked when proofs use them). */
export function modelProblems(where: string, m: unknown): string[] {
  return call("modelProblems", where, m);
}

/**
 * The bootstrap proposal's prose: a report of what the survey read, one section
 * per feature and one line per behavior. Generated, never edited: each intent's
 * quote is anchored in it, and its grounds are listed under it.
 */
export function renderSurveyReport(digest: RepoDigest, out: SurveyOut): string {
  return call("renderSurveyReport", digest, out);
}

/**
 * Build a bootstrap proposal from the survey's answer. Every behavior becomes an
 * intent that adds (or, for a feature with no proofs yet, modifies) one feature;
 * its grounds must name files, tests and commits of the digest. Throws
 * ProposalError with every problem found.
 */
export function proposalFromSurvey(input: SurveyInput, out: SurveyOut): Proposal {
  return warned(input.warnings, call("proposalFromSurvey", input, out));
}

export const isBootstrap = (p: Proposal) => p.origin?.kind === "bootstrap";

/** Models and subjects for derive and prove: the config's plus the ones the proposal brings. */
export function setupOf(p: Proposal, config: { models: Record<string, Model | MachineModel>; subjects: Record<string, SubjectDecl> }): { models: Record<string, Model | MachineModel>; subjects: Record<string, SubjectDecl> } {
  return { models: { ...config.models, ...(p.setup?.models ?? {}) }, subjects: { ...config.subjects, ...(p.setup?.subjects ?? {}) } };
}

/** What a failing proof means in a bootstrap: the code is the reference, so the description or the proof is what is in doubt. */
export const BOOTSTRAP_FEEDBACK_NOTE =
  "This is a bootstrap proposal: the proofs describe the code as it is today, so do not change the code to make them pass. A failing proof means the feature or the proof misreads the code (amend the intent and derive again), or the code has a bug the team must decide about (reject the intent, or keep it and open a proposal that fixes the code).";

/** The digest's areas, largest first: how a large repository can split its bootstrap into one proposal per area. */
export function suggestScopes(digest: RepoDigest): string[] {
  return call("suggestScopes", digest);
}
