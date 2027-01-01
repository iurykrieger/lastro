/**
 * Demonstrations (P-024, decision D1 "Agent handoff now"): pictures, recordings, diagrams and tables that show a
 * reviewer each intent's behavior before and after. Lastro does not build them and adds no AI step of its own: like
 * the handoff of its two AI steps, `lastro demonstrate` writes a request for the calling agent, which builds the
 * evidence with whatever the repository offers (reading the code, starting the app, a browser driver...) and answers
 * with what it built and every step it tried. Lastro checks the answer and keeps it under `.lastro/`:
 *
 *   .lastro/proposals/<slug>.demonstrations.json   the proposal's demonstrations and the steps tried
 *   .lastro/demonstrations/setup.json                   the repository's demonstration tools and their status
 *   .lastro/demonstrations/<P>/...                      the files the agent built (screenshots, recordings, text)
 */
import { call } from "./engine.js";
import { requestOf } from "./llm/llm.js";
import type { AskJson } from "./llm/llm.js";
import { type Proposal } from "./proposal.js";
import { DEFAULT_GUIDES_FOLDER, type IntentKind } from "./kinds.js";

export const DEMONSTRATION_KINDS = ["screenshot", "recording", "flowchart", "sequence", "statechart", "data", "examples", "terminal", "api"] as const;
export type DemonstrationKind = (typeof DEMONSTRATION_KINDS)[number];
export const DEMONSTRATION_STATUSES = ["built", "failed", "skipped"] as const;
export type DemonstrationStatus = (typeof DEMONSTRATION_STATUSES)[number];
export const TOOL_STATUSES = ["ready", "missing", "unknown"] as const;

/** One step the agent tried while building a demonstration. `missing` names what it lacked ("" when it worked). */
export interface DemonstrationStep {
  step: string;
  ok: boolean;
  missing: string;
}

/** One example input whose output the change may alter. */
export interface ExampleRow {
  input: string;
  before: string;
  after: string;
  changed: boolean;
}

export interface Demonstration {
  /** The intent ("review-from-the-chat.I5"), or "" for the feature's global demonstration. */
  intent: string;
  /** The feature (its slug) it shows. */
  feature: string;
  kind: DemonstrationKind;
  title: string;
  status: DemonstrationStatus;
  /** What happens on each side, in one short sentence; missing in demonstrations built before the sentences. */
  captions?: { before: string; after: string };
  /** Files under .lastro/demonstrations/, relative to the folder that holds .lastro/. */
  before: string[];
  after: string[];
  /** Examples only: each input with its output before and after. */
  rows: ExampleRow[];
  /** Ids of the repository tools it used (see DemonstrationTool). */
  tools: string[];
  steps: DemonstrationStep[];
  /** A global demonstration built before one of its intents' demonstrations changed. */
  stale?: boolean;
}

export interface DemonstrationTool {
  id: string;
  name: string;
  status: (typeof TOOL_STATUSES)[number];
  note: string;
}

export interface DemonstrationSet {
  proposal: string;
  demonstrations: Demonstration[];
}

export interface DemonstrationSetup {
  tools: DemonstrationTool[];
}

export interface DemonstrateOut {
  demonstrations: Omit<Demonstration, "stale">[];
  tools: DemonstrationTool[];
}

export interface DemonstrateTarget {
  intent: string;
  feature: string;
  /** The other features the intent affects: its demonstrations are of the decision, one set for all of them. */
  also?: string[];
  /** The intent's kinds (P-025), when it has any. */
  kinds?: IntentKind[];
  /** The demonstrations its kinds require, when it has kinds. */
  required?: DemonstrationKind[];
}

/** The repository's guide for building one type of demonstration: `<guides folder>/D-<kind>.md`. */
export interface DemonstrationGuide {
  kind: DemonstrationKind;
  path: string;
  content: string;
  missing?: boolean;
}

/** The folder the agent writes a proposal's demonstration files to, relative to the repository root. */
export const demonstrationFolder = (p: { slug: string }) => `.lastro/demonstrations/${p.slug}`;

/**
 * What still needs demonstrating: each live intent with no demonstration yet (or those named in `only`, to try
 * them again), then each feature's global demonstration once every intent of the feature has a built one and the
 * global is missing or stale.
 */
export function demonstrateTargets(p: Proposal, set: DemonstrationSet, only?: string[]): DemonstrateTarget[] {
  return call("demonstrateTargets", p, set, only);
}

/**
 * The repository's guides for the demonstrations the targets require, one per type in DEMONSTRATION_KINDS order:
 * `<folder>/D-<kind>.md`, read through `read` (undefined when the file does not exist, which marks the guide missing).
 */
export function demonstrationGuides(targets: DemonstrateTarget[], folder: string, read: (path: string) => string | undefined): DemonstrationGuide[] {
  const guides = call<DemonstrationGuide[]>("demonstrationGuides", targets, folder);
  return call("demonstrationGuides", targets, folder, Object.fromEntries(guides.map((g) => [g.path, read(g.path)])));
}

export function demonstrateUserPrompt(p: Proposal, targets: DemonstrateTarget[], setup: DemonstrationSetup, task: "build" | "setup" = "build", guides: DemonstrationGuide[] = []): string {
  return requestOf("demonstrateAsk", p, targets, setup.tools, task, guides).user;
}

/** Check the agent's answer. Throws with every problem found. */
export function checkDemonstrations(p: Proposal, targets: DemonstrateTarget[], out: DemonstrateOut): DemonstrateOut {
  return call("checkDemonstrations", p, targets, out);
}

/** Merge an answer: it replaces the targets' demonstrations; a feature whose intents changed gets its global marked stale. */
export function mergeDemonstrations(set: DemonstrationSet, setup: DemonstrationSetup, targets: DemonstrateTarget[], out: DemonstrateOut): { set: DemonstrationSet; setup: DemonstrationSetup } {
  return call("mergeDemonstrations", set, setup, targets, out);
}

/** Mark the failed demonstrations of these intents as skipped: the reviewer reviews them without one. */
export function skipDemonstrations(p: Proposal, set: DemonstrationSet, intents: string[]): DemonstrationSet {
  return call("skipDemonstrations", p, set, intents);
}

/** One round of `demonstrate`: ask the agent for the targets and merge its answer. */
export async function demonstrate(
  ask: AskJson,
  p: Proposal,
  set: DemonstrationSet,
  setup: DemonstrationSetup,
  opts: { only?: string[]; task?: "build" | "setup"; guidesFolder?: string; readGuide?: (path: string) => string | undefined } = {},
) {
  const targets = demonstrateTargets(p, set, opts.only);
  if (!targets.length && opts.task !== "setup") return { targets, set, setup };
  const guides = demonstrationGuides(targets, opts.guidesFolder ?? DEFAULT_GUIDES_FOLDER, opts.readGuide ?? (() => undefined));
  const out = (await ask(requestOf("demonstrateAsk", p, targets, setup.tools, opts.task, guides))) as DemonstrateOut;
  return { targets, ...mergeDemonstrations(set, setup, targets, checkDemonstrations(p, targets, out)) };
}
