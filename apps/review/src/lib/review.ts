import { countedApprovals, type Proposal, type ProposalIntent, type ProofEntry, type Feature } from "@lastro/sdk";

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
  for (const u of features) for (const pf of u.proofs) m.set(pf.id, pf);
  for (const p of proposals) for (const pf of p.proofs) if (!m.has(pf.id)) m.set(pf.id, pf);
  return m;
}

/** The short id of an intent inside its proposal: "P-001.I-07" → "I-07". */
export const shortId = (id: string) => id.replace(/^P-[^.]+\./, "");

/** Changes were requested on an intent: a thread on it is open (D4: a thread that blocks). */
export const changesRequested = (p: Proposal, it: ProposalIntent) => p.threads.some((t) => t.on === it.id && !t.resolved);

/**
 * An intent's dot in the side menu (P-024): red when changes are requested or it is rejected, else green when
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
  return p.threads.some((t) => t.on === it.id && (t.by === reviewer || t.comments.some((c) => c.by === reviewer)));
}

export function counts(p: Proposal) {
  const c = { proposed: 0, approved: 0, amended: 0, rejected: 0, settled: 0 };
  for (const it of p.intents) {
    c[it.status]++;
    if (settled(p, it)) c.settled++;
  }
  return c;
}
