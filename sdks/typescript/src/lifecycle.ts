/**
 * A proposal's life around its review (P-iterate-on-drafts-and-amend-until-merged): a draft that is iterated without
 * review, the pull requests that carry its work, the seal those pull requests put on it once merged, the revisions
 * every extraction adds, and taking back an apply so an applied proposal can still be amended.
 *
 * None of it is reviewed content: pull requests, revisions and what apply replaced stay outside the approval hash.
 */
import { baselineOf, proposalIdOf, ProposalError, type Feature, type Proposal, type ProposalPolicy } from "./proposal.js";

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
  const named = fileName?.match(/^P-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/)?.[1];
  if (named) return named;
  const title = (prose.match(/^#+\s*(.+)$/m)?.[1] ?? prose.trim().split("\n")[0] ?? "").trim();
  return title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "") || "draft";
}

const headingOf = (prose: string) => (prose.match(/^#+\s*(.+)$/m)?.[1] ?? prose.trim().split("\n")[0] ?? "").trim();

/**
 * `lastro draft`: the prose as a proposal with status draft and nothing else. Again on the same draft, only its prose
 * (and the name its heading gives) changes. A proposal that left draft is never turned back into one.
 */
export function draftProposal(input: { prose: string; slug: string; submittedBy: string; features: Feature[]; policy: ProposalPolicy; previous?: Proposal }): Proposal {
  const prev = input.previous;
  if (prev && prev.status !== "draft") throw new ProposalError([`${prev.id} is ${prev.status}, not a draft: amend it with \`lastro propose\``]);
  if (prev) return { ...structuredClone(prev), prose: input.prose, name: headingOf(input.prose) || prev.name };
  return {
    lastro: "proposal/v1",
    id: proposalIdOf(input.slug),
    slug: input.slug,
    name: headingOf(input.prose) || input.slug,
    description: "",
    status: "draft",
    submittedBy: input.submittedBy,
    prose: input.prose,
    baseline: baselineOf(input.features),
    intents: [],
    features: [],
    decisions: [],
    threads: [],
    notPromised: [],
    policy: input.policy,
    proofs: [],
    supersedes: [],
  };
}

/**
 * `lastro link`: appends each pull request not linked yet, in the order given; one already linked keeps its place.
 * `state` (open by default for a new link) is set on every pull request named.
 */
export function linkPullRequests(p: Proposal, urls: string[], state?: string): Proposal {
  if (!urls.length) throw new ProposalError(["link needs at least one pull request url"]);
  if (state !== undefined && !PULL_REQUEST_STATES.includes(state as PullRequestState)) throw new ProposalError([`unknown state ${state}: open, merged or closed`]);
  const next = structuredClone(p);
  const prs = next.pullRequests ?? [];
  for (const url of urls) {
    const have = prs.find((x) => x.url === url);
    if (have) {
      if (state) have.state = state as PullRequestState;
    } else prs.push({ url, state: (state as PullRequestState) ?? "open" });
  }
  next.pullRequests = prs;
  return next;
}

/** Sealed: at least one linked pull request, none still open, at least one merged. A sealed proposal is never amended. */
export function isSealed(p: Pick<Proposal, "pullRequests">): boolean {
  const prs = p.pullRequests ?? [];
  return prs.length > 0 && !prs.some((x) => x.state === "open") && prs.some((x) => x.state === "merged");
}

/** Whether a further change amends this proposal (not closed, not sealed) instead of starting a new one. */
export const isMutable = (p: Proposal) => p.status !== "closed" && !isSealed(p);

/**
 * The revision an extraction adds to `next`, compared with the last one of `previous`. A proposal extracted from a
 * draft, or for the first time, gets revision 1 with every intent added.
 */
export function withRevision(previous: Proposal | undefined, next: Proposal, at: string): Proposal {
  const revisions = structuredClone(previous?.revisions ?? []);
  const last = revisions.at(-1);
  const intents: RevisionIntent[] = next.intents.map((i) => ({ id: i.id, slug: i.slug, name: i.name, description: i.description }));
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const before = new Map((last?.intents ?? []).map((i) => [i.slug, i]));
  const now = new Set(intents.map((i) => i.slug));
  revisions.push({
    n: (last?.n ?? 0) + 1,
    at,
    by: next.submittedBy,
    prose: next.prose,
    intents,
    added: intents.filter((i) => !before.has(i.slug)).map((i) => i.id),
    changed: intents.filter((i) => before.has(i.slug) && norm(before.get(i.slug)!.description) !== norm(i.description)).map((i) => i.id),
    removed: (last?.intents ?? []).filter((i) => !now.has(i.slug)).map((i) => i.id),
  });
  return { ...next, revisions };
}

/** The current revision's number, 0 for a draft or a proposal written before revisions existed. */
export const revisionOf = (p: Pick<Proposal, "revisions">) => p.revisions?.at(-1)?.n ?? 0;

/**
 * Takes back the apply of an applied proposal: the features it changed or removed return to what they were, those it
 * added go, and its id leaves their history. The proposal goes back to open, for its re-extraction.
 */
export function unapplyProposal(p: Proposal, features: Feature[]): { proposal: Proposal; features: Feature[]; written: string[]; removed: string[] } {
  if (p.status !== "applied") throw new ProposalError([`${p.id} is ${p.status}, not applied`]);
  const out = structuredClone(features);
  const written: string[] = [];
  const removed: string[] = [];
  const from = p.appliedFrom;
  if (from) {
    for (const id of from.added) {
      const i = out.findIndex((u) => u.id === id);
      if (i >= 0) out.splice(i, 1);
      removed.push(id);
    }
    for (const u of from.features) {
      const i = out.findIndex((x) => x.id === u.id);
      if (i >= 0) out[i] = structuredClone(u);
      else out.push(structuredClone(u));
      written.push(u.id);
    }
  } else {
    // Applied before apply recorded what it replaced: the descriptions come back from each change's "before".
    for (const c of p.features) {
      const i = out.findIndex((u) => u.id === c.feature);
      if (c.change === "add") {
        if (i >= 0) out.splice(i, 1);
        removed.push(c.feature);
      } else if (c.change === "modify" && i >= 0) {
        out[i]!.description = c.before ?? out[i]!.description;
        out[i]!.history = out[i]!.history.filter((h) => h !== p.id);
        written.push(c.feature);
      } else if (c.change === "remove") throw new ProposalError([`${p.id} removed ${c.feature} before apply kept what it replaced: restore it from git before amending`]);
    }
  }
  out.sort((a, b) => a.id.localeCompare(b.id));
  const proposal = structuredClone(p);
  proposal.status = "open";
  delete proposal.appliedFrom;
  return { proposal, features: out, written, removed };
}
