/**
 * A proposal's life around its review (P-iterate-on-drafts-and-amend-until-merged): a draft that is iterated without
 * review, the pull requests that carry its work, the seal those pull requests put on it once merged, the revisions
 * every extraction adds, and taking back an apply so an applied proposal can still be amended.
 *
 * None of it is reviewed content: pull requests, revisions and what apply replaced stay outside the approval hash.
 */
import { call } from "./engine.js";
import { type Feature, type Proposal, type ProposalPolicy } from "./proposal.js";

export type PullRequestState = "open" | "merged" | "closed";
export const PULL_REQUEST_STATES: readonly PullRequestState[] = ["open", "merged", "closed"];

/** One pull request that carries the proposal's work, in stack order. */
export interface PullRequestLink {
  url: string;
  state: PullRequestState;
}

/** An intent as one revision had it. */
export interface RevisionIntent {
  id: string;
  slug: string;
  name: string;
  description: string;
}

/** One extraction of a proposal that left draft. */
export interface Revision {
  /** 1, 2, 3... */
  n: number;
  at: string;
  by: string;
  prose: string;
  intents: RevisionIntent[];
  /** Ids in this revision of the intents that are new, and of those whose description changed. */
  added: string[];
  changed: string[];
  /** Ids in the previous revision of the intents this one no longer has. */
  removed: string[];
}

/** What apply replaced, so an amendment can take it back: the features as they were, and the ones it added. */
export interface AppliedFrom {
  features: Feature[];
  added: string[];
}

/** The slug of a draft: the file's own name (`P-<slug>.md`), else its first heading. */
export function draftSlug(prose: string, fileName?: string): string {
  return call("draftSlug", prose, fileName);
}

/**
 * `lastro draft`: the prose as a proposal with status draft and nothing else. Again on the same draft, only its prose
 * (and the name its heading gives) changes. A proposal that left draft is never turned back into one.
 */
export function draftProposal(input: { prose: string; slug: string; submittedBy: string; features: Feature[]; policy: ProposalPolicy; previous?: Proposal }): Proposal {
  return call("draftProposal", input);
}

/**
 * `lastro link`: appends each pull request not linked yet, in the order given; one already linked keeps its place.
 * `state` (open by default for a new link) is set on every pull request named.
 */
export function linkPullRequests(p: Proposal, urls: string[], state?: string): Proposal {
  return call("linkPullRequests", p, urls, state);
}

/** Sealed: at least one linked pull request, none still open, at least one merged. A sealed proposal is never amended. */
export function isSealed(p: Pick<Proposal, "pullRequests">): boolean {
  return call("isSealed", p);
}

/** Whether a further change amends this proposal (not closed, not sealed) instead of starting a new one. */
export const isMutable = (p: Proposal): boolean => call("isMutable", p);

/**
 * The revision an extraction adds to `next`, compared with the last one of `previous`. A proposal extracted from a
 * draft, or for the first time, gets revision 1 with every intent added.
 */
export function withRevision(previous: Proposal | undefined, next: Proposal, at: string): Proposal {
  return call("withRevision", previous, next, at);
}

/** The current revision's number, 0 for a draft or a proposal written before revisions existed. */
export const revisionOf = (p: Pick<Proposal, "revisions">): number => call("revisionOf", p);

/**
 * Takes back the apply of an applied proposal: the features it changed or removed return to what they were, those it
 * added go, and its id leaves their history. The proposal goes back to open, for its re-extraction.
 */
export function unapplyProposal(p: Proposal, features: Feature[]): { proposal: Proposal; features: Feature[]; written: string[]; removed: string[] } {
  return call("unapplyProposal", p, features);
}
