import { PROPOSAL_STAGES, STAGE_LABELS, proposalStage, type Proposal, type ProposalStageName } from "@lastro/sdk";
import type { StageStep, StepBack } from "@lastro/ui/components/stage-steps";
import type { ProofRunRecord, WorkspaceSnapshot } from "./api-types";
import { plural, t } from "./i18n";
import { counts } from "./review";
import { tabOfStage } from "./tabs";

type StageRecords = WorkspaceSnapshot["stages"][string];

const day = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** When the proposal last entered a stage: its stage log, else its proof runs (testing, done); none before the log began. */
function enteredAt(stage: ProposalStageName, log: StageRecords, runs: ProofRunRecord[]): string | undefined {
  const own = [...log].reverse().find((r) => r.stage === stage);
  if (own) return own.at;
  if (stage === "testing") return runs[0]?.at;
  if (stage === "done") return runs.find((r) => r.ok)?.at;
  return undefined;
}

/** What a stage holds: the intents settled out of all in review, the proofs passing out of all in testing. */
function detailOf(stage: ProposalStageName, p: Proposal): string | undefined {
  switch (stage) {
    case "proposed":
      return plural(p.intents.length, "{n} intent", "{n} intents");
    case "in-review":
      return t("{settled}/{total} intents settled", { settled: counts(p).settled, total: p.intents.length });
    case "implementing":
      return p.proofs.length ? plural(p.proofs.length, "{n} proof derived", "{n} proofs derived") : undefined;
    case "testing": {
      const o = p.lastRun?.outcomes.filter((x) => x.role !== "superseded");
      return o?.length ? t("{passed}/{total} proofs passing", { passed: o.filter((x) => x.passed).length, total: o.length }) : undefined;
    }
    case "done": {
      const s = proposalStage(p);
      return s.outcome ? t(s.outcome) : undefined;
    }
  }
}

/** The proposal's stages as the kit's StageSteps draws them, with the latest step back to review. */
export function stagesOf(p: Proposal, log: StageRecords = [], runs: ProofRunRecord[] = []) {
  const now = proposalStage(p);
  const k = (PROPOSAL_STAGES as readonly string[]).indexOf(now.stage);
  const steps: StageStep[] = PROPOSAL_STAGES.map((stage, i) => {
    const state = i < k ? "done" : i === k ? "current" : "todo";
    const at = i <= k ? enteredAt(stage, log, runs) : undefined;
    return { id: stage, label: t(STAGE_LABELS[stage]), state, ...(at ? { when: day(at) } : {}), ...(i <= k ? { detail: detailOf(stage, p) } : {}) };
  });
  // The latest step back, while the proposal has not moved past the stage it came back to.
  let back: StepBack | undefined;
  const last = [...log].reverse().findIndex((r) => r.back);
  if (last >= 0) {
    const i = log.length - 1 - last;
    const to = log[i]!;
    const from = log[i - 1];
    if (from && to.stage === now.stage) back = { from: from.stage, to: to.stage, label: t("Sent back from {stage} on {day}: intents need review again.", { stage: t(STAGE_LABELS[from.stage as ProposalStageName] ?? from.stage), day: day(to.at) }) };
  }
  return { stage: now, steps, back, label: `Stages of ${p.slug}: ${steps.map((s) => `${s.label} ${s.state}`).join(", ")}${now.closed ? ", closed" : ""}` };
}

/** Where selecting a stage leads: the review, the proofs or the summary. */
export const stageTarget = (p: Proposal, stage: string): string => `proposals/${p.slug}/${tabOfStage(stage)}`;
