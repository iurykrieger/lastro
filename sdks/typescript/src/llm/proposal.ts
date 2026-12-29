/**
 * The AI steps of proposal/v1, transport-free: each request comes from the engine, and the engine checks the answer.
 *
 *   extract  prose + features (with their proofs) ─▶ intents, resulting features, decisions
 *            (also: recombine one feature's `after` from its remaining intents)
 *   derive   approved intents + models ─▶ pending proofs, or decisions
 *            (also: established features + models ─▶ pending proofs per feature, or why one is unprovable)
 */
import { call } from "../engine.js";
import { featureTargets, proofsFromFeatures, quotesFromAnswer, quoteTargets, type FeatureDerivation, type FeatureDeriveOut, type QuoteBackfill, type QuoteProofsOut, type QuoteTarget } from "../feature-proofs.js";
import type { MachineModel } from "../machine.js";
import { proofsFromDerivation, proposalFromExtraction, type DeriveV1Out, type Feature, type ProofSetup, type Proposal, type ProposeInput, type ProposeOut } from "../proposal.js";
import type { Model } from "../types.js";
import type { VerifyOptions } from "../verify/engine.js";
import { requestOf, type AskJson } from "./llm.js";

type Models = Record<string, Model | MachineModel>;

export function proposeUserPrompt(prose: string, features: Feature[], previous?: Proposal, models?: Models): string {
  return requestOf("proposeAsk", prose, features, previous, models).user;
}

/** The models a view may name, with their fields. */
export function viewModels(models?: Models): { name: string; inputs: string[]; outputs: string[] }[] {
  return call("viewModels", models);
}

/** The intents reviewed in the previous extraction, as the request shows them. */
export function previousReviewedIntents(p: Proposal): Record<string, unknown>[] {
  return call("previousReviewedIntents", p);
}

/** The extract step: prose to an open proposal. */
export async function extractProposal(ask: AskJson, input: ProposeInput): Promise<Proposal> {
  const out = await ask(requestOf("proposeAsk", input.prose, input.features, input.previous, input.models));
  return proposalFromExtraction(input, out as ProposeOut);
}

export function recombineUserPrompt(p: Proposal, feature: string, instructions?: string): string {
  return requestOf("recombineAsk", p, feature, instructions).user;
}

/** Ask for a stale `after` again; pass the result to ProposalReview.rewriteAfter(). */
export async function recombineAfter(ask: AskJson, p: Proposal, feature: string, instructions?: string): Promise<{ name: string; after: string }> {
  return (await ask(requestOf("recombineAsk", p, feature, instructions))) as { name: string; after: string };
}

export function deriveProofsUserPrompt(p: Proposal, features: Feature[], models: Models, subjects: string[]): string {
  return requestOf("deriveProofsAsk", p, features, models, subjects).user;
}

/** The derive step: pending proofs for the approved intents, or decisions that send the proposal back to review. */
export async function deriveProofs(ask: AskJson, p: Proposal, features: Feature[], setup: ProofSetup, opts: VerifyOptions = {}): Promise<Proposal> {
  const out = await ask(requestOf("deriveProofsAsk", p, features, setup.models, setup.subjects));
  return proofsFromDerivation(p, features, setup, out as DeriveV1Out, opts);
}

export function deriveFeatureProofsUserPrompt(targets: Feature[], features: Feature[], models: Models, subjects: string[]): string {
  return requestOf("deriveFeatureProofsAsk", targets.map((f) => f.slug), features, models, subjects).user;
}

/** The derive step for established features: pending proofs, numbered inside each feature, or the reason it cannot be proved. */
export async function deriveFeatureProofs(ask: AskJson, features: Feature[], ids: string[] | undefined, setup: ProofSetup): Promise<FeatureDerivation> {
  const targets = featureTargets(features, ids).map((f) => f.slug);
  if (!targets.length) return { features: [], derived: [], unprovable: [] };
  const out = await ask(requestOf("deriveFeatureProofsAsk", targets, features, setup.models, setup.subjects));
  return proofsFromFeatures(features, targets, setup, out as FeatureDeriveOut);
}

export function quoteProofsUserPrompt(targets: QuoteTarget[]): string {
  return requestOf("quoteProofsAsk", targets).user;
}

/** The derive step's backfill: quotes for every established proof that has none. Only `because` changes. */
export async function quoteProofs(ask: AskJson, features: Feature[], proposals: Proposal[]): Promise<QuoteBackfill> {
  const targets = quoteTargets(features, proposals);
  if (!targets.length) return { features: [], quoted: [] };
  return quotesFromAnswer(features, targets, (await ask(requestOf("quoteProofsAsk", targets))) as QuoteProofsOut);
}
