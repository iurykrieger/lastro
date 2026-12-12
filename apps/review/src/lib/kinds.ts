// Intent kinds in the review app (P-025): the labels of Lastro's fixed kinds, and what an intent's demonstrations still
// lack of what its kinds require. Pure, so the subject (apps/review/subjects/kinds.mjs) checks the same rules the app draws.
import { requiredDemonstrations, type Demonstration, type DemonstrationKind, type IntentKind } from "@lastro/sdk";

export const INTENT_KIND_LABEL: Record<IntentKind, [string, string]> = {
  ui: ["UI", "UI"],
  flow: ["Flow", "Fluxo"],
  data: ["Data structure", "Estrutura de dados"],
  logic: ["Logic", "Lógica"],
  lifecycle: ["Lifecycle", "Ciclo de vida"],
  integration: ["Integration", "Integração"],
  api: ["API", "API"],
  command: ["Command", "Comando"],
  tests: ["Tests", "Testes"],
};

type Demo = Pick<Demonstration, "kind" | "status">;

/**
 * The required types with no demonstration of that type at all: each gets a tab of its own marked as not generated.
 * A required type tried and failed (or skipped) already has its tab.
 */
export function missingTabs(kinds: readonly string[] | undefined, demos: readonly Demo[]): DemonstrationKind[] {
  return requiredDemonstrations(kinds).filter((k) => !demos.some((d) => d.kind === k));
}

/** True when one of the required types has no built demonstration: the intent's red mark in the side menu. */
export function lacksRequired(kinds: readonly string[] | undefined, demos: readonly Demo[]): boolean {
  return requiredDemonstrations(kinds).some((k) => !demos.some((d) => d.kind === k && d.status === "built"));
}
