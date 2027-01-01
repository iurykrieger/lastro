/**
 * The summary of a proposal: the problem it solves, what changed (its intents, each with the proofs that hold it) and
 * whether it was proved. The review app draws `summarizeProposal`; `renderProposalSummary` is the same as Markdown, for
 * a pull request. The Go and .NET SDKs write the same text, checked by test/summary.fixture.json.
 */
import { call } from "./engine.js";
import type { Feature, Proposal, ProofOutcome } from "./proposal.js";
import type { BeyondProofReason } from "./types.js";

/** proved: in every case; sampled: passed on examples or samples; beyond: cannot be proved; failed; not-run. */
export type SummaryMark = "proved" | "sampled" | "beyond" | "failed" | "not-run";
export type SummaryStatus = "proved" | "partial" | "failed" | "unproved";

export interface SummaryProof {
  slug: string;
  name: string;
  mark: SummaryMark;
  /** The case that broke a failed proof. */
  counterexample?: ProofOutcome["counterexample"];
  /** Why a proof failed (when it has no counterexample), did not run, or was waived. */
  reason?: string;
  waivedBy?: string;
}

export interface SummaryIntent {
  id: string;
  name: string;
  /** The worst of its proofs' marks. Absent before the first proof run. */
  mark?: SummaryMark;
  /** Every proof of the intent; empty before the first proof run. */
  proofs: SummaryProof[];
  /** The proofs a list shows: the first three, and every one that is not proved. */
  shown: SummaryProof[];
  /** How many proofs `shown` leaves out. */
  more: number;
  /** An intent with no proof: why, and who signed it off. */
  beyond?: { reason: BeyondProofReason | "no-proof"; signedBy: string[] };
}

export interface ProposalSummary {
  name: string;
  problem?: string;
  /** Whether the proofs ran at least once. */
  ran: boolean;
  status: SummaryStatus;
  /** The intents, without the rejected ones. */
  intents: SummaryIntent[];
  /** Other changes' proofs that broke, did not run here or were waived. */
  regressions: SummaryProof[];
}

/** What the summary says, as data. `features` gives other changes' proofs their names. */
export function summarizeProposal(p: Proposal, features: Feature[]): ProposalSummary {
  return call("summarizeProposal", p, features);
}

export interface SummaryTexts {
  problem: string;
  changed: string;
  changes: string;
  others: string;
  more: string;
  waived: string;
  signedOff: string;
  status: Record<SummaryStatus, string>;
  beyond: Record<BeyondProofReason | "no-proof", string>;
}

/** The summary's fixed texts, in the project's language. */
export function summaryTexts(language?: string | null): SummaryTexts {
  return call("summaryTexts", language);
}

/** The summary as Markdown, in the project's language (en-US for a language Lastro does not ship). */
export function renderProposalSummary(p: Proposal, features: Feature[], language?: string | null): string {
  return call("renderProposalSummary", p, features, language);
}
