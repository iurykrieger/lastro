/**
 * Proofs derived straight from the established features (`lastro derive --features`).
 *
 * A feature's description was already reviewed: it is the behavior the code has today. These proofs need no
 * proposal and no intents. Each is named by its slug and its feature (`P-<proof-slug>.F-<feature-slug>`), starts pending, and becomes
 * regression tests once they pass against the code (`lastro prove --features`). A failing one goes to the user:
 * the code is the reference, so either the description is wrong (a proposal fixes it) or the code has a bug.
 */
import { call } from "./engine.js";
import { runWork } from "./proposal.js";
import type { MachineModel } from "./machine.js";
import type { Model } from "./types.js";
import type { Proposal } from "./proposal.js";
import { type ProofEntry, type ProofOutcome, type ProofSetup, type RunOptions, type Feature } from "./proposal.js";

/** The derive step's answer for features: proofs per feature, and the features the models cannot express. */
export interface FeatureDeriveOut {
  proofs: {
    feature: string;
    slug: string;
    name: string;
    description: string;
    model: string;
    subject: string;
    kind: "clause" | "scenario";
    requires: string;
    ensures: string;
    assumptions: string[];
    inputJson: string;
    expect: string;
    because?: string[];
  }[];
  unprovable: { feature: string; reason: string }[];
}

export interface FeatureDerivation {
  /** The target features with their new pending proofs (their earlier pending or failed ones are replaced). */
  features: Feature[];
  /** The new proofs, in order. */
  derived: ProofEntry[];
  /** Target features the models cannot express, with the reason. */
  unprovable: { feature: string; reason: string }[];
}

/** Printed with every failing feature proof: it never goes back to the code. */
export const FEATURE_FEEDBACK_NOTE =
  "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass.";

/**
 * The features `derive --features` works on: without ids, every feature with no passed proof; with ids, those
 * features, refusing any that already has passed proofs (its proofs change only through a proposal).
 */
export function featureTargets(features: Feature[], ids?: string[]): Feature[] {
  return call<string[]>("featureTargets", features, ids).map((id) => features.find((f) => f.id === id)!);
}

/**
 * Check the derive step's answer for `targets` and attach the pending proofs. Every target gets at least one proof
 * or is listed as unprovable; a proof or an unprovable entry for any other feature is refused, with every problem
 * listed. A target's earlier pending or failed proofs are replaced.
 */
export function proofsFromFeatures(features: Feature[], targets: string[], setup: ProofSetup, out: FeatureDeriveOut): FeatureDerivation {
  return call("proofsFromFeatures", features, targets, setup, out);
}

export interface FeatureRun {
  ok: boolean;
  outcomes: ProofOutcome[];
  /** Feature proofs (pending or failed before the run) that failed: they go to the user, never to the code. */
  failed: string[];
  /** Passed proofs that failed: regressions. */
  regressions: string[];
  /** Proofs that could not run on this machine (verdict not-run). */
  notRun: string[];
  /** Features that still have no passed proof. */
  unproved: string[];
  /** Set when a feature proof failed. */
  note?: string;
}

/**
 * Run every feature's pending and failed proofs (role "feature") together with every passed proof (role
 * "regression"). A feature proof that passes becomes passed, and from then on is a regression test; one that fails
 * becomes failed. Returns the features whose proofs changed.
 */
export async function proveFeatures(features: Feature[], o: RunOptions): Promise<{ features: Feature[]; run: FeatureRun }> {
  const { outcomes } = await runWork(call("featuresRun", features, o.models, Object.keys(o.subjects)), o);
  return call("afterFeaturesRun", features, outcomes);
}

/** True when `ids` is a comma-separated list of feature ids (`F-extract-intents,F-prove-exhaustively`). */
export const isFeatureList = (s: string | undefined): s is string => call("isFeatureList", s);

// ---------------------------------------------------------------------------
// Quotes for established proofs (lastro derive --quotes)
// ---------------------------------------------------------------------------

/** An established proof with no quotes, and the text its quotes must come from. */
export interface QuoteTarget {
  proof: ProofEntry;
  text: string;
}

export interface QuoteProofsOut {
  proofs: { proof: string; because: string[] }[];
}

export interface QuoteBackfill {
  /** The features whose proofs gained quotes. */
  features: Feature[];
  quoted: string[];
}

/** The condition lines of a proof in the readable notation, in the order its quotes follow. */
export function conditionLines(proof: ProofEntry, model?: Model | MachineModel): string[] {
  return call("conditionLines", proof, model);
}

/**
 * Every proof of the features with no quotes, with its text: the description of
 * the intent it checks (from the proposal that derived it), or else its feature's.
 */
export function quoteTargets(features: Feature[], proposals: Proposal[]): QuoteTarget[] {
  return call("quoteTargets", features, proposals);
}

/** Check the quotes and attach them. The checks themselves never change. */
export function quotesFromAnswer(features: Feature[], targets: QuoteTarget[], out: QuoteProofsOut): QuoteBackfill {
  return call("quotesFromAnswer", features, targets, out);
}
