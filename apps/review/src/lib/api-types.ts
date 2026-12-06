import type { RunRecord } from "../../../../sdks/typescript/src/workspace.ts";

/** What the app loads from the workspace, and the review actions it sends: the server's own types (`lastro ui`). */
export type { HandoffTurn, ReviewAction, ReviewResult, WorkspaceSnapshot } from "../../../../sdks/typescript/src/ui/server.ts";

/** One `lastro prove` run, as `<id>-<slug>.runs.jsonl` keeps it (lastro/workspace's RunRecord). */
export type ProofRunRecord = RunRecord;
