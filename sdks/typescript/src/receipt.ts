/**
 * The receipt: what was proved, what was trusted, what is only evidenced,
 * and where proof stops. Meant to be pasted into a pull request.
 */
import { call } from "./engine.js";
import type { ProofPlan, VerificationReport } from "./types.js";

export function renderReceipt(report: VerificationReport, plan?: ProofPlan): string {
  return call("renderReceipt", report, plan);
}

