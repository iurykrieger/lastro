export * from "./types.js";
export { L, evaluate, holds, show, validateExpr, freeVars, toSmtLib, LslError, OPS } from "./spec/expr.js";
export type { Expr, Op } from "./spec/expr.js";
export { renderProof, notationExpr, notationValue, notationVar, conditionsOf, conditionCount, scenarioLine } from "./spec/notation.js";
export type { RenderableProof, RenderedProof } from "./spec/notation.js";
export { D, domainSize, spaceSize, enumerateSpace, inDomain } from "./spec/domain.js";
export type { Domain } from "./spec/domain.js";
export {
  createArtifact,
  review,
  Review,
  approve,
  reopen,
  isApproved,
  pendingReview,
  approvedIntents,
  carryReview,
  raiseDecisions,
  requiredApprovals,
  approvalCount,
  canonicalJson,
  hashOf,
  ArtifactError,
} from "./artifact.js";
export type { IntentDraft, DecisionDraft } from "./artifact.js";
export { checkPlan, validatePlan, PlanError } from "./plan.js";
export { verify, explainRun, checkConsistency } from "./verify/engine.js";
export type { VerifyOptions, ClauseExplanation, ClauseStatus } from "./verify/engine.js";
export { renderReceipt } from "./receipt.js";
export { StaticExtractor, StaticDeriver } from "./llm/interfaces.js";
export {
  LlmIntentExtractor,
  LlmProofDeriver,
  LlmGapReviewer,
  GAP_REVIEW_SYSTEM,
  GAP_REVIEW_SCHEMA,
  EXTRACT_SYSTEM,
  EXTRACT_SCHEMA,
  DERIVE_SYSTEM,
  DERIVE_SCHEMA,
  extractUserPrompt,
  deriveUserPrompt,
  artifactFromExtraction,
  planFromDerivation,
} from "./llm/llm.js";
export type { AskJson, ExtractOut, DeriveOut, Gap } from "./llm/llm.js";
export { createLastro, failuresOf, specGapsOf, agentFeedback } from "./lastro.js";
export type { Lastro, LastroOptions, Spec, Proof, ProofFailure } from "./lastro.js";
export type { IntentExtractor, ProofDeriver } from "./llm/interfaces.js";
export { RUST_PROVER_MISSING, loadRustProver, tabulate } from "./rust.js";
export type { RustProver, RustProofReport, RustClauseProof, Row, RustMachineReport, StepRow } from "./rust.js";
export {
  CHANGE_KINDS,
  DEFAULT_POLICY,
  SLUG,
  ProposalError,
  ProposalReview,
  anchor,
  applyProposal,
  waiveNotRun,
  waivableOf,
  blockingOf,
  approveProposal,
  baselineOf,
  carryProposalReview,
  featureSlugOf,
  countedApprovals,
  fileNameOf,
  forwardIntents,
  isProposalApproved,
  liveChanges,
  featureIdOf,
  proposalIdOf,
  proofIdOf,
  slugOfId,
  passedProofs,
  pendingProposal,
  proofsFromDerivation,
  proposalFeedback,
  proposalFromExtraction,
  proveProposal,
  readPolicy,
  regress,
  correctProblem,
  reviewProposal,
  runProofs,
  machinesAgree,
  supersedesOf,
  withStatus,
  PROPOSAL_STAGES,
  STAGE_LABELS,
  isReviewStarted,
  proposalStage,
  stageLine,
} from "./proposal.js";
export type {
  Applied,
  ChangeKind,
  DeriveV1Out,
  ProofCheck,
  ProofEntry,
  ProofOutcome,
  ProofReplacement,
  ProofSetup,
  Proposal,
  ProposalDecision,
  ProposalIntent,
  IntentSentence,
  PreviousWording,
  ProposalIntentStatus,
  ProposalPolicy,
  ProposalRun,
  Waiver,
  ProposalStatus,
  ProposalStage,
  ProposalStageName,
  ProposeInput,
  ProposeOut,
  RunOptions,
  Thread,
  ThreadComment,
  Feature,
  FeatureChange,
} from "./proposal.js";
export {
  PROPOSE_SYSTEM,
  PROPOSE_SCHEMA,
  RECOMBINE_SYSTEM,
  RECOMBINE_SCHEMA,
  DERIVE_PROOFS_SYSTEM,
  DERIVE_PROOFS_SCHEMA,
  DERIVE_FEATURE_PROOFS_SYSTEM,
  DERIVE_FEATURE_PROOFS_SCHEMA,
  deriveFeatureProofsUserPrompt,
  deriveFeatureProofs,
  proposeUserPrompt,
  previousReviewedIntents,
  viewModels,
  PREVIOUS_PROBLEM_RULE,
  REVIEWED_INTENTS_RULE,
  recombineUserPrompt,
  deriveProofsUserPrompt,
  extractProposal,
  recombineAfter,
  deriveProofs,
  QUOTE_PROOFS_SYSTEM,
  QUOTE_PROOFS_SCHEMA,
  quoteProofsUserPrompt,
  quoteProofs,
} from "./llm/proposal.js";
// Proofs derived straight from the established features.
export { featureTargets, proofsFromFeatures, proveFeatures, isFeatureList, FEATURE_FEEDBACK_NOTE, quoteTargets, quotesFromAnswer, conditionLines } from "./feature-proofs.js";
export type { FeatureDeriveOut, FeatureDerivation, FeatureRun, QuoteTarget, QuoteProofsOut, QuoteBackfill } from "./feature-proofs.js";
// Bootstrap (pure). Reading the repository from disk is Node-only: import it from "lastro/scan".
export { proposalFromSurvey, renderSurveyReport, modelProblems, digestHash, isBootstrap, setupOf, suggestScopes, BOOTSTRAP_FEEDBACK_NOTE } from "./bootstrap.js";
export type { RepoDigest, RepoFile, RepoTest, RepoCommit, RepoManifest, RepoArea, ProposalOrigin, Grounds, ProposalSetup, SubjectDecl, SurveyOut, SurveyInput } from "./bootstrap.js";
export { SURVEY_SYSTEM, SURVEY_SCHEMA, surveyUserPrompt, surveyProposal } from "./llm/bootstrap.js";
export type { Excerpt } from "./llm/bootstrap.js";
export { BLOCK_MARKS, checkView, checkViews, LAYOUT_BLOCKS, VIEW_KINDS, VIEW_SCHEMA, type BlockMark, type IntentView, type LayoutBlock, type LayoutBlockKind, type ViewEdge, type ViewKind, type ViewNode, type ViewOut } from "./views.js";
// The feature map: surfaces and dependencies.
export { featureMap, affectedBy, renderFeatureMap, surfaceProblems, mergeLinks, FeatureMapError, SURFACE_KINDS } from "./features.js";
export type { Surface, SurfaceKind, FeatureLinks, FeatureMap, MapEntry } from "./features.js";
// State-machine proofs and statecharts.
export { exploreMachine, statechart, mermaidStatechart, tableStep, machineProblems, machineClauseProblems, stepModel, stateModel, isMachine, MachineError, modelStep, conformance } from "./machine.js";
export type { MachineModel, MachineClause, MachineStep, MachineEvent, MachineReport, MachineClauseResult, MachineOptions, Statechart, StatechartRegion, Conformance } from "./machine.js";
// SMT over LSL models (the solver itself runs from "lastro/solver", Node only).
export { definedClauseScript, inductionScript, boundedScript, boundedPath, canonicalBounded, stepClauseScript, machineChoices, parseValues, smtTerm, SmtUnsupported } from "./smt.js";
export type { SmtSolver, SmtAnswer, DefinedModel, SmtMachine } from "./smt.js";
// Before and after snapshots, unexpected changes and sign-offs. Driving the application is Node-only: "lastro/drive".
export { snapshotKinds, sideOf, snapshotPath, flattenSchema, flattenTables, structuralDiff, inferSchema, modelContract, exampleInputs, changedRows, unexpectedChanges, reviewDue, EXAMPLES_LIMIT } from "./snapshots.js";
export type { SnapshotKind, SnapshotSide, SnapshotRecord, Comparison, FieldChange, ExampleRow, UnexpectedChange, SignOff } from "./snapshots.js";
export { affectsOf, affectOf, judgmentIntents, dueOf, formalCoverage } from "./proposal.js";
export type { AffectOut, IntentAffect } from "./proposal.js";
export type { LinksOut } from "./proposal.js";
export { intentEvidence, comparisonView } from "./review-evidence.js";
export type { IntentEvidence } from "./review-evidence.js";
export { proposalFromSurfaces, featuresWithoutSurfaces, SURFACES_SYSTEM, SURFACES_SCHEMA, surfacesUserPrompt } from "./surfaces.js";
export type { SurfacesOut, SurfacesInput } from "./surfaces.js";
export { formalOf, machineClauseOf } from "./proposal.js";
export { DEMONSTRATE_SYSTEM, DEMONSTRATE_SCHEMA, DEMONSTRATION_KINDS, demonstrate, demonstrateTargets, demonstrateUserPrompt, checkDemonstrations, mergeDemonstrations, skipDemonstrations, demonstrationFolder, demonstrationGuides, type DemonstrationGuide, type Demonstration, type DemonstrationKind, type DemonstrationSet, type DemonstrationSetup, type DemonstrationStep, type DemonstrationTool, type DemonstrateOut, type DemonstrateTarget, type ExampleRow as DemonstrationExampleRow } from "./demonstrate.js";
export { INTENT_KINDS, KIND_REQUIRES, DEFAULT_GUIDES_FOLDER, isIntentKind, requiredDemonstrations, type IntentKind } from "./kinds.js";
export type { DrivenStep, DriveRunner, DrivenOutcome } from "./proposal.js";
export { DEFAULT_LANGUAGE, SHIPPED_LANGUAGES, LANGUAGE_NAMES, LANGUAGE_RULE, CLI_MESSAGES, isLanguageTag, normalizeLanguage, resolveLanguage, languageSystem, languageAsk, localizeMessage, localizeBody, languageOf, withLanguage, recordTranslatedRead, type LanguageChoice, type ShippedLanguage, type TranslatedRead } from "./language.js";
export { approvesEverything, citesItem, recordChatAnswer, type ChatAnswer } from "./chat.js";
export { sentences, lineDiff, featureDiff } from "./sentences.js";
export { BUNDLE_FORMAT, buildBundle, checkBundle, bundleHash, bundleText, bundleFileName, proposalFileOf, toBase64, fromBase64 } from "./bundle.js";
export type { BundleFile, ProposalBundle, LocalFile } from "./bundle.js";
export { draftProposal, draftSlug, isMutable, isSealed, linkPullRequests, revisionOf, unapplyProposal, withRevision, PULL_REQUEST_STATES } from "./lifecycle.js";
export type { AppliedFrom, PullRequestLink, PullRequestState, Revision, RevisionIntent } from "./lifecycle.js";
export { summarizeProposal, renderProposalSummary, SUMMARY_TEXTS } from "./summary.js";
export type { ProposalSummary, SummaryIntent, SummaryMark, SummaryProof, SummaryStatus } from "./summary.js";
export type { ProblemStatement } from "./proposal.js";
