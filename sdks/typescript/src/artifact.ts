/**
 * Intent artifact: creation, human review, and approval.
 *
 * Extraction is non-deterministic. Review is where a human catches
 * "the AI misunderstood". approve() pins the reviewed artifact with a content
 * hash; everything downstream is deterministic and bound to that hash.
 */
import { call } from "./engine.js";
import type { DecisionCard, Intent, IntentArtifact, IntentKind, Provability, BeyondProofReason } from "./types.js";

export interface IntentDraft {
  statement: string;
  kind: IntentKind;
  provability: Provability;
  beyondProofReason?: BeyondProofReason;
  /** Verbatim excerpt from the prose that this intent comes from. */
  quote: string;
}

export interface DecisionDraft {
  intentIds: string[];
  question: string;
  options: { label: string; consequence: string }[];
  recommended: number;
}

export { ArtifactError } from "./errors.js";

/** Build an artifact from extractor output. Quotes are anchored to the prose (intent map). */
export function createArtifact(
  prose: string,
  drafts: IntentDraft[],
  decisions: DecisionDraft[] = [],
  notPromised: string[] = [],
): IntentArtifact {
  return call("createArtifact", prose, drafts, decisions, notPromised);
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

/** A review of an artifact. `reviewer` names who is reviewing; it is required when the artifact's policy asks for several approvals. */
export class Review {
  private a: IntentArtifact;

  constructor(
    artifact: IntentArtifact,
    private readonly reviewer?: string,
  ) {
    call("openReview", artifact);
    this.a = structuredClone(artifact);
  }

  private act(action: Record<string, unknown>): this {
    this.a = call("reviewArtifact", this.a, this.reviewer, action);
    return this;
  }

  approve(...ids: string[]): this {
    return this.act({ type: "approve", intents: ids });
  }

  /** Approve every intent this reviewer has not signed yet (rejected ones stay rejected). */
  approveAll(): this {
    return this.act({ type: "approve-all" });
  }

  /** The AI got it wrong and the intent should not be built at all. */
  reject(id: string, note: string): this {
    return this.act({ type: "reject", intent: id, note });
  }

  /** The AI got it partially wrong: rewrite the statement. Amended intents count as approved. */
  amend(id: string, statement: string, patch: Partial<Pick<Intent, "kind" | "provability" | "beyondProofReason">> = {}, note = "amended by reviewer"): this {
    return this.act({ type: "amend", intent: id, statement, patch, note });
  }

  /** Add an intent the extractor missed (the "unstated" requirement made explicit). */
  add(draft: IntentDraft): this {
    return this.act({ type: "add", draft });
  }

  answer(decisionId: string, option: number): this {
    return this.act({ type: "answer", decision: decisionId, option });
  }

  notPromised(...items: string[]): this {
    return this.act({ type: "not-promised", items });
  }

  done(): IntentArtifact {
    return structuredClone(this.a);
  }
}

export const review = (artifact: IntentArtifact, reviewer?: string) => new Review(artifact, reviewer);

export function requiredApprovals(a: IntentArtifact): number {
  return call("requiredApprovals", a);
}

/** Approvals an intent has collected (legacy single-reviewer approvals count as one). */
export function approvalCount(it: Intent): number {
  return call("approvalCount", it);
}

/** Problems that block approval: every intent reviewed by enough people and every decision answered. */
export function pendingReview(a: IntentArtifact): string[] {
  return call("pendingReview", a);
}

export function approve(a: IntentArtifact): IntentArtifact {
  return call("approve", a);
}

export function reopen(a: IntentArtifact): IntentArtifact {
  return call("reopen", a);
}

/** Re-computes the hash; true when the artifact was not modified after approve(). */
export function isApproved(a: IntentArtifact): boolean {
  return call("isApproved", a);
}

export function approvedIntents(a: IntentArtifact): Intent[] {
  return call("approvedIntents", a);
}

/**
 * Send spec problems back to the team: contradictions found by the
 * consistency check (or any decision raised after derivation) become
 * unanswered decision cards on a reopened copy, so the artifact cannot be
 * approved again until someone answers them.
 */
export function raiseDecisions(a: IntentArtifact, cards: DecisionCard[]): IntentArtifact {
  return call("raiseDecisions", a, cards);
}

// ---------------------------------------------------------------------------
// Canonical hashing
// ---------------------------------------------------------------------------

export function canonicalJson(v: unknown): string {
  return call("canonicalJson", v);
}

export function hashOf(v: unknown): string {
  return call("hashOf", v);
}

// ---------------------------------------------------------------------------
// Re-extraction
// ---------------------------------------------------------------------------

/**
 * Carry a previous review over to a fresh extraction of edited prose.
 *
 * An intent whose statement matches one the reviewer already approved or
 * rejected keeps that verdict. If the reviewer had amended it and the AI
 * proposes the same original reading of the same quote, the amendment is reapplied.
 * Everything else stays `proposed`, so only what the edit changed needs a
 * new look. Decisions with the same question keep their answer.
 */
export function carryReview(previous: IntentArtifact, next: IntentArtifact): IntentArtifact {
  return call("carryReview", previous, next);
}
