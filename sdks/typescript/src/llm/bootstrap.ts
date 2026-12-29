/**
 * The survey step, transport-free: the extract step for a repository that already
 * exists. It reads the repository's digest (and source excerpts) and proposes the
 * features the code implements today, each behavior grounded in files, tests and
 * commits. The answer is checked by proposalFromSurvey (../bootstrap.ts).
 */
import type { MachineModel } from "../machine.js";
import { type Model } from "../types.js";
import { proposalFromSurvey, type RepoDigest, type SurveyInput, type SurveyOut } from "../bootstrap.js";
import type { Proposal, Feature } from "../proposal.js";
import { requestOf, type AskJson } from "./llm.js";

export interface Excerpt {
  path: string;
  text: string;
  truncated: boolean;
}

export function surveyUserPrompt(digest: RepoDigest, excerpts: Excerpt[], features: Feature[], models: Record<string, Model | MachineModel> = {}): string {
  return requestOf("surveyAsk", digest, excerpts, features, models).user;
}

/** The survey step: the repository read into an open bootstrap proposal. */
export async function surveyProposal(ask: AskJson, input: SurveyInput, excerpts: Excerpt[]): Promise<Proposal> {
  const out = (await ask(requestOf("surveyAsk", input.digest, excerpts, input.features, input.config.models))) as SurveyOut;
  return proposalFromSurvey(input, out);
}
