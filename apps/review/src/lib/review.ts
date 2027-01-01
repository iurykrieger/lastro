import { affectOf, countedApprovals, isAgentName, reviewProposal, type Proposal, type ProposalIntent, type ProofEntry, type Feature, type Thread } from "@lastro/sdk";

export const need = (p: Proposal) => Math.max(1, p.policy.approvals);

/** Whether this reviewer may approve under the proposal's policy (the SDK refuses otherwise). */
export function mayApprove(p: Proposal, reviewer: string): boolean {
  return !!reviewer && (p.policy.submitterCanApprove || reviewer !== p.submittedBy);
}

/** An intent is settled once it is rejected, or approved or amended with enough counted approvals. */
export function settled(p: Proposal, it: ProposalIntent): boolean {
  return it.status === "rejected" || countedApprovals(p, it).length >= need(p);
}

/** The intent still waits for this reviewer's approval. */
export function waitsFor(p: Proposal, it: ProposalIntent, reviewer: string): boolean {
  return !settled(p, it) && mayApprove(p, reviewer) && !it.approvals.includes(reviewer);
}

export const reviewOpen = (p: Proposal) => p.status === "open" || p.status === "changes-requested";

/** An intent waits for this reviewer's approval, or a decision of a proposal still in review waits for an answer. */
export function waitingFor(p: Proposal, reviewer: string): boolean {
  if (!reviewer) return false;
  return p.intents.some((i) => waitsFor(p, i, reviewer)) || (reviewOpen(p) && p.decisions.some((d) => d.chosen === undefined));
}

/** Every proof in the workspace by id: regression proofs of features, then the proposal's own. */
export function proofIndex(features: Feature[], proposals: Proposal[] = []): Map<string, ProofEntry> {
  const m = new Map<string, ProofEntry>();
  for (const u of features) for (const pf of u.proofs) m.set(pf.slug, pf);
  for (const p of proposals) for (const pf of p.proofs) if (!m.has(pf.slug)) m.set(pf.slug, pf);
  return m;
}

/** The short id of an intent inside its proposal: "review-from-the-chat.I7" → "I7". */
export const shortId = (id: string) => id.replace(/^[^.]+\./, "");

/** An open thread that asks for a change; one without a type, as the older ones, does too. A question changes nothing. */
export const asksChange = (t: Thread) => !t.resolved && t.type !== "question";

/** Changes were requested on an intent (D4: a thread that blocks). */
export const changesRequested = (p: Proposal, it: ProposalIntent) => p.threads.some((t) => t.on === it.id && asksChange(t));

/** The open threads on an intent whose last word is the agent's: they wait for the reviewer. */
export const agentAnswered = (p: Proposal, it: ProposalIntent) => p.threads.filter((t) => t.on === it.id && !t.resolved && isAgentName(t.comments.at(-1)?.by ?? "")).length;

/**
 * An intent's dot in the side menu (P24): red when changes are requested or it is rejected, else green when
 * approved, else amber when it waits for the current reviewer, else gray.
 */
export function toneOf(p: Proposal, it: ProposalIntent, reviewer: string): "red" | "green" | "amber" | "gray" {
  if (it.status === "rejected" || changesRequested(p, it)) return "red";
  if (settled(p, it)) return "green";
  if (waitsFor(p, it, reviewer)) return "amber";
  return "gray";
}

/** The current reviewer acted on the intent: approved, amended, rejected it, or requested changes on it. */
export function actedOn(p: Proposal, it: ProposalIntent, reviewer: string): boolean {
  if (!reviewer) return false;
  if (it.approvals.includes(reviewer)) return true;
  if (it.status === "rejected" && it.approvals.length === 0) return true;
  return p.threads.some((t) => t.on === it.id && t.type !== "question" && (t.by === reviewer || t.comments.some((c) => c.by === reviewer)));
}

export type LeftOutWhy = "amended" | "thread" | "stale";
export interface ApprovalBatch {
  /** The intents one click approves. */
  approve: ProposalIntent[];
  /** Intents that wait for this reviewer but are to be seen one by one, and why. */
  leftOut: { intent: ProposalIntent; why: LeftOutWhy }[];
}

/**
 * What approving everything at once covers, in the proposal or in one feature: the intents that wait for this reviewer,
 * except those another reviewer amended, those with an open thread, and those of a feature whose text is stale
 * (rewriting it would clear the approval).
 */
export function approvalBatch(p: Proposal, reviewer: string, feature?: string): ApprovalBatch {
  const batch: ApprovalBatch = { approve: [], leftOut: [] };
  if (!reviewOpen(p) || isAgentName(reviewer)) return batch;
  for (const it of p.intents) {
    if ((feature && !affectOf(it, feature)) || !waitsFor(p, it, reviewer)) continue;
    const why = it.status === "amended" ? "amended" : p.threads.some((t) => t.on === it.id && !t.resolved) ? "thread" : p.features.some((c) => affectOf(it, c.feature) && c.stale) ? "stale" : undefined;
    if (why) batch.leftOut.push({ intent: it, why });
    else batch.approve.push(it);
  }
  return batch;
}

/** What the proposal still needs once the batch is approved, besides the intents the batch leaves out. */
export function stillMissing(p: Proposal, reviewer: string, batch: ApprovalBatch) {
  const after = reviewProposal(p, reviewer).approve(...batch.approve.map((i) => i.id)).done();
  const out = new Set(batch.leftOut.map((x) => x.intent.id));
  return {
    approvals: after.intents.filter((i) => !settled(after, i) && !out.has(i.id)).length,
    decisions: after.decisions.filter((d) => d.chosen === undefined).length,
    threads: after.threads.filter((x) => !x.resolved).length,
  };
}

export function counts(p: Proposal) {
  const c = { proposed: 0, approved: 0, amended: 0, rejected: 0, settled: 0 };
  for (const it of p.intents) {
    c[it.status]++;
    if (settled(p, it)) c.settled++;
  }
  return c;
}
