/**
 * The workspace on disk, in Node: `.lastro/`, `docs/` and `.lastro.yaml`, the review app's API, the scan of a
 * repository. Each function runs the `lastro` program this package ships, which does the work.
 */
import { dirname, join } from "node:path";
import { fromBase64, toBase64 } from "./bundle.js";
import type { RepoDigest } from "./bootstrap.js";
import { CONFIG_FILE, type EnforcementLevel, type PluginOptions, type ProjectConfig } from "./config.js";
import type { DemonstrationSet, DemonstrationSetup } from "./demonstrate.js";
import type { SurfaceKind } from "./features.js";
import type { LanguageChoice, ShippedLanguage } from "./language.js";
import type { MachineModel } from "./machine.js";
import { call } from "./engine.js";
import { runProofs, type DriveRunner, type Feature, type ItemKind, type ProofOutcome, type Proposal, type ProposalPolicy, type ProposalRun, type ProposalStage } from "./proposal.js";
import type { SnapshotSide } from "./snapshots.js";
import { native } from "./tools.js";
import type { Model, Subject } from "./types.js";
import type { VerifyOptions } from "./verify/engine.js";

export interface SubjectRef {
  /** Module path, relative to the folder that holds the workspace. */
  module: string;
  /** Export name (default "default"). */
  export?: string;
  /** The files the subject depends on, as path patterns relative to the repository's root: while they do not change, a passed result is reused. */
  sources?: string[];
  /** Runs alone, with no other subject at the same time. */
  exclusive?: boolean;
  /** A JSON file with a list of inputs, the cases of your tests, checked before the samples; relative like `module`. */
  cases?: string;
  /** Checks the cases and nothing else: evidenced at most, never proved. */
  onlyCases?: boolean;
}

export interface WorkspaceConfig {
  models: Record<string, Model | MachineModel>;
  subjects: Record<string, SubjectRef>;
  /** How many pairs of model and subject run at once (`proofs.jobs`). */
  jobs?: number;
  review: ProposalPolicy;
  /** How the application is driven through its surfaces . */
  drivers?: DriverConfig;
  /** The project's language as a BCP 47 tag (en-US when unset). See language.ts. */
  language?: string;
  /** The versioned documentation folder, relative to the folder that holds the workspace (default "docs"). */
  docs?: string;
  /** Demonstrations (P-025): the folder of the repository's guides, relative to its root (default docs/demonstrations). */
  demonstrations?: { guides?: string };
  /** How the proofs' results decide whether a change is accepted (proofs.enforcement, default required). */
  enforcement: EnforcementLevel;
  /** The plugin's options (the `plugin` key); the plugin acts only when it is there. */
  plugin?: PluginOptions;
}

/** One line of `<slug>.runs.jsonl`: a prove run, when it happened and on which commit. */
export interface RunRecord extends ProposalRun {
  /** 1-based, in the order the runs happened. */
  run: number;
  /** ISO time. */
  at: string;
  /** git HEAD of the workspace's repository, when there is one. */
  commit?: string;
  /** True when the tree had uncommitted changes. */
  dirty?: boolean;
}

/** One line of `<slug>.stages.jsonl`: the proposal entered a stage (P-017). */
export interface StageRecord extends ProposalStage {
  /** ISO time. */
  at: string;
  /** True when it came back from a later stage (intents sent back to review). */
  back?: boolean;
}

type Local = { path: string; bytes: Uint8Array };
type Named = { slug: string };

/** An item that got another number because main has its old one for another item. */
export interface Renumbered {
  kind: ItemKind;
  slug: string;
  from: string;
  to: string;
}

/** The workspace at `dir`, a `.lastro` folder. Every method reads or writes the files as they are now. */
export function openWorkspace(dir: string) {
  const on = <T>(method: string, ...args: unknown[]) => native<T>("workspace", dir, method, ...args);
  const root = dirname(dir);
  const doc = (...parts: string[]) => join(on<{ docs: string }>("paths").docs, ...parts);
  return {
    dir,
    /** The folder module paths in the config are relative to. */
    root,
    /** The project's configuration file, `.lastro.yaml` at the root. */
    configPath: join(root, CONFIG_FILE),
    file: (...parts: string[]) => join(dir, ...parts),
    /** A path inside the versioned docs folder. */
    doc,
    exists: () => on<boolean>("exists"),
    /** .lastro.yaml as read and validated, without defaults. */
    project: () => on<ProjectConfig>("project"),
    /** The warnings .lastro.yaml gives (each unknown key); none when it is missing or invalid. */
    configWarnings: () => on<string[]>("warnings"),
    config: () => on<WorkspaceConfig>("config"),
    /** The models, one per file in docs/models/M-<name>.json. */
    models: () => on<Record<string, Model | MachineModel>>("models"),
    /** The subjects, one per file in docs/subjects/S-<name>.json. */
    subjects: () => on<Record<string, SubjectRef>>("subjects"),
    /** Write the models and subjects, deleting the files of the ones that are gone. .lastro.yaml is never touched. */
    writeConfig: (c: Pick<WorkspaceConfig, "models" | "subjects">) => on<void>("writeConfig", c),
    writeYaml: (text: string) => on<void>("writeYaml", text),
    /** Set one key of .lastro.yaml (creating the file), keeping comments and every other line. */
    setConfigKey: (path: [string] | [string, string], value: string | number | boolean) => on<void>("setConfigKey", path.join("."), value),
    /** The project's language and what it gives (en-US when there is no workspace or no setting). */
    language: () => on<LanguageChoice>("language"),
    setLanguage: (tag: string) => on<LanguageChoice>("setLanguage", tag),
    /** Start the docs folder (an empty feature map) and keep the whole workspace folder out of git, once. */
    initDocs: () => on<void>("initDocs"),
    /** The folder of a feature: `docs/features/<slug>/`. */
    featureDir: (u: { slug: string }) => doc("features", u.slug),
    /** The features, each with its proofs and its surfaces and dependencies from the map. */
    features: () => on<Feature[]>("features"),
    /** A new feature and its new proofs get their ids here. */
    writeFeature: (u: Feature) => on<void>("writeFeature", u),
    removeFeature: (u: { slug: string }) => on<void>("removeFeature", u),
    /** Replace a feature's demonstrations/ with these files (the after of the proposal that changed it). */
    writeDemonstrations: (u: { slug: string }, files: string[]) => on<void>("writeDemonstrations", u, files),
    /** The folder of the demonstration guides, relative to the repository root. */
    guidesFolder: () => on<string>("guidesFolder"),
    /** The demonstration guides, `<guides folder>/D-<kind>.md`, by kind. */
    guides: () => on<Record<string, string>>("guides"),
    proposals: () => on<Proposal[]>("proposals"),
    /** A proposal by id (`P12`) or slug; without one, the latest that is not applied or closed. */
    proposal: (ref?: string) => on<Proposal>("proposal", ref),
    /** A proposal's local file (`.lastro/proposals/<slug><ext>`); its prose, `.md`, is the versioned `docs/proposals/<slug>.md`. */
    proposalPath: (p: Named, ext = ".json") => (ext === ".md" ? doc("proposals", `${p.slug}.md`) : join(dir, "proposals", `${p.slug}${ext}`)),
    /** Write a proposal and its document, and log its stage when the stage changed. Gives it as written, with its id. */
    writeProposal: (p: Proposal) => on<Proposal>("writeProposal", p),
    /** Give the next free number to what has a number that main gave to another item, and say what changed. */
    settleNumbers: () => on<Renumbered[]>("settleNumbers"),
    /** A proposal's local files (record, logs, summary, snapshots), by their path inside the workspace folder. */
    proposalFiles: (p: Named): Local[] => on<{ path: string; base64: string }[]>("proposalFiles", p).map((f) => ({ path: f.path, bytes: fromBase64(f.base64) })),
    /** Replace a proposal's local files with these, then write its document again. */
    replaceProposalFiles: (p: Proposal, files: Local[]) => on<void>("replaceProposalFiles", p, files.map((f) => ({ path: f.path, base64: toBase64(f.bytes) }))),
    /** Every stage a proposal entered since its stages were logged, oldest first. */
    stages: (p: Named) => on<StageRecord[]>("stages", p),
    /** Every prove run of a proposal, oldest first. */
    runs: (p: Named) => on<RunRecord[]>("runs", p),
    /** Append a prove run, stamped with the time and the git commit. Timestamps live only here, never in hashed files. */
    appendRun: (p: Named, run: ProposalRun) => on<RunRecord>("appendRun", p, run),
    /** A proposal's demonstrations (none yet: an empty set). */
    demonstrationSet: (p: Named) => on<DemonstrationSet>("demonstrationSet", p),
    writeDemonstrationSet: (p: Named, set: DemonstrationSet) => on<void>("writeDemonstrationSet", p, set),
    /** The repository's demonstration tools and their status. */
    demonstrationSetup: () => on<DemonstrationSetup>("demonstrationSetup"),
    writeDemonstrationSetup: (setup: DemonstrationSetup) => on<void>("writeDemonstrationSetup", setup),
  };
}

export type Workspace = ReturnType<typeof openWorkspace>;

/** The stage to log when a proposal is written: one for a new proposal and one for each change of stage. */
export const stageRecord = (before: Proposal | undefined, after: Proposal, at: string) => native<StageRecord | undefined>("stageRecord", before, after, at);

// .lastro.yaml ------------------------------------------------------------------------------------------------------

/** The configuration as read and validated, without defaults, and one warning for each unknown key. */
export const readProjectConfig = (text: string) => native<{ config: ProjectConfig; warnings: string[] }>("readConfig", text);

/** The file with one key set, keeping comments and every other line. */
export const setYamlKey = (text: string, path: [string] | [string, string], value: string | number | boolean) => native<string>("setConfig", text, path.join("."), value);

/** The file `lastro init` writes in a new project. */
export const initialYaml = (o: { language: string; approvals: number; submitterCanApprove: boolean }) => native<string>("initialConfig", o);

// Running -----------------------------------------------------------------------------------------------------------

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

export type SurfaceDriver =
  | { webdriver: string; capabilities?: Record<string, Json>; baseUrl?: string }
  | { appium: string; capabilities?: Record<string, Json> }
  | { baseUrl: string; headers?: Record<string, string> }
  | { process: true; cwd?: string }
  | { jsonlines: string; cwd?: string };

export interface DriverConfig {
  screen?: SurfaceDriver;
  /** Falls back to `screen`. */
  route?: SurfaceDriver;
  api?: SurfaceDriver;
  command?: SurfaceDriver;
  /** Per action, in milliseconds. Default 30,000. */
  timeoutMs?: number;
  /** A command that prints the structure of the application's data as JSON: { "tables": {...} } or a JSON Schema. */
  data?: { command: string; cwd?: string };
}

/** Runs driven scenarios and properties through the application's surfaces, for `RunOptions.drive`. */
export const driveRunner = (ws: Pick<Workspace, "dir">, drivers: DriverConfig | undefined): DriveRunner => ({ run: async (proof) => native("drive", proof, drivers ?? {}, ws.dir) });

/** A proof checked in a test of the application did not pass. The message has the counterexample, or why it did not run. */
export class ProofError extends Error {
  override name = "ProofError";
  constructor(message: string, readonly outcomes: ProofOutcome[]) {
    super(message);
  }
}

/**
 * Checks a proof (`PRF412` or its slug), or every proof of a feature (`F81` or its slug), against `code`, in a test of any
 * framework. Rejects with a `ProofError` unless each one is proved or evidenced. No file of the workspace changes.
 */
export async function checkProof(id: string, code: Subject, opts: Omit<VerifyOptions, "subject" | "traces"> & {
  /** The workspace (`.lastro`). Default: the one of the nearest folder above with a `.lastro.yaml`. */
  dir?: string;
} = {}): Promise<ProofOutcome[]> {
  const { dir, ...verify } = opts;
  const asked = native<{ proofs: Parameters<typeof runProofs>[0]; models: Record<string, Model>; machines: Record<string, MachineModel>; drivers?: DriverConfig; dir: string }>("proofsAsked", id, dir ?? "");
  const subjects = Object.fromEntries(asked.proofs.map((x) => [x.proof.subject, code]));
  const { outcomes } = await runProofs(asked.proofs, { models: { ...asked.models, ...asked.machines }, subjects, verify, drive: driveRunner(asked, asked.drivers) });
  const failure = call<string>("proofFailure", outcomes);
  if (failure) throw new ProofError(failure, outcomes);
  return outcomes;
}

/** The proposal with the snapshots of one side taken on the code as it is now, with the workspace's models, subjects and drivers. */
export const takeSnapshots = (ws: Pick<Workspace, "dir">, p: Proposal, side: SnapshotSide) => native<Proposal>("takeSnapshots", ws.dir, p, side);

/** How many pairs run at once: the `--jobs` flag, else `proofs.jobs`, else half the cores. */
export const resolveJobs = (flag?: string, configured?: number) => native<number>("resolveJobs", flag, configured);

/** The repository's files a subject's `sources` pattern names. */
export const filesMatching = (root: string, pattern: string) => native<string[]>("filesMatching", root, pattern);

export interface ScanOptions {
  /** Only these path prefixes (folders or files), relative to the root. Default: the whole repository. */
  scope?: string[];
  /** Newest commits to read (default 400). 0 skips the history. */
  maxCommits?: number;
  /** Only commits after this date (anything `git log --since` accepts). */
  since?: string;
  /** Files to list (default 5000); the digest says when it was cut. */
  maxFiles?: number;
}

/** The digest of a repository: files, symbols, tests, manifests and commits. */
export const scanRepo = (root: string, opts: ScanOptions = {}) => native<RepoDigest>("scanRepo", root, opts);

/** Source text for the survey, within a budget of characters. */
export const excerptsOf = (root: string, digest: RepoDigest, budget?: number) => native<{ path: string; text: string; truncated: boolean }[]>("excerptsOf", root, digest, budget);

// Sharing -----------------------------------------------------------------------------------------------------------

export interface ShareLink {
  url: string;
  /** No outside address is configured: the link opens only on the computer that runs the review app. */
  onlyThisComputer: boolean;
}

export interface ShareDocument {
  /** The Markdown document, relative to the repository root. */
  document: string;
  /** The images and videos it uses, relative to the repository root: the drawn ones, and the original files. */
  files: string[];
  /** Why any drawn image is missing. */
  note?: string;
}

/** The address a document's links start from: `outside` when this machine has one, else the review app's own on this computer. */
export const shareBase = (local: string, outside: string | undefined = process.env.LASTRO_REVIEW_URL) => native<ShareLink>("shareBase", local, outside);

/** Write the proposal's document to publish, `.lastro/share/<P>/`, without drawn images; `lastro share` draws them. */
export const shareDocument = (ws: Pick<Workspace, "dir">, p: Proposal, base: ShareLink, why?: string) => native<ShareDocument>("shareDocument", ws.dir, p, base, why);

/** The proposal with the address of its published document. */
export const recordDocument = (p: Proposal, url: string) => native<Proposal>("recordDocument", p, url);

/** The Chrome, Edge or Chromium that draws a document's images. */
export const findBrowser = () => native<string | undefined>("findBrowser");

// Review ------------------------------------------------------------------------------------------------------------

export type ReviewerSource = "env" | "github" | "git" | "none";

export interface FoundReviewer {
  /** The reviewer's name: the GitHub login, git's user.name or LASTRO_REVIEWER; "" when none was found. */
  reviewer: string;
  /** The reviewer's picture: the GitHub avatar's address, or "" (the app draws the name's initials). */
  avatar: string;
  /** Where the name came from: "env" (LASTRO_REVIEWER), "github", "git" or "none". */
  source: ReviewerSource;
}

/** What `findReviewer` looks at. Tests pass their own environment and commands. */

/** The file Windows runs for `cmd`: the first folder of PATH that holds it with an extension of PATHEXT. "" when there is none. */
export const findOnWindowsPath = (cmd: string, env: Record<string, string | undefined> = process.env) => native<string>("findOnWindowsPath", cmd, env);

/** Who reviews on this machine: the GitHub CLI's account, else git's user.name (LASTRO_REVIEWER for tests and CI). */
export const findReviewer = () => native<FoundReviewer>("findReviewer");

/** One AI step of a proposal, as the handoff files keep it: the request and, once written, the answer. */
export interface HandoffTurn {
  /** The handoff id: `<step>-<hash of the request>`. */
  id: string;
  step: string;
  system: string;
  user: string;
  answer?: unknown;
  /** When this machine wrote the request (its file's time): the Conversation dates the AI step with it. */
  at?: string;
}

/** What the app loads from the workspace. */
export interface WorkspaceSnapshot {
  /** The `.lastro/` folder the server reads and writes. */
  dir: string;
  /** The reviewer (see findReviewer): the GitHub CLI's account, else git's user.name (LASTRO_REVIEWER for tests and CI). */
  reviewer: string;
  /** The reviewer's GitHub avatar, or "" (the app draws the name's initials). */
  reviewerAvatar: string;
  /** Where the reviewer's name came from: "env", "github", "git" or "none". */
  reviewerSource: ReviewerSource;
  /** How "recombine" reaches the LLM: Claude (ANTHROPIC_API_KEY set) or a handoff file an agent answers. */
  llm: "anthropic" | "handoff";
  features: Feature[];
  /** The models in docs/models, by name. */
  models: Record<string, Model>;
  proposals: Proposal[];
  /** Each proposal's AI steps, from this machine's LLM handoff files; absent for a proposal run elsewhere. */
  transcripts: Record<string, HandoffTurn[]>;
  /** Each proposal's proof-run history (`<slug>.runs.jsonl`), oldest first. */
  runs: Record<string, RunRecord[]>;
  /** Each proposal's stage log (`<slug>.stages.jsonl`), oldest first: when it entered each stage (P-017). */
  stages: Record<string, StageRecord[]>;
  /** Each proposal's demonstrations (`lastro demonstrate`), when it has any. */
  demonstrations: Record<string, DemonstrationSet>;
  /** The repository's demonstration tools and their status (`.lastro/demonstrations/setup.json`). */
  demonstrationSetup: DemonstrationSetup;
  /** The folder of the repository's demonstration guides, relative to its root (P-025; .lastro.yaml demonstrations.guides). */
  guidesFolder: string;
  /** The project's language (.lastro.yaml `language`), the language the app's texts use, and the shipped ones. */
  language: WorkspaceLanguage;
  /** Whether the agent hears about the review of each proposal. */
  wake: Record<string, WakeState>;
}

/** waiting: a conversation stopped and the next review action wakes it; told: it was told at `at` and works; none: nobody waits. */
export interface WakeState {
  state: "waiting" | "told" | "none";
  at?: string;
}

export interface WorkspaceLanguage extends LanguageChoice {
  shipped: { tag: ShippedLanguage; name: string }[];
}

/** One review action, applied by the SDK's ProposalReview on the server. */
export type ReviewAction =
  | { type: "approve"; intent: string }
  /** Several intents in one write: if one is refused, none is approved. */
  | { type: "approve"; intents: string[] }
  | { type: "amend"; intent: string; description: string; note?: string; kinds?: string[]; drop?: string[] }
  | { type: "reject"; intent: string; note: string }
  | { type: "answer"; decision: string; option: number }
  | { type: "comment"; on: string; text: string; kind?: "question" | "change" }
  | { type: "reply"; thread: string; text: string }
  | { type: "resolve"; thread: string }
  /** Correct the problem the proposal solves: at any stage, and no approval is lost. */
  | { type: "problem"; text: string }
  | { type: "rewrite"; feature: string; after: string }
  | { type: "recombine"; feature: string; instructions?: string }
  /** After the proof run: sign off an intent beyond proof (the after screenshots listed become references). */
  | { type: "signoff"; intent: string; references?: string[] }
  | { type: "request-changes"; intent: string; note: string }
  /** Accept an unexpected change (U1, U2...). */
  | { type: "accept"; change: string }
  /** Waive a regression that could not run on this machine (not-run in the last run), with a reason. */
  | { type: "waive"; proof: string; reason: string };

export interface ReviewResult {
  proposal: Proposal;
  note?: string;
}

/** A request the review API refused, with its HTTP status. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** The API behind the review app (`lastro ui`), without a server. */
export function createReviewApi(dir: string, opts: { reviewer?: FoundReviewer } = {}) {
  const reviewer = opts.reviewer ?? findReviewer();
  const ask = <T>(method: string, path: string, body?: unknown, who = reviewer): T => {
    const r = native<{ status: number; body: { error?: string } }>("reviewApi", dir, who, method, path, body);
    const { error, ...extra } = r.body;
    if (r.status !== 200) throw new ApiError(r.status, error ?? "", extra);
    return r.body as T;
  };
  return {
    snapshot: () => ask<WorkspaceSnapshot>("GET", "/api/workspace"),
    setLanguage: (language: string) => ask<WorkspaceLanguage>("PUT", "/api/language", { language }),
    review: async (ref: string, name: string, action: ReviewAction, translated?: { from: string; to: string }) =>
      ask<ReviewResult>("POST", `/api/proposals/${encodeURIComponent(ref)}/review`, { action, translated }, { ...reviewer, reviewer: name }),
  };
}
