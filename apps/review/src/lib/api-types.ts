import type { Model, Proposal, UseCase } from "@lastro/sdk";
import type { RunRecord } from "../../../../sdks/typescript/src/workspace.ts";

/** What the app loads from the workspace. */
export interface WorkspaceSnapshot {
  /** The `.lastro/` folder the server reads and writes. */
  dir: string;
  /** The default reviewer: LASTRO_REVIEWER, else `git config user.name`. */
  reviewer: string;
  /** How "recombine" reaches the LLM: Claude (ANTHROPIC_API_KEY set) or a handoff file an agent answers. */
  llm: "anthropic" | "handoff";
  useCases: UseCase[];
  /** The models in config.json, by name. */
  models: Record<string, Model>;
  proposals: Proposal[];
  /** Each proposal's AI steps, from this machine's LLM handoff files; absent for a proposal run elsewhere. */
  transcripts: Record<string, HandoffTurn[]>;
  /** Each proposal's proof-run history (`<id>-<slug>.runs.jsonl`), oldest first. */
  runs: Record<string, ProofRunRecord[]>;
}

/** One `lastro prove` run, as `<id>-<slug>.runs.jsonl` keeps it (lastro/workspace's RunRecord). */
export type ProofRunRecord = RunRecord;

/** One review action, applied by the SDK's ProposalReview on the server. */
export type ReviewAction =
  | { type: "approve"; intent: string }
  | { type: "amend"; intent: string; description: string; note?: string }
  | { type: "reject"; intent: string; note: string }
  | { type: "answer"; decision: string; option: number }
  | { type: "comment"; on: string; text: string }
  | { type: "reply"; thread: string; text: string }
  | { type: "resolve"; thread: string }
  | { type: "rewrite"; useCase: string; after: string }
  | { type: "recombine"; useCase: string; instructions?: string }
  /** After the proof run: sign off an intent beyond proof (the after screenshots listed become references). */
  | { type: "signoff"; intent: string; references?: string[] }
  | { type: "request-changes"; intent: string; note: string }
  /** Accept an unexpected change (U1, U2...). */
  | { type: "accept"; change: string };

export interface ReviewResult {
  proposal: Proposal;
  note?: string;
}

/** One AI step of a proposal, as the handoff files keep it: the request and, once written, the answer. */
export interface HandoffTurn {
  /** The handoff id: `<step>-<hash of the request>`. */
  id: string;
  step: string;
  system: string;
  user: string;
  answer?: unknown;
}
