import type { RunRecord } from "../../../../sdks/typescript/src/workspace.ts";

/** What the app loads from the workspace, and the review actions it sends: the server's own types (`lastro ui`). */
export type { HandoffTurn, ReviewAction, ReviewResult, WorkspaceSnapshot } from "../../../../sdks/typescript/src/ui/server.ts";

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
