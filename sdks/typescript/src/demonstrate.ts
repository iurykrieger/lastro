/**
 * Demonstrations (P-024, decision D1 "Agent handoff now"): pictures, recordings, diagrams and tables that show a
 * reviewer each intent's behavior before and after. Lastro does not build them and adds no AI step of its own: like
 * the handoff of its two AI steps, `lastro demonstrate` writes a request for the calling agent, which builds the
 * evidence with whatever the repository offers (reading the code, starting the app, a browser driver...) and answers
 * with what it built and every step it tried. Lastro checks the answer and keeps it under `.lastro/`:
 *
 *   .lastro/proposals/<id>-<slug>.demonstrations.json   the proposal's demonstrations and the steps tried
 *   .lastro/demonstrations/setup.json                   the repository's demonstration tools and their status
 *   .lastro/demonstrations/<P>/...                      the files the agent built (screenshots, recordings, text)
 */
import type { AskJson } from "./llm/llm.js";
import { affectOf, type Proposal, type ProposalIntent } from "./proposal.js";
import { DEFAULT_GUIDES_FOLDER, requiredDemonstrations, type IntentKind } from "./kinds.js";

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
  /** The intent ("P-024.I-05"), or "" for the feature's global demonstration. */
  intent: string;
  /** The feature (feature id) it shows. */
  feature: string;
  kind: DemonstrationKind;
  title: string;
  status: DemonstrationStatus;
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

export const DEMONSTRATE_SYSTEM = `You build demonstrations for a proposal's intents, so that a reviewer sees each change before and after. You are the agent working in the repository; you build them with the repository's own means (reading the code, starting the application, a browser driver, a video encoder, a signed-in GitHub CLI, a staging address). You never change the application's code to build them.

For each target in <targets>, build one or more demonstrations of a kind that fits the intent:
- screenshot: a screen before and after (an intent that changes how a screen looks always has one); recording: a short video of a flow;
- flowchart, sequence, statechart: a Mermaid diagram (one .mmd file per side) of the flow, the exchange or the state machine;
- data: a JSON or CSV file per side; examples: inputs with their output before and after, in "rows" (mark "changed" when the output differs);
- terminal: the command's output per side, as text; api: the request and response contract per side.
A target may carry the intent's "kinds" and the demonstrations they make "required": answer every intent with a demonstration of each type in its "required" (built, or failed with the steps that show why), built as the repository's guide for that type in <guides> says; demonstrations of other types are still welcome. A guide marked "missing" does not exist yet.
A target with intent "" is a feature's global demonstration: one picture of the whole feature composed from all its intents (a walkthrough of the screens, a combined flow, the whole state machine).

Write every file under the folder named in <folder> and list it, relative to the repository root, in "before" and "after" (empty for a side that does not exist, such as "before" for a new feature). Record in "steps", in order, every step you tried, whether it worked, and what was missing when it did not. When a demonstration cannot be built, still answer it with status "failed", no files, and the steps that show why. Name in "tools" the ids of the repository tools each demonstration used or needed, and answer "tools" with every tool you checked: its id, name, status (ready, missing or unknown) and a note on how it is set up or what it lacks.`;

const STR = { type: "string" };
const STR_ARR = { type: "array", items: STR };
const obj = (props: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });

export const DEMONSTRATE_SCHEMA = obj({
  demonstrations: {
    type: "array",
    items: obj({
      intent: STR,
      feature: STR,
      kind: { type: "string", enum: [...DEMONSTRATION_KINDS] },
      title: STR,
      status: { type: "string", enum: [...DEMONSTRATION_STATUSES] },
      before: STR_ARR,
      after: STR_ARR,
      rows: { type: "array", items: obj({ input: STR, before: STR, after: STR, changed: { type: "boolean" } }) },
      tools: STR_ARR,
      steps: { type: "array", items: obj({ step: STR, ok: { type: "boolean" }, missing: STR }) },
    }),
  },
  tools: { type: "array", items: obj({ id: STR, name: STR, status: { type: "string", enum: [...TOOL_STATUSES] }, note: STR }) },
});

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
export const demonstrationFolder = (p: { id: string }) => `.lastro/demonstrations/${p.id}`;

const built = (set: DemonstrationSet, intent: string) => set.demonstrations.some((d) => d.intent === intent && d.status === "built");
/** Every demonstration the intent's kinds require is built (and, as for any intent, at least one is). */
const ready = (set: DemonstrationSet, i: { id: string; kinds?: string[] }) =>
  built(set, i.id) && requiredDemonstrations(i.kinds).every((k) => set.demonstrations.some((d) => d.intent === i.id && d.kind === k && d.status === "built"));
const target = (i: ProposalIntent): DemonstrateTarget => ({
  intent: i.id,
  feature: i.feature,
  ...(i.also ? { also: i.also.map((a) => a.feature) } : {}),
  ...(i.kinds?.length ? { kinds: [...i.kinds], required: requiredDemonstrations(i.kinds) } : {}),
});
const settled = (set: DemonstrationSet, intent: string) => set.demonstrations.some((d) => d.intent === intent);

/**
 * What still needs demonstrating: each live intent with no demonstration yet (or those named in `only`, to try
 * them again), then each feature's global demonstration once every intent of the feature has a built one and the
 * global is missing or stale.
 */
export function demonstrateTargets(p: Proposal, set: DemonstrationSet, only?: string[]): DemonstrateTarget[] {
  const live = p.intents.filter((i) => i.status !== "rejected");
  const ids = only?.map((x) => (x.includes(".") ? x : `${p.id}.${x}`));
  const intents = live.filter((i) => (ids ? ids.includes(i.id) : !settled(set, i.id))).map(target);
  if (ids) return intents;
  const globals = p.features
    .filter((c) => c.change !== "remove")
    .filter((c) => {
      const mine = live.filter((i) => affectOf(i, c.feature));
      if (!mine.length || !mine.every((i) => ready(set, i))) return false;
      const g = set.demonstrations.filter((d) => d.intent === "" && d.feature === c.feature);
      return !g.length || g.some((d) => d.stale);
    })
    .map((c) => ({ intent: "", feature: c.feature }));
  return [...intents, ...globals];
}

/**
 * The repository's guides for the demonstrations the targets require, one per type in DEMONSTRATION_KINDS order:
 * `<folder>/D-<kind>.md`, read through `read` (undefined when the file does not exist, which marks the guide missing).
 */
export function demonstrationGuides(targets: DemonstrateTarget[], folder: string, read: (path: string) => string | undefined): DemonstrationGuide[] {
  const want = new Set(targets.flatMap((t) => t.required ?? []));
  const dir = folder.replace(/\\/g, "/").replace(/\/+$/, "");
  return DEMONSTRATION_KINDS.filter((k) => want.has(k)).map((kind) => {
    const path = `${dir}/D-${kind}.md`;
    const content = read(path);
    return content === undefined ? { kind, path, content: "", missing: true } : { kind, path, content };
  });
}

export function demonstrateUserPrompt(p: Proposal, targets: DemonstrateTarget[], setup: DemonstrationSetup, task: "build" | "setup" = "build", guides: DemonstrationGuide[] = []): string {
  const cases = p.features.filter((c) => targets.some((t) => t.feature === c.feature || t.also?.includes(c.feature)));
  const missing = guides.filter((g) => g.missing);
  const setupTask = missing.length
    ? `Set up the repository's demonstration tools that are missing, write each guide marked missing in "guides" (${missing.map((g) => g.path).join(", ")}) with how this repository builds that type of demonstration, check each one, then build the targets.`
    : "Set up the repository's demonstration tools that are missing, check each one, then build the targets.";
  return JSON.stringify(
    {
      task: task === "setup" ? setupTask : "Build the targets.",
      proposal: { id: p.id, name: p.name },
      folder: demonstrationFolder(p),
      targets,
      features: cases.map((c) => ({ feature: c.feature, name: c.name, before: c.before ?? "", after: c.after })),
      intents: p.intents.filter((i) => targets.some((t) => t.intent === i.id || (t.intent === "" && affectOf(i, t.feature)))).map((i) => ({ id: i.id, feature: i.feature, ...(i.also ? { also: i.also.map((a) => a.feature) } : {}), change: i.change, name: i.name, description: i.description })),
      tools: setup.tools,
      ...(guides.length ? { guides } : {}),
    },
    null,
    2,
  );
}

/** Check the agent's answer. Throws with every problem found. */
export function checkDemonstrations(p: Proposal, targets: DemonstrateTarget[], out: DemonstrateOut): DemonstrateOut {
  const problems: string[] = [];
  const folder = demonstrationFolder(p) + "/";
  const ids = (x: string) => (x === "" || x.includes(".") ? x : `${p.id}.${x}`);
  const demos = (out.demonstrations ?? []).map((d) => ({ ...d, intent: ids(d.intent), rows: d.rows ?? [], tools: d.tools ?? [], before: d.before ?? [], after: d.after ?? [] }));
  demos.forEach((d, n) => {
    const at = `demonstrations[${n}]`;
    if (!targets.some((t) => t.intent === d.intent && t.feature === d.feature)) problems.push(`${at}: ${d.intent || "global"} on ${d.feature} is not a target`);
    if (!DEMONSTRATION_KINDS.includes(d.kind)) problems.push(`${at}: unknown kind "${d.kind}"`);
    if (!DEMONSTRATION_STATUSES.includes(d.status)) problems.push(`${at}: unknown status "${d.status}"`);
    for (const f of [...d.before, ...d.after]) if (!f.replace(/\\/g, "/").startsWith(folder) || f.split(/[\\/]/).includes("..")) problems.push(`${at}: ${f} is not under ${folder}`);
    if (d.status === "built" && !d.before.length && !d.after.length && !d.rows.length) problems.push(`${at}: built with no files and no rows`);
    if (d.status === "failed" && (d.before.length || d.after.length)) problems.push(`${at}: failed with files`);
    if (d.status === "failed" && !(d.steps ?? []).some((s) => !s.ok)) problems.push(`${at}: failed with no failing step`);
  });
  for (const t of targets) if (!demos.some((d) => d.intent === t.intent && d.feature === t.feature)) problems.push(`no demonstration for ${t.intent || `the global demonstration of ${t.feature}`}`);
  for (const t of targets)
    for (const kind of t.required ?? [])
      if (!demos.some((d) => d.intent === t.intent && d.feature === t.feature && d.kind === kind && (d.status === "built" || d.status === "failed")))
        problems.push(`${t.intent}: no ${kind} demonstration, which its kinds require`);
  if (problems.length) throw new Error(`Invalid demonstrations:\n - ${problems.join("\n - ")}`);
  return { demonstrations: demos.map((d) => ({ ...d, before: d.before.map((f) => f.replace(/\\/g, "/")), after: d.after.map((f) => f.replace(/\\/g, "/")) })), tools: out.tools ?? [] };
}

/** Merge an answer: it replaces the targets' demonstrations; a feature whose intents changed gets its global marked stale. */
export function mergeDemonstrations(set: DemonstrationSet, setup: DemonstrationSetup, targets: DemonstrateTarget[], out: DemonstrateOut): { set: DemonstrationSet; setup: DemonstrationSetup } {
  const isTarget = (d: Demonstration) => targets.some((t) => t.intent === d.intent && t.feature === d.feature);
  const changed = new Set(targets.filter((t) => t.intent !== "").flatMap((t) => [t.feature, ...(t.also ?? [])]));
  const kept = set.demonstrations.filter((d) => !isTarget(d)).map((d) => (d.intent === "" && changed.has(d.feature) ? { ...d, stale: true } : d));
  const tools = [...setup.tools.filter((x) => !out.tools.some((y) => y.id === x.id)), ...out.tools].sort((a, b) => a.id.localeCompare(b.id));
  return { set: { proposal: set.proposal, demonstrations: [...kept, ...out.demonstrations] }, setup: { tools } };
}

/** Mark the failed demonstrations of these intents as skipped: the reviewer reviews them without one. */
export function skipDemonstrations(p: Proposal, set: DemonstrationSet, intents: string[]): DemonstrationSet {
  const ids = intents.map((x) => (x.includes(".") ? x : `${p.id}.${x}`));
  return { ...set, demonstrations: set.demonstrations.map((d) => (ids.includes(d.intent) && d.status === "failed" ? { ...d, status: "skipped" } : d)) };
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
  const out = (await ask({ step: "demonstrate", system: DEMONSTRATE_SYSTEM, user: demonstrateUserPrompt(p, targets, setup, opts.task, guides), schema: DEMONSTRATE_SCHEMA })) as DemonstrateOut;
  return { targets, ...mergeDemonstrations(set, setup, targets, checkDemonstrations(p, targets, out)) };
}
