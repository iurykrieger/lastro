/**
 * Before and after snapshots, and what a reviewer must still do before a proposal is proved.
 *
 * Every intent gets a before snapshot of each feature it touches, taken on the current code when the proposal is
 * extracted, and the same snapshot on the new code when it is proved (the after). A snapshot has one of four kinds:
 *
 *   screen    the images the driver captured while running a screen or route surface's scenarios
 *   contract  the request and response shapes an api or command surface reports (JSON Schema), and for every feature
 *             with a model, the model's inputs and outputs with their domains
 *   data      the structure of the data the feature reads or writes, as the driver reports it
 *   examples  example inputs (the scenarios' plus the model's whole space up to 1,000 points, or a fixed-seed sample
 *             of 1,000) with the before and after outputs side by side
 *
 * Comparisons are deterministic: the share of pixels changed for screens, a structural diff for contracts and data
 * (a removal or a type change is breaking), the changed rows for examples. An example whose output changed although
 * no approved clause applies to its input is an unexpected change: the proposal is not proved until reviewers accept
 * it. Pure: reading and writing the files is in drive.ts and the workspace.
 */
import { call } from "./engine.js";
import { holds } from "./spec/expr.js";
import type { Env, Model } from "./types.js";
import type { Surface } from "./features.js";

export type SnapshotKind = "screen" | "contract" | "data" | "examples";
export type SnapshotSide = "before" | "after";

/** One snapshot file, as the proposal records it. */
export interface SnapshotRecord {
  /** The intent that changed the feature, or "repository" for a whole-repository snapshot. */
  intent: string;
  /** The feature (feature) id; absent on a repository snapshot. */
  feature?: string;
  kind: SnapshotKind;
  side: SnapshotSide;
  /** Relative to the workspace folder: docs/<proposal>/<feature>/<intent>/<side>/<file>. */
  path: string;
  sha256: string;
}

export interface Comparison {
  intent: string;
  feature?: string;
  kind: SnapshotKind;
  /** The file name both sides share. */
  name: string;
  /** screen: the share of pixels changed, 0..1. */
  pixelShare?: number;
  /** contract and data: every field or column added, removed or changed in type. */
  diff?: FieldChange[];
  breaking?: boolean;
  /** examples: the rows whose output changed. */
  changedRows?: ExampleRow[];
}

export interface FieldChange {
  path: string;
  change: "added" | "removed" | "type";
  before?: string;
  after?: string;
  breaking: boolean;
}

export interface ExampleRow {
  input: Env;
  before?: Env | { error: string };
  after?: Env | { error: string };
}

/** An example whose output changed although no approved clause applies to its input. */
export interface UnexpectedChange {
  id: string; // "U1"
  intent: string;
  feature?: string;
  input: Env;
  before?: Env | { error: string };
  after?: Env | { error: string };
  acceptedBy: string[];
}

/** A reviewer's look at an intent beyond proof for human judgment, after the proof run. */
export interface SignOff {
  intent: string;
  by: string;
  verdict: "signed-off" | "changes-requested";
  note?: string;
  /** Screenshots (snapshot paths) the sign-off makes the reference of their scenario step. */
  references?: string[];
}

/** The kinds of snapshot a feature gets, from its surfaces, its model and whether its driver reports data. */
export function snapshotKinds(f: { surfaces?: Surface[]; hasModel: boolean; hasData: boolean }): SnapshotKind[] {
  return call("snapshotKinds", f);
}

/** The side a snapshot taken at this moment is on: extraction takes the before, the proof run the after. */
export const sideOf = (phase: "extract" | "prove"): SnapshotSide => (phase === "extract" ? "before" : "after");

/** Where a snapshot file lives, relative to the workspace folder (.lastro/). */
export function snapshotPath(proposal: string, side: SnapshotSide, file: string, at?: { feature: string; intent: string }): string {
  return call("snapshotPath", proposal, side, file, at);
}

// ---------------------------------------------------------------------------
// Contracts and data: structural diff
// ---------------------------------------------------------------------------

type Schema = { type?: string | string[]; properties?: Record<string, Schema>; items?: Schema; enum?: unknown[]; minimum?: number; maximum?: number };

/** A JSON Schema flattened to field paths and their types ("body.items[].id" -> "integer"). */
export function flattenSchema(s: Schema, at = ""): Record<string, string> {
  return call("flattenSchema", s, at);
}

/** Tables and columns flattened the same way ("orders.total" -> "numeric"). */
export function flattenTables(t: Record<string, Record<string, string>>): Record<string, string> {
  return call("flattenTables", t);
}

/** Every field added, removed or changed in type, in path order; a removal or a type change is breaking. */
export function structuralDiff(before: Record<string, string>, after: Record<string, string>): FieldChange[] {
  return call("structuralDiff", before, after);
}

/** The JSON Schema of a value, inferred structurally (used for responses an HTTP driver observed). */
export function inferSchema(v: unknown): Schema {
  return call("inferSchema", v);
}

function mergeSchemas(xs: Schema[]): Schema {
  const types = [...new Set(xs.flatMap((x) => (Array.isArray(x.type) ? x.type : [x.type ?? "any"])))].sort();
  const props: Record<string, Schema[]> = {};
  const items: Schema[] = [];
  for (const x of xs) {
    for (const [k, s] of Object.entries(x.properties ?? {})) (props[k] ??= []).push(s);
    if (x.items) items.push(x.items);
  }
  return {
    type: types.length === 1 ? types[0] : types,
    ...(Object.keys(props).length ? { properties: Object.fromEntries(Object.keys(props).sort().map((k) => [k, mergeSchemas(props[k]!)])) } : {}),
    ...(items.length ? { items: mergeSchemas(items) } : {}),
  };
}

/** A model's inputs and outputs with their domains, as a contract. */
export function modelContract(m: Model): Record<string, string> {
  return call("modelContract", m);
}

// ---------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------

/** Example inputs: the scenarios' inputs, then the model's whole space (up to 1,000 points) or a fixed-seed sample. */
export function exampleInputs(model: Model, scenarioInputs: Env[] = []): { inputs: Env[]; wholeSpace: boolean } {
  return call("exampleInputs", model, scenarioInputs);
}

/** The rows whose output changed between the before and the after code. */
export function changedRows(rows: ExampleRow[]): ExampleRow[] {
  return call("changedRows", rows);
}

/**
 * The changed rows no approved clause explains: for each, no clause of the proposal's proofs on that model has an
 * if-part that holds for the input (a clause with no if-part applies to every input).
 */
export function unexpectedChanges(rows: ExampleRow[], clauses: { requires?: Parameters<typeof holds>[0] }[], intent: string, feature?: string, start = 1): UnexpectedChange[] {
  return call("unexpectedChanges", rows, clauses, intent, feature, start);
}

// ---------------------------------------------------------------------------
// What still blocks "proved"
// ---------------------------------------------------------------------------

/**
 * Sign-offs due and unexpected changes not accepted yet. Each needs the policy's number of distinct reviewers.
 * `judgment` lists the intents beyond proof for human judgment.
 */
export function reviewDue(judgment: string[], signoffs: SignOff[], unexpected: UnexpectedChange[], required: number): { signoffs: string[]; unexpected: string[]; changesRequested: string[] } {
  return call("reviewDue", judgment, signoffs, unexpected, required);
}
