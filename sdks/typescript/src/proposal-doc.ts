/**
 * A proposal's versioned text, docs/proposals/<slug>.md: the prose as written, then a generated part with its
 * intents and, once applied, the ids of the features it changed and the proofs it produced. The proposal never copies
 * a feature: the features and their proofs live only in their folders.
 */
import { call } from "./engine.js";
import { type Proposal } from "./proposal.js";

/** The line that starts the generated part. Everything above it is the prose. */
export const GENERATED_MARK = "<!-- lastro: generated below from the proposal; edit the prose above -->";

/** The prose of a proposal's Markdown: the text above the generated part. */
export function proseOf(md: string): string {
  return call("proseOf", md);
}

/** The Markdown kept for a proposal: its prose, its intents and, once applied, what it changed (by slug). */
export function proposalMarkdown(p: Proposal): string {
  return call("proposalMarkdown", p);
}
