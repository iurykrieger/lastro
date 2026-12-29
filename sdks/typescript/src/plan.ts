/**
 * Deterministic checks on a derived ProofPlan. The deriver may be an LLM; this
 * is what keeps its output honest before anything is verified.
 */
import { call } from "./engine.js";
import type { IntentArtifact, ProofPlan } from "./types.js";

export interface PlanCheck {
  errors: string[];
  /** Approved intents with no obligation at all. They become `gap` in the report. */
  uncovered: string[];
}

export { PlanError } from "./errors.js";

export function checkPlan(artifact: IntentArtifact, plan: ProofPlan): PlanCheck {
  return call("checkPlan", artifact, plan);
}

/** Throws on structural errors; returns uncovered intents (reported as gaps). */
export function validatePlan(artifact: IntentArtifact, plan: ProofPlan): string[] {
  return call("validatePlan", artifact, plan);
}
