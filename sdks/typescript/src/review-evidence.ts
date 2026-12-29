/**
 * What the review app shows for one intent: the feature's place in the feature map, the statechart of its
 * state-machine model, its before snapshots during review and, after the proof run, the before and after snapshots
 * with their comparison and every proof's verdict with its counterexample. Pure: the app's server calls it.
 */
import { call } from "./engine.js";
import { type MapEntry } from "./features.js";
import { type Proposal, type Feature } from "./proposal.js";
import type { Comparison, SnapshotKind, SnapshotRecord } from "./snapshots.js";

export interface IntentEvidence {
  intent: string;
  feature: string;
  /** The feature in the map after the proposal, with the features it affects; null when the map is invalid. */
  map: { entry: MapEntry; affected: string[] } | null;
  mapError?: string;
  /** Mermaid statecharts of the state-machine models the intent's proofs use. */
  statecharts: { model: string; mermaid: string }[];
  before: SnapshotRecord[];
  /** Empty until the proof run takes them. */
  after: SnapshotRecord[];
  /** Once the after snapshots are taken: images side by side for screens, a diff for contracts and data, the changed rows for examples. */
  comparisons: (Comparison & { view: "images" | "diff" | "rows" })[];
  verdicts: { proof: string; verdict: string; passed: boolean; counterexample?: { input: unknown; output: unknown; error?: string } }[];
}

export const comparisonView = (kind: SnapshotKind): "images" | "diff" | "rows" => (kind === "screen" ? "images" : kind === "examples" ? "rows" : "diff");

export function intentEvidence(p: Proposal, intentId: string, features: Feature[]): IntentEvidence {
  return call("intentEvidence", p, intentId, features);
}
