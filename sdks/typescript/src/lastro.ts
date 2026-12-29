/**
 * The Lastro pipeline behind one small interface.
 *
 *   You ──plan──▶ intents ──review (policy)──▶ spec ──prove──▶ proof + receipt
 *                    ▲                          │                │
 *                    └─ contradictions: decisions┘                └─ failures ──▶ whoever writes the code
 *
 * Lastro's only AI steps are extracting intents from prose and deriving the
 * proofs. It never writes the implementation: any coding agent or person
 * does, and `prove()` judges it. Every stage takes and returns plain JSON-able
 * objects, so the same calls work in a script, a CI job, an app or an agent
 * harness.
 */
import { call } from "./engine.js";
import { carryReview, approve, pendingReview, raiseDecisions, Review, reopen } from "./artifact.js";
import { validatePlan } from "./plan.js";
import { renderReceipt } from "./receipt.js";
import type { DecisionCard, IntentArtifact, Model, ProofPlan, Subject, Trace, VerificationReport } from "./types.js";
import { checkConsistency, verify, type VerifyOptions } from "./verify/engine.js";
import type { IntentExtractor, ProofDeriver } from "./llm/interfaces.js";
import { LlmGapReviewer, LlmIntentExtractor, LlmProofDeriver, type AskJson, type Gap } from "./llm/llm.js";

export interface LastroOptions {
  /** The vocabulary of the proofs: inputs, outputs and helper definitions. */
  model: Model;
  /** One LLM transport for every AI step. Each step can also be replaced below. */
  ask?: AskJson;
  extractor?: IntentExtractor;
  deriver?: ProofDeriver;
  /** Distinct reviewers who must approve each intent (your team's policy). Default 1. */
  requiredApprovals?: number;
  verify?: Omit<VerifyOptions, "subject" | "traces">;
}

/** Stage 2: the formal spec derived from an approved, fully reviewed artifact. */
export interface Spec {
  artifact: IntentArtifact;
  plan: ProofPlan;
  /** Clauses that cannot all hold together. Send them back with `returnDecisions`. */
  contradictions: DecisionCard[];
  ok: boolean;
}

/** Stage 3: the code checked against the spec. */
export interface Proof {
  ok: boolean;
  report: VerificationReport;
  /** Code problems, with counterexamples: what the coding agent (or person) must fix. See agentFeedback(). */
  failures: ProofFailure[];
  /** Spec problems (vacuous or weak clauses, intents with no obligation): what the team must fix. */
  specGaps: string[];
  receipt: string;
}

/** One clause or scenario the code broke, with the input that shows it. Plain data for any agent. */
export interface ProofFailure {
  kind: "clause" | "scenario";
  id: string;
  intentIds: string[];
  description: string;
  /** The formal statement, in LSL notation. */
  formal: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  /** What the code threw. */
  error?: string;
}

export function failuresOf(plan: ProofPlan, report: VerificationReport): ProofFailure[] {
  return call("failuresOf", plan, report);
}

/** Failures as a prompt-ready brief for whatever writes the code (a coding agent or a person). */
export function agentFeedback(proof: Pick<Proof, "failures" | "specGaps">): string {
  return call("agentFeedback", proof);
}

export function specGapsOf(report: VerificationReport): string[] {
  return call("specGapsOf", report);
}

export function createLastro(o: LastroOptions) {
  const need = <T>(x: T | undefined, what: string): T => {
    if (!x) throw new Error(`${what} needs an LLM: pass \`ask\` or a custom ${what.toLowerCase()} to createLastro()`);
    return x;
  };
  const extractor = o.extractor ?? (o.ask ? new LlmIntentExtractor(o.ask) : undefined);
  const deriver = o.deriver ?? (o.ask ? new LlmProofDeriver(o.ask) : undefined);
  const gapReviewer = o.ask ? new LlmGapReviewer(o.ask) : undefined;
  const policy = { requiredApprovals: o.requiredApprovals ?? 1 };

  const self = {
    /** 1. Plan: extract reviewable intents from prose. Pass the previous artifact to keep its review. */
    async plan(prose: string, previous?: IntentArtifact): Promise<IntentArtifact> {
      const fresh = await need(extractor, "Extractor").extract(prose);
      fresh.policy = { ...policy };
      return previous ? carryReview(previous, fresh) : fresh;
    },

    /** Review as one person. Chain approve/amend/reject/answer, then done(). */
    review(artifact: IntentArtifact, reviewer: string): Review {
      const a = artifact.hash ? reopen(artifact) : artifact;
      return new Review(a.policy ? a : { ...a, policy: { ...policy } }, reviewer);
    },

    /** What still blocks the spec: missing approvals and unanswered decisions. */
    pending(artifact: IntentArtifact): string[] {
      return pendingReview(artifact.policy ? artifact : { ...artifact, policy: { ...policy } });
    },

    /** 2. Formal spec: approve the reviewed intents, derive clauses, validate, look for contradictions. */
    async spec(artifact: IntentArtifact): Promise<Spec> {
      const approved = approve(artifact.policy ? artifact : { ...artifact, policy: { ...policy } });
      const plan = await need(deriver, "Deriver").derive(approved, o.model);
      validatePlan(approved, plan);
      const contradictions = checkConsistency(plan, o.verify);
      return { artifact: approved, plan, contradictions, ok: contradictions.length === 0 };
    },

    /** Contradictions go back to the team as decision cards; the artifact must be reviewed again. */
    returnDecisions(spec: Spec): IntentArtifact {
      return raiseDecisions(spec.artifact, spec.contradictions);
    },

    /** 3. Prove: check the code against every clause. */
    async prove(spec: Spec, subject: Subject, opts: { traces?: Trace[] } = {}): Promise<Proof> {
      const report = await verify(spec.artifact, spec.plan, { ...o.verify, subject, traces: opts.traces ?? [] });
      return {
        ok: report.ok,
        report,
        failures: failuresOf(spec.plan, report),
        specGaps: specGapsOf(report),
        receipt: renderReceipt(report, spec.plan),
      };
    },

    /** LLM gap review: what the proofs cannot see. Evidence for humans, never proof. */
    async gapReview(spec: Spec, source: string): Promise<Gap[]> {
      return need(gapReviewer, "Gap reviewer").review(spec.artifact, spec.plan, source);
    },
  };
  return self;
}

export type Lastro = ReturnType<typeof createLastro>;
