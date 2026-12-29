/**
 * Checks a ProofPlan against the program's final output (a decision function and/or recorded traces). The verdicts are
 * the engine's (crates/lastro-core/src/verify.rs); this file asks it and adds what a report names.
 */
import { approvedIntents } from "../artifact.js";
import { checkPlan, PlanError } from "../plan.js";
import { evaluate } from "../spec/expr.js";
import { call, askEngine, engineTools, runEngine } from "../engine.js";
import type { DecisionCard, Env, IntentArtifact, ProofPlan, Subject, Trace, VerificationReport } from "../types.js";

export interface VerifyOptions {
  subject?: Subject;
  traces?: Trace[];
  /** Max input-space size enumerated exhaustively. */
  exhaustiveLimit?: number;
  samples?: number;
  seed?: number;
  mutation?: boolean;
  /** Max output-space size for the consistency check. */
  consistencyLimit?: number;
  /** Inputs your own tests use. In a space too large to enumerate they are checked before the samples. */
  cases?: Env[];
  /** Check the cases and nothing else: the clauses are at most evidenced, never proved. */
  onlyCases?: boolean;
}

// ---------------------------------------------------------------------------
// Single-run explanation (used by UIs: "3 of 8 clauses apply, all hold")
// ---------------------------------------------------------------------------

export type ClauseStatus = "if-part-false" | "holds" | "fails" | "error";

export interface ClauseExplanation {
  clauseId: string;
  status: ClauseStatus;
  error?: string;
}

export function explainRun(plan: ProofPlan, input: Env, output: Env): ClauseExplanation[] {
  return call("explainRun", plan, input, output);
}

// ---------------------------------------------------------------------------
// Spec consistency (no implementation needed)
// ---------------------------------------------------------------------------

/**
 * For every input, is there at least one output satisfying all applicable
 * clauses? If not, the spec contradicts itself and the team must decide.
 */
export function checkConsistency(plan: ProofPlan, opts: VerifyOptions = {}): DecisionCard[] {
  return askEngine<DecisionCard[]>({ consistency: { plan, options: engineOptions(opts) } });
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/** The options the engine takes, with the technologies there are here. */
export const engineOptions = ({ exhaustiveLimit, samples, seed, mutation, consistencyLimit, cases, onlyCases }: VerifyOptions) => ({ exhaustiveLimit, samples, seed, mutation, consistencyLimit, cases, onlyCases, tools: engineTools() });

export async function verify(artifact: IntentArtifact, plan: ProofPlan, opts: VerifyOptions = {}): Promise<VerificationReport> {
  const check = checkPlan(artifact, plan);
  if (check.errors.length) throw new PlanError(check.errors);
  const intents = approvedIntents(artifact).map(({ id, statement }) => ({ id, statement }));
  const request = { plan, intents, uncovered: check.uncovered, traces: opts.traces ?? [], source: opts.subject ? "code" : "none", options: engineOptions(opts) };
  return call("verificationReport", artifact, plan, await runEngine({ verify: request }, opts.subject));
}

export { evaluate };

/** What the code did with a counterexample's input. */
export const answered = (x: { output: unknown; error?: string }): string => call("answered", x);

