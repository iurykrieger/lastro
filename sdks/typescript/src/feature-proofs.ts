/**
 * Proofs derived straight from the established features (`lastro derive --features`).
 *
 * A feature's description was already reviewed: it is the behavior the code has today. These proofs need no
 * proposal and no intents. They are numbered inside their feature (`F-003.PF-01`), start pending, and become
 * regression tests once they pass against the code (`lastro prove --features`). A failing one goes to the user:
 * the code is the reference, so either the description is wrong (a proposal fixes it) or the code has a bug.
 */
import { conditionCount, conditionsOf, notationFields, notationValue } from "./spec/notation.js";
import { show } from "./spec/expr.js";
import type { MachineModel } from "./machine.js";
import type { Model } from "./types.js";
import type { Proposal } from "./proposal.js";
import { becauseFromAnswer, checkFromAnswer, pad, passedProofs, ProposalError, runProofs, type ProofEntry, type ProofOutcome, type ProofSetup, type RunOptions, type Feature } from "./proposal.js";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UC_ID = /^F-\d+$/;

/** The derive step's answer for features: proofs per feature, and the features the models cannot express. */
export interface FeatureDeriveOut {
  proofs: {
    feature: string;
    slug: string;
    name: string;
    description: string;
    model: string;
    subject: string;
    kind: "clause" | "scenario";
    requires: string;
    ensures: string;
    assumptions: string[];
    inputJson: string;
    expect: string;
    because?: string[];
  }[];
  unprovable: { feature: string; reason: string }[];
}

export interface FeatureDerivation {
  /** The target features with their new pending proofs (their earlier pending or failed ones are replaced). */
  features: Feature[];
  /** The new proofs, in order. */
  derived: ProofEntry[];
  /** Target features the models cannot express, with the reason. */
  unprovable: { feature: string; reason: string }[];
}

/** Printed with every failing feature proof: it never goes back to the code. */
export const FEATURE_FEEDBACK_NOTE =
  "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass.";

/**
 * The features `derive --features` works on: without ids, every feature with no passed proof; with ids, those
 * features, refusing any that already has passed proofs (its proofs change only through a proposal).
 */
export function featureTargets(features: Feature[], ids?: string[]): Feature[] {
  if (!ids?.length) return features.filter((u) => !passedProofs(u).length);
  const problems: string[] = [];
  const out: Feature[] = [];
  for (const id of ids) {
    const u = features.find((x) => x.id === id || x.slug === id);
    if (!u) problems.push(`no feature ${id}`);
    else if (passedProofs(u).length) problems.push(`${u.id} already has proofs; they change only through a proposal`);
    else if (!out.includes(u)) out.push(u);
  }
  if (problems.length) throw new ProposalError(problems);
  return out;
}

/** The next proof number inside a feature: after every `F-nnn.PF-nn` id it has had. */
function nextNumber(u: Feature): number {
  const nums = u.proofs.map((x) => x.id.match(new RegExp(`^${u.id}\\.PF-(\\d+)$`))?.[1]).filter((x): x is string => !!x).map(Number);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}

/**
 * Check the derive step's answer for `targets` and attach the pending proofs. Every target gets at least one proof
 * or is listed as unprovable; a proof or an unprovable entry for any other feature is refused, with every problem
 * listed. A target's earlier pending or failed proofs are replaced; numbering continues after them.
 */
export function proofsFromFeatures(features: Feature[], targets: string[], setup: ProofSetup, out: FeatureDeriveOut): FeatureDerivation {
  const problems: string[] = [];
  const wanted = new Set(targets);
  const byId = new Map(features.filter((u) => wanted.has(u.id)).map((u) => [u.id, u]));
  for (const t of targets) if (!byId.has(t)) problems.push(`no feature ${t}`);
  const next = new Map([...byId.values()].map((u) => [u.id, nextNumber(u)]));
  const slugs = new Map<string, Set<string>>();
  const derived: ProofEntry[] = [];
  for (const d of out.proofs ?? []) {
    const u = byId.get(d.feature);
    if (!u) {
      problems.push(`proof "${d.slug}": ${d.feature} is not one of the features to prove (${targets.join(", ") || "none"})`);
      continue;
    }
    const pid = `${u.id}.PF-${pad(next.get(u.id)!, 2)}`;
    next.set(u.id, next.get(u.id)! + 1);
    if (!SLUG.test(d.slug ?? "")) problems.push(`${pid}: slug "${d.slug}" is not kebab-case`);
    const seen = slugs.get(u.id) ?? new Set<string>();
    if (seen.has(d.slug)) problems.push(`${pid}: duplicate proof slug "${d.slug}"`);
    seen.add(d.slug);
    slugs.set(u.id, seen);
    const model = setup.models[d.model];
    if (!model) problems.push(`${pid}: unknown model "${d.model}" (declared: ${Object.keys(setup.models).join(", ") || "none"})`);
    if (!setup.subjects.includes(d.subject)) problems.push(`${pid}: unknown subject "${d.subject}" (declared: ${setup.subjects.join(", ") || "none"})`);
    if (!model) continue;
    const check = checkFromAnswer(pid, d, model, problems);
    if (!check) continue;
    const because = becauseFromAnswer(pid, d.because, check, u.description, problems);
    derived.push({ id: pid, slug: d.slug, name: d.name, description: d.description, feature: u.id, model: d.model, subject: d.subject, check, ...(because ? { because } : {}), status: "pending" });
  }
  const unprovable: { feature: string; reason: string }[] = [];
  for (const x of out.unprovable ?? []) {
    if (!byId.has(x.feature)) problems.push(`unprovable ${x.feature}: not one of the features to prove`);
    else if (!String(x.reason ?? "").trim()) problems.push(`unprovable ${x.feature}: needs a reason`);
    else unprovable.push({ feature: x.feature, reason: x.reason });
  }
  for (const t of byId.keys()) {
    const has = (out.proofs ?? []).some((d) => d.feature === t);
    const listed = unprovable.some((x) => x.feature === t);
    if (!has && !listed) problems.push(`${t}: no proof derived and not listed as unprovable`);
    if (has && listed) problems.push(`${t}: has proofs and is also listed as unprovable`);
  }
  if (problems.length) throw new ProposalError(problems);
  const updated = [...byId.values()].map((u) => {
    const v = structuredClone(u);
    const mine = derived.filter((x) => x.feature === u.id);
    if (mine.length || unprovable.some((x) => x.feature === u.id)) v.proofs = [...passedProofs(v), ...structuredClone(mine)];
    return v;
  });
  return { features: updated, derived, unprovable };
}

export interface FeatureRun {
  ok: boolean;
  outcomes: ProofOutcome[];
  /** Feature proofs (pending or failed before the run) that failed: they go to the user, never to the code. */
  failed: string[];
  /** Passed proofs that failed: regressions. */
  regressions: string[];
  /** Features that still have no passed proof. */
  unproved: string[];
  enginesAgree?: boolean;
  /** Set when a feature proof failed. */
  note?: string;
}

/**
 * Run every feature's pending and failed proofs (role "feature") together with every passed proof (role
 * "regression"). A feature proof that passes becomes passed, and from then on is a regression test; one that fails
 * becomes failed. Returns the features whose proofs changed.
 */
export async function proveFeatures(features: Feature[], o: RunOptions): Promise<{ features: Feature[]; run: FeatureRun }> {
  const proofs = features.flatMap((u) => u.proofs.map((proof) => ({ proof, role: proof.status === "passed" ? ("regression" as const) : ("feature" as const) })));
  const { outcomes, enginesAgree } = await runProofs(proofs, o);
  const byProof = new Map(outcomes.map((x) => [x.proof, x]));
  const changed: Feature[] = [];
  for (const u of features) {
    if (!u.proofs.some((x) => x.status !== "passed")) continue;
    const v = structuredClone(u);
    for (const pr of v.proofs) {
      if (pr.status === "passed") continue;
      const r = byProof.get(pr.id);
      if (!r) continue;
      pr.status = r.passed ? "passed" : "failed";
      pr.verdict = r.verdict;
      pr.evidence = r.verdict === "proved" ? "formal" : r.verdict === "not-run" ? "none" : "empirical";
    }
    changed.push(v);
  }
  const failed = outcomes.filter((x) => x.role === "feature" && !x.passed).map((x) => x.proof);
  const regressions = outcomes.filter((x) => x.role === "regression" && !x.passed).map((x) => x.proof);
  const after = features.map((u) => changed.find((c) => c.id === u.id) ?? u);
  const run: FeatureRun = {
    ok: !failed.length && !regressions.length && enginesAgree !== false,
    outcomes,
    failed,
    regressions,
    unproved: after.filter((u) => !passedProofs(u).length).map((u) => u.id),
    ...(enginesAgree !== undefined ? { enginesAgree } : {}),
    ...(failed.length ? { note: FEATURE_FEEDBACK_NOTE } : {}),
  };
  return { features: changed, run };
}

/** True when `ids` is a comma-separated list of feature ids (`F-003,F-016`). */
export const isFeatureList = (s: string | undefined): s is string => !!s && s.split(",").every((x) => UC_ID.test(x.trim()));

// ---------------------------------------------------------------------------
// Quotes for established proofs (lastro derive --quotes)
// ---------------------------------------------------------------------------

/** An established proof with no quotes, and the text its quotes must come from. */
export interface QuoteTarget {
  proof: ProofEntry;
  text: string;
}

export interface QuoteProofsOut {
  proofs: { proof: string; because: string[] }[];
}

export interface QuoteBackfill {
  /** The features whose proofs gained quotes. */
  features: Feature[];
  quoted: string[];
}

/** The condition lines of a proof in the readable notation, in the order its quotes follow. */
export function conditionLines(proof: ProofEntry, _model?: Model | MachineModel): string[] {
  // A prompt, so the one-line symbol notation (`show`) the other prompts use, not the readable notation.
  const c = proof.check;
  if (c.kind === "scenario") return [`given ${Object.keys(c.input).sort().map((k) => `in.${k} = ${notationValue(c.input[k]!)}`).join(", ")}; expect ${show(c.expect)}`];
  if (c.kind === "driven") return c.steps.map((s, i) => `step ${i + 1}: given ${notationFields(s.input)}; expect ${notationFields(s.expect)}`);
  if (c.kind === "property") return conditionsOf(c.invariant).map((e) => show(e));
  return [...(c.requires ? conditionsOf(c.requires) : []), ...conditionsOf(c.ensures)].map((e) => show(e));
}

/**
 * Every proof of the features with no quotes, with its text: the description of
 * the intent it checks (from the proposal that derived it), or else its feature's.
 */
export function quoteTargets(features: Feature[], proposals: Proposal[]): QuoteTarget[] {
  const intents = new Map(proposals.flatMap((p) => p.intents.map((i) => [i.id, i.description] as const)));
  return features.flatMap((u) => u.proofs.filter((x) => !x.because?.length).map((proof) => ({ proof, text: (proof.intent && intents.get(proof.intent)) || u.description })));
}

/** Check the quotes and attach them. The checks themselves never change. */
export function quotesFromAnswer(features: Feature[], targets: QuoteTarget[], out: QuoteProofsOut): QuoteBackfill {
  const problems: string[] = [];
  const byId = new Map(targets.map((t) => [t.proof.id, t]));
  const got = new Map<string, string[]>();
  for (const x of out.proofs ?? []) {
    const t = byId.get(x.proof);
    if (!t) {
      problems.push(`${x.proof}: not one of the proofs to quote`);
      continue;
    }
    if (!x.because?.length) {
      problems.push(`${x.proof}.because: needs ${conditionCount(t.proof.check)} quote(s), got 0`);
      continue;
    }
    const because = becauseFromAnswer(x.proof, x.because, t.proof.check, t.text, problems);
    if (because) got.set(x.proof, because);
  }
  for (const id of byId.keys()) if (!(out.proofs ?? []).some((x) => x.proof === id)) problems.push(`${id}: no quotes returned`);
  if (problems.length) throw new ProposalError(problems);
  const changed = features
    .filter((u) => u.proofs.some((x) => got.has(x.id)))
    .map((u) => ({ ...structuredClone(u), proofs: u.proofs.map((x) => (got.has(x.id) ? { ...structuredClone(x), because: got.get(x.id)! } : structuredClone(x))) }));
  return { features: changed, quoted: targets.filter((t) => got.has(t.proof.id)).map((t) => t.proof.id) };
}
