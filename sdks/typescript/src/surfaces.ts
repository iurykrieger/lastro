/**
 * `lastro bootstrap --surfaces`: for a repository whose features have no surfaces yet, the survey step reads the code
 * and proposes the surfaces and dependencies of each. The answer becomes a bootstrap proposal whose intents only add
 * surfaces and dependencies and never change a description; it is reviewed like any other proposal.
 */
import { call } from "./engine.js";
import { requestOf } from "./llm/llm.js";
import { type Surface } from "./features.js";
import { type Proposal, type ProposalPolicy, type Feature } from "./proposal.js";
import type { RepoDigest } from "./bootstrap.js";

export interface SurfacesOut {
  features: {
    slug: string;
    surfaces: Surface[];
    /** Slugs of the features this one needs. */
    dependsOn: string[];
    /** Paths from the digest where the surfaces were read. */
    files: string[];
    /** Set by a confused answer: a bootstrap of surfaces never rewrites what a feature does. */
    description?: string;
  }[];
}

export interface SurfacesInput {
  /** The proposal's slug (default `bootstrap-surfaces`). */
  slug?: string;
  submittedBy: string;
  features: Feature[];
  policy: ProposalPolicy;
  digest: RepoDigest;
}

/** The features a surfaces bootstrap proposes for: the ones with no surface yet. */
export const featuresWithoutSurfaces = (features: Feature[]) => features.filter((u) => !u.surfaces?.length);

/** Build the bootstrap proposal. Throws ProposalError with every problem found. */
export function proposalFromSurfaces(input: SurfacesInput, out: SurfacesOut): Proposal {
  return call("proposalFromSurfaces", input, out);
}

export function surfacesUserPrompt(digest: RepoDigest, excerpts: { path: string; text: string; truncated: boolean }[], features: Feature[]): string {
  return requestOf("surfacesAsk", digest, excerpts, features).user;
}
