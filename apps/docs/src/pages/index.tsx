import type { ComponentType } from "react";
import { Installation, Introduction, Quickstart } from "./start";
import { Bootstrap } from "./bootstrap";
import { ExampleBugs, ExampleLogin, ExampleReview, ExampleShipping, ExampleTrust, ExamplesOverview } from "./examples";
import { ConceptDecisions, ConceptIntents, ConceptPipeline, ConceptProposals, ConceptReceipts, ConceptReview, ConceptSpec, ConceptVerdicts } from "./concepts";
import { CliLlm, CliOverview, CliWorkspace } from "./cli";
import { ConceptNotation } from "./notation";
import { PluginAgents, PluginDesktop, PluginReviewApp } from "./plugins";
import { SdkDotnet, SdkGo, SdkInterop, SdkTests, SdkTypeScript } from "./sdks";
import { RefDataModel, RefEngine, RefLsl } from "./reference";
import { RuntimeDrivers, RuntimeEvidence, RuntimeFeatureMap, RuntimeStateMachines } from "./runtime";

/** Slug → page. Every slug in content/nav.ts must have a page here (the e2e tests visit them all). */
export const PAGE_COMPONENTS: Record<string, ComponentType> = {
  introduction: Introduction,
  installation: Installation,
  quickstart: Quickstart,
  bootstrap: Bootstrap,
  "examples/overview": ExamplesOverview,
  "examples/shipping": ExampleShipping,
  "examples/login": ExampleLogin,
  "examples/bugs": ExampleBugs,
  "examples/review": ExampleReview,
  "examples/trust": ExampleTrust,
  "concepts/pipeline": ConceptPipeline,
  "concepts/intents": ConceptIntents,
  "concepts/review": ConceptReview,
  "concepts/decisions": ConceptDecisions,
  "concepts/spec": ConceptSpec,
  "concepts/notation": ConceptNotation,
  "concepts/verdicts": ConceptVerdicts,
  "concepts/receipts": ConceptReceipts,
  "concepts/proposals": ConceptProposals,
  "runtime/feature-map": RuntimeFeatureMap,
  "runtime/state-machines": RuntimeStateMachines,
  "runtime/drivers": RuntimeDrivers,
  "runtime/evidence": RuntimeEvidence,
  "cli/overview": CliOverview,
  "cli/workspace": CliWorkspace,
  "cli/llm": CliLlm,
  "plugins/agents": PluginAgents,
  "plugins/review-app": PluginReviewApp,
  "plugins/desktop": PluginDesktop,
  "sdks/typescript": SdkTypeScript,
  "sdks/go": SdkGo,
  "sdks/dotnet": SdkDotnet,
  "sdks/tests": SdkTests,
  "sdks/interop": SdkInterop,
  "reference/lsl": RefLsl,
  "reference/data-model": RefDataModel,
  "reference/engine": RefEngine,
};
