// Intent kinds (P-025): a fixed list Lastro defines, the same in every SDK. Each kind requires one type of
// demonstration; an intent's required demonstrations are the union of what its kinds require. How each demonstration
// is built is the repository's own business, written in its guides folder (docs/demonstrations/ by default).
import { DEMONSTRATION_KINDS, type DemonstrationKind } from "./demonstrate.js";

export const INTENT_KINDS = ["ui", "flow", "data", "logic", "lifecycle", "integration", "api", "command", "tests"] as const;
export type IntentKind = (typeof INTENT_KINDS)[number];

/** The type of demonstration each intent kind requires. */
export const KIND_REQUIRES: Record<IntentKind, DemonstrationKind> = {
  ui: "screenshot",
  flow: "recording",
  data: "data",
  logic: "examples",
  lifecycle: "statechart",
  integration: "sequence",
  api: "api",
  command: "terminal",
  tests: "terminal",
};

export const isIntentKind = (k: unknown): k is IntentKind => typeof k === "string" && (INTENT_KINDS as readonly string[]).includes(k);

/** The demonstrations an intent's kinds require: their union, without repeats, in DEMONSTRATION_KINDS order. */
export function requiredDemonstrations(kinds?: readonly string[]): DemonstrationKind[] {
  const want = new Set((kinds ?? []).filter(isIntentKind).map((k) => KIND_REQUIRES[k]));
  return DEMONSTRATION_KINDS.filter((k) => want.has(k));
}

/** The folder of the repository's demonstration guides, relative to its root, when .lastro/config.json names none. */
export const DEFAULT_GUIDES_FOLDER = "docs/demonstrations";
