/**
 * Transport-free LLM steps: prompts, JSON schemas, and the deterministic
 * checks that turn an LLM answer into Lastro objects.
 *
 * Plug in any transport with an `AskJson` function (the Anthropic API, a
 * browser-side Claude, a test double). Nothing an LLM returns is trusted as
 * is: quotes are anchored by createArtifact(), plans are parsed and validated
 * as LSL, and generated code only matters through the proofs it passes.
 */
import { call } from "../engine.js";
import { type IntentDraft } from "../artifact.js";
import type { IntentArtifact, Model, ProofPlan } from "../types.js";
import type { IntentExtractor, ProofDeriver } from "./interfaces.js";

/** What an AI step asks: the instructions, the request and the JSON Schema of the answer. */
export interface AskRequest {
  step: "extract" | "survey" | "derive" | "gap-review" | "demonstrate";
  system: string;
  user: string;
  schema: Record<string, unknown>;
}

/** Ask an LLM for one JSON value matching `schema`. */
export type AskJson = (request: AskRequest) => Promise<unknown>;

/** The request of one of the engine's AI steps. */
export const requestOf = (name: string, ...args: unknown[]): AskRequest => call(name, ...args);

export const AI_STEPS = ["propose", "recombine", "derive", "derive-features", "quotes", "survey", "surfaces", "demonstrate", "artifact", "plan", "gap-review"] as const;

/** What an AI step is told before the request: its instructions and the JSON Schema of its answer. */
export function instructions(step: (typeof AI_STEPS)[number]): Omit<AskRequest, "user"> {
  return call("instructions", step);
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

export interface ExtractOut {
  intents: (Omit<IntentDraft, "beyondProofReason"> & { beyondProofReason: string })[];
  decisions: { intentIndexes: number[]; question: string; options: { label: string; consequence: string }[]; recommended: number }[];
  notPromised: string[];
}

// ---------------------------------------------------------------------------
// Derivation
// ---------------------------------------------------------------------------

export interface DeriveOut {
  clauses: { id: string; intentIds: string[]; description: string; requires: string; ensures: string; assumes: string[] }[];
  assumptions: ProofPlan["assumptions"];
  scenarios: { id: string; intentIds: string[]; given: string; when: string; then: string; inputJson: string; expect: string }[];
  beyondProof: ProofPlan["beyondProof"];
}

// ---------------------------------------------------------------------------
// Converters (deterministic)
// ---------------------------------------------------------------------------

export function extractUserPrompt(prose: string, context?: string): string {
  return requestOf("extractAsk", prose, context).user;
}

export function artifactFromExtraction(prose: string, out: ExtractOut): IntentArtifact {
  return call("artifactFromExtraction", prose, out);
}

export function deriveUserPrompt(artifact: IntentArtifact, model: Model): string {
  return requestOf("deriveAsk", artifact, model).user;
}

/** Parse and validate the deriver's answer. Throws with every problem found. */
export function planFromDerivation(artifact: IntentArtifact, model: Model, out: DeriveOut): ProofPlan {
  return call("planFromDerivation", artifact, model, out);
}

// ---------------------------------------------------------------------------
// Transport-agnostic steps
// ---------------------------------------------------------------------------

export class LlmIntentExtractor implements IntentExtractor {
  constructor(private readonly ask: AskJson) {}
  async extract(prose: string, context?: string): Promise<IntentArtifact> {
    const out = (await this.ask(requestOf("extractAsk", prose, context))) as ExtractOut;
    return artifactFromExtraction(prose, out);
  }
}

export class LlmProofDeriver implements ProofDeriver {
  constructor(private readonly ask: AskJson) {}
  async derive(artifact: IntentArtifact, model: Model): Promise<ProofPlan> {
    const out = (await this.ask(requestOf("deriveAsk", artifact, model))) as DeriveOut;
    return planFromDerivation(artifact, model, out);
  }
}

// ---------------------------------------------------------------------------
// LLM gap review (evidence, never proof)
// ---------------------------------------------------------------------------

export interface Gap {
  intentId: string;
  gap: string;
  suggestion: string;
  severity: "low" | "medium" | "high";
}

export function gapReviewUserPrompt(artifact: IntentArtifact, plan: ProofPlan, source: string): string {
  return requestOf("gapReviewAsk", artifact, plan, source).user;
}

export class LlmGapReviewer {
  constructor(private readonly ask: AskJson) {}
  async review(artifact: IntentArtifact, plan: ProofPlan, source: string): Promise<Gap[]> {
    const out = (await this.ask(requestOf("gapReviewAsk", artifact, plan, source))) as { gaps?: Gap[] };
    return Array.isArray(out?.gaps) ? out.gaps : [];
  }
}
