import type { ProofEntry, ProofOutcome, Proposal } from "@lastro/sdk";
import type { ProofRunRecord } from "./api-types";

/** A proof's kind, as its tag names it (P-024): only Formal says proved. */
export type ProofKind = "formal" | "sampled" | "scenario" | "e2e" | "empirical";

export const KIND_LABEL: Record<ProofKind, string> = {
  formal: "Formal",
  sampled: "Sampled",
  scenario: "Scenario",
  e2e: "End-to-end",
  empirical: "Empirical",
};

/**
 * Formal: checked over every input of a finite domain. Sampled: generated inputs of a domain too large to cover.
 * Scenario: a Given/When/Then example. End-to-end: a test that drives the app or the command line. Empirical: any
 * other check only running the code can make.
 */
export function kindOf(pf: ProofEntry, outcome?: ProofOutcome): ProofKind {
  switch (pf.check.kind) {
    case "scenario":
      return "scenario";
    case "driven":
      return "e2e";
    case "property":
      return "sampled";
    case "clause":
    case "machine": {
      const v = outcome?.verdict ?? pf.verdict;
      if (v === "evidenced" || v === "weak") return "sampled";
      return pf.evidence === "empirical" ? "empirical" : "formal";
    }
    default:
      return "empirical";
  }
}

export type Result = "passing" | "failing" | "not-run";

/** A proof's result in the last run: passing, failing or not run. */
export function resultOf(pf: ProofEntry, outcome?: ProofOutcome): Result {
  if (outcome) return outcome.verdict === "not-run" ? "not-run" : outcome.passed ? "passing" : "failing";
  return pf.status === "passed" ? "passing" : pf.status === "failed" ? "failing" : "not-run";
}

/** Each proof's outcome in the last run that has one. */
export function lastOutcomes(p: Proposal, runs: ProofRunRecord[]): Map<string, ProofOutcome> {
  const m = new Map<string, ProofOutcome>();
  for (const o of p.lastRun?.outcomes ?? []) m.set(o.proof, o);
  for (const r of runs) for (const o of r.outcomes) m.set(o.proof, o);
  return m;
}

/** One payload a proof was checked with: an input, the output expected and the output observed. */
export interface Payload {
  label: string;
  input: unknown;
  expected: unknown;
  observed?: unknown;
  ok: boolean | undefined;
}

/** What the code did on the counterexample: its output, or the error it threw. */
export const happened = (c: { output?: unknown; error?: string }) => (c.error !== undefined ? `threw ${JSON.stringify(c.error)}` : JSON.stringify(c.output));

/** The payloads of a proof: its scenario or driven steps, and the counterexample of a failing run first. */
export function payloadsOf(pf: ProofEntry, outcome?: ProofOutcome): Payload[] {
  const out: Payload[] = [];
  const ran = outcome && outcome.verdict !== "not-run";
  if (outcome?.counterexample) out.push({ label: "Counterexample", input: outcome.counterexample.input, expected: "the rule holds", observed: outcome.counterexample.error !== undefined ? { error: outcome.counterexample.error } : outcome.counterexample.output, ok: false });
  const c = pf.check;
  if (c.kind === "scenario") out.push({ label: "Scenario", input: c.input, expected: c.expect, observed: ran && outcome.passed ? c.expect : undefined, ok: ran ? outcome.passed : undefined });
  if (c.kind === "driven")
    c.steps.forEach((s, n) => out.push({ label: `Step ${n + 1}`, input: s.input, expected: s.expect, observed: ran && outcome.passed ? s.expect : undefined, ok: ran ? outcome.passed : undefined }));
  if (c.kind === "property") c.actions.forEach((a, n) => out.push({ label: `Action ${n + 1}`, input: a, expected: "the invariant holds", ok: ran ? outcome.passed : undefined }));
  return out.sort((a, b) => (a.ok === false ? -1 : 0) - (b.ok === false ? -1 : 0));
}

/** The runs a proof took to first pass, and the run it passed in (undefined when it never passed). */
export function firstPass(proof: string, runs: ProofRunRecord[]): { run?: number; tries: number } {
  let tries = 0;
  for (const r of runs) {
    const o = r.outcomes.find((x) => x.proof === proof);
    if (!o) continue;
    tries++;
    if (o.passed) return { run: r.run, tries };
  }
  return { tries };
}
