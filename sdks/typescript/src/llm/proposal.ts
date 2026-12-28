/**
 * The two AI steps of proposal/v1, transport-free: prompts, JSON Schemas and
 * the calls that check the answers (see ../proposal.ts).
 *
 *   extract  prose + features (with their proofs) ─▶ intents, resulting features, decisions
 *            (also: recombine one feature's `after` from its remaining intents)
 *   derive   approved intents + models ─▶ pending proofs, or decisions
 *            (also: established features + models ─▶ pending proofs per feature, or why one is unprovable)
 */
import { show } from "../spec/expr.js";
import { BEYOND_PROOF_REASONS, type Model } from "../types.js";
import type { MachineModel } from "../machine.js";
import { conditionLines, proofsFromFeatures, quoteTargets, quotesFromAnswer, featureTargets, type QuoteBackfill, type QuoteProofsOut, type QuoteTarget, type FeatureDerivation, type FeatureDeriveOut } from "../feature-proofs.js";
import {
  affectOf,
  affectsOf,
  formalOf,
  forwardIntents,
  passedProofs,
  proofsFromDerivation,
  proposalFromExtraction,
  type DeriveV1Out,
  type ProofSetup,
  type Proposal,
  type ProposeInput,
  type ProposeOut,
  type Feature,
  featureSlugOf,
} from "../proposal.js";
import type { AskJson } from "./llm.js";
import { VIEW_SCHEMA, ioModels } from "../views.js";
import { INTENT_KINDS } from "../kinds.js";
import type { VerifyOptions } from "../verify/engine.js";

const STR = { type: "string" };
const STR_ARR = { type: "array", items: STR };
const OPTIONS = {
  type: "array",
  items: { type: "object", additionalProperties: false, required: ["label", "consequence"], properties: { label: STR, consequence: STR } },
};

// ---------------------------------------------------------------------------
// Extract
// ---------------------------------------------------------------------------

export const PROPOSE_SYSTEM = `You read a change request, written as prose, against an application's current features, and write it as reviewable intents.

The application is its list of features. Each has a slug, a name, a description of its complete current behavior, and the proofs that keep it working.

Rules:
- An intent is one decision of the change, said once, at the level of whoever asked for it, with every feature it affects in "affects". Everything that follows from the same decision is one intent, however many features it touches: never write one intent per feature for it. Two parts that only make sense together are one intent; two parts someone could accept one without the other are two. Several intents may change the same feature.
- "affects" lists each feature the decision affects, once: "change" says whether the decision adds it ("add"), alters it ("modify") or removes it ("remove"), and "feature" is a feature slug: an existing slug for modify and remove, a new kebab-case slug for add.
- "slug" (kebab-case, unique in this answer), "name" and "description" describe the intent; the description states the change in plain language.
- "quote" is copied verbatim from the prose and anchors the intent. Never paraphrase it.
- "sentenceBefore", in each "affects" entry, is the sentence of that feature's current description that the intent changes, and "sentenceAfter" the sentence of its new description ("after") that states the change, each copied verbatim. Two intents never change the same sentence of the same feature: they are one decision. Leave sentenceBefore empty for a sentence the intent adds (always for an add) and sentenceAfter empty for one it removes (always for a remove).
- kinds: what the intent changes, from this fixed list; give every kind that fits, at least one. "ui" changes how a screen looks; "flow" changes how a person moves from one step or screen to another; "data" changes the shape of a file, schema or payload; "logic" changes a rule or the output for given inputs; "lifecycle" changes the states something goes through; "integration" adds a dependency or changes an exchange with another part or system; "api" changes a request or a response; "command" changes what a command prints; "tests" adds or changes tests. Each kind decides a demonstration the intent must have.
- provability: "formal" for a pure input-to-output fact about the program's decisions, "empirical" when only running tests can check it, "beyond-proof" where proof stops. beyondProofReason is "none" unless beyond-proof: external-code, world-facts, termination-timing, human-judgment or unstated.
- replaces, in each "affects" entry: for a modify, list each existing proof of that feature whose guarantee the new behavior contradicts, with the reason in plain words. List only proofs of the same feature; leave it empty when nothing breaks. For an add or a remove, leave it empty (the SDK fills it for a remove).
- features: exactly one entry per affected feature, with the same change as in the intents that affect it, its name (for a modify, the feature's current name, copied as it is, unless the prose asks to rename it), and "after": the complete new description with every intent combined (empty for a remove). Write the whole behavior, not a diff.
- links, on every features entry: the surfaces (how a user or client reaches the feature: kind screen, route, command or api; a name in the user's words; a locator the driver understands, such as a URL path, a CLI command, an HTTP method and path, or a selector) and the dependencies (slugs of the features it needs to work). For an add, put every surface and dependency it has in addSurfaces and addDependsOn. For a modify, the feature keeps the ones it has: list only those the change adds, and in removeSurfaces (by locator) and removeDependsOn (by slug) only those it removes. For a remove, leave every list empty.
- When the prose is ambiguous, or two intents on one feature contradict each other, do not guess: add a decision (one question, 2-4 options each with its consequence, the recommended index, and the slugs of the intents it concerns).
- notPromised: what a reader might assume but the prose does not promise.
- views: pictures that show the reviewer what the intent decides, shown beside its description. A view names one kind from a fixed catalog and the fields it shows; it is data, never code and never an expression. Set every key; leave the keys its kind does not use empty ("" or []).
  - "layout" for a change with something to see: the screen after the change as blocks (page, sidebar, header, card, table, form, button, chart, graph, text), each with an id, a label, its parent block's id ("" at the top) and a mark: "add", "change", "remove" or "same".
  - "table" (fields are columns, rows the values), "heatmap" (fields are [x, y, value], one row per cell), "line" or "bar" (fields[0] is the x axis, the other fields are series), over the named model's inputs and outputs or, with model "", over the values the intent names. Every row has one value per field, as text.
  - "statechart" (nodes are states, the first is the initial one; edges are transitions labeled by their event), "flow" or "graph" (nodes and labeled edges).
  Give an intent one or two views when a picture makes it clearer, and none when it does not. Never invent fields a model does not have.
- problem: one or two sentences that say what was wrong or missing before the change, for someone who has not followed it. Never describe the solution.
- name, slug and description at the top level describe the whole proposal.`;

const SURFACE = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "name", "locator"],
  properties: { kind: { type: "string", enum: ["screen", "route", "command", "api"] }, name: STR, locator: STR },
};

const LINKS = {
  type: "object",
  additionalProperties: false,
  required: ["addSurfaces", "removeSurfaces", "addDependsOn", "removeDependsOn"],
  properties: { addSurfaces: { type: "array", items: SURFACE }, removeSurfaces: STR_ARR, addDependsOn: STR_ARR, removeDependsOn: STR_ARR },
};

/** One feature an intent affects. */
const AFFECT = {
  type: "object",
  additionalProperties: false,
  required: ["change", "feature", "sentenceBefore", "sentenceAfter", "replaces"],
  properties: {
    change: { type: "string", enum: ["add", "modify", "remove"] },
    feature: STR,
    sentenceBefore: STR,
    sentenceAfter: STR,
    replaces: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["proof", "reason"], properties: { proof: STR, reason: STR } },
    },
  },
};

export const PROPOSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "slug", "description", "problem", "intents", "features", "decisions", "notPromised"],
  properties: {
    name: STR,
    slug: STR,
    description: STR,
    problem: STR,
    intents: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slug", "name", "description", "affects", "provability", "beyondProofReason", "quote", "kinds", "views"],
        properties: {
          slug: STR,
          name: STR,
          description: STR,
          affects: { type: "array", minItems: 1, items: AFFECT },
          provability: { type: "string", enum: ["formal", "empirical", "beyond-proof"] },
          beyondProofReason: { type: "string", enum: ["none", ...BEYOND_PROOF_REASONS] },
          quote: STR,
          kinds: { type: "array", minItems: 1, items: { type: "string", enum: [...INTENT_KINDS] } },
          views: { type: "array", items: VIEW_SCHEMA },
        },
      },
    },
    features: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slug", "change", "name", "after", "links"],
        properties: { slug: STR, change: { type: "string", enum: ["add", "modify", "remove"] }, name: STR, after: STR, links: LINKS },
      },
    },
    decisions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slug", "name", "question", "options", "recommended", "intents"],
        properties: { slug: STR, name: STR, question: STR, options: OPTIONS, recommended: { type: "integer" }, intents: STR_ARR },
      },
    },
    notPromised: STR_ARR,
  },
};

function proofView(u: Feature) {
  return u.proofs.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    formal: p.check.kind === "clause" ? `${p.check.requires ? `${show(p.check.requires)} => ` : ""}${show(p.check.ensures)}` : p.check.kind === "scenario" ? `${JSON.stringify(p.check.input)} => ${show(p.check.expect)}` : formalOf(p),
  }));
}

/** Told to the model, with the reviewed intents, only when a proposal is extracted again. */
export const REVIEWED_INTENTS_RULE = `<reviewed-intents> lists the intents of the previous extraction that a reviewer already reviewed. Repeat each approved or amended intent word for word (same slug, name, description, affected features and how, quote, kinds and views) whenever the edited prose does not change what it promises; change it only where the prose changed its meaning. Keep the features in the same order as before.`;

/** Told to the model only when a person corrected the problem: the correction stays while the reading does. */
export const PREVIOUS_PROBLEM_RULE = `<previous-problem> is the problem as the previous extraction read it. Repeat it word for word as the answer's problem, unless the edited prose changed which problem the change solves.`;

export function proposeUserPrompt(prose: string, features: Feature[], previous?: Proposal, models?: Record<string, Model | MachineModel>): string {
  const slugOf = (id: string) => features.find((u) => u.id === id)?.slug ?? id;
  const cases = features.map((u) => ({
    slug: u.slug,
    name: u.name,
    description: u.description,
    ...(u.surfaces?.length ? { surfaces: u.surfaces } : {}),
    ...(u.dependsOn?.length ? { dependsOn: u.dependsOn.map(slugOf) } : {}),
    ...(u.proofs.length ? { proofs: proofView(u) } : {}),
  }));
  const reviewed = previous ? previousReviewedIntents(previous) : [];
  const head = reviewed.length ? `${REVIEWED_INTENTS_RULE}\n\n<reviewed-intents>\n${JSON.stringify(reviewed, null, 2)}\n</reviewed-intents>\n\n` : "";
  const problem = previous?.problem?.by ? `${PREVIOUS_PROBLEM_RULE}\n\n<previous-problem>\n${previous.problem.original ?? previous.problem.text}\n</previous-problem>\n\n` : "";
  const fields = viewModels(models);
  const tail = fields.length ? `\n\n<models>\n${JSON.stringify(fields, null, 2)}\n</models>` : "";
  return `${head}${problem}<features>\n${JSON.stringify(cases, null, 2)}\n</features>${tail}\n\n<prose>\n${prose}\n</prose>`;
}

/** The models a view may name (input-to-output models; state machines are drawn from their proofs), with their fields, sorted by name. */
export function viewModels(models?: Record<string, Model | MachineModel>) {
  const plain = ioModels(models);
  return Object.keys(plain)
    .sort()
    .map((name) => ({ name, inputs: Object.keys(plain[name]!.inputs), outputs: Object.keys(plain[name]!.outputs) }));
}

/** The reviewed (not merely proposed) intents of a proposal, as the re-extraction request shows them. */
export function previousReviewedIntents(p: Proposal) {
  return p.intents
    .filter((i) => i.status !== "proposed")
    .map((i) => ({ slug: i.slug, status: i.status, description: i.description, affects: affectsOf(i).map((a) => ({ change: a.change, feature: featureSlugOf(p, a.feature), ...(a.sentence ? { sentenceBefore: a.sentence.before, sentenceAfter: a.sentence.after } : {}) })), quote: i.source.quote, ...(i.kinds?.length ? { kinds: i.kinds } : {}), ...(i.views?.length ? { views: i.views } : {}) }));
}

/** The extract step: prose against the features, checked into an open proposal. */
export async function extractProposal(ask: AskJson, input: ProposeInput): Promise<Proposal> {
  const out = (await ask({ step: "extract", system: PROPOSE_SYSTEM, user: proposeUserPrompt(input.prose, input.features, input.previous, input.models), schema: PROPOSE_SCHEMA })) as ProposeOut;
  return proposalFromExtraction(input, out);
}

export const RECOMBINE_SYSTEM = `You rewrite one feature's description after its review changed.

You get the feature's current description (empty for a new one), the intents that still apply to it (approved, amended or still proposed; rejected ones are gone), and optionally the reviewer's instructions.
Write "after": the complete new description of the feature with every remaining intent combined and nothing from the rejected ones. Write the whole behavior, not a diff. Keep "name" unless the intents rename it.`;

export const RECOMBINE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "after"],
  properties: { name: STR, after: STR },
};

export function recombineUserPrompt(p: Proposal, feature: string, instructions?: string): string {
  const c = p.features.find((x) => x.feature === feature || x.slug === feature);
  if (!c) throw new Error(`${feature} is not touched by ${p.id}`);
  const intents = p.intents.filter((i) => c.intents.includes(i.id) && i.status !== "rejected").map((i) => ({ id: i.id, change: affectOf(i, c.feature)?.change ?? i.change, description: i.description }));
  return JSON.stringify({ feature: c.feature, name: c.name, before: c.before ?? "", intents, ...(instructions ? { instructions } : {}) }, null, 2);
}

/** Part of the extract step: the LLM recombines a stale `after`. Pass the result to ProposalReview.rewriteAfter. */
export async function recombineAfter(ask: AskJson, p: Proposal, feature: string, instructions?: string): Promise<{ name: string; after: string }> {
  return (await ask({ step: "extract", system: RECOMBINE_SYSTEM, user: recombineUserPrompt(p, feature, instructions), schema: RECOMBINE_SCHEMA })) as { name: string; after: string };
}

// ---------------------------------------------------------------------------
// Derive
// ---------------------------------------------------------------------------

export const DERIVE_PROOFS_SYSTEM = `You derive proofs for the APPROVED intents of a proposal, in LSL (Lastro Spec Language).

LSL expressions are JSON:
  {"var":"in.<input>"} | {"var":"out.<output>"} | {"const": true|1|"admin"}
  {"op": and|or|not|implies|iff|eq|neq|lt|le|gt|ge|add|sub|mul|ite|in, "args":[...]}
  {"call":"<def>", "args":[...]}
Only use the variables and defs of the model the proof names. Each expression is returned as a JSON STRING.

An intent is one decision and may affect several features (its "affects"). Each proof checks one intent in one of the features it affects ("feature" is that feature's id), and names its model and subject (from the ones declared):
- kind "clause": a formal if-then promise "for every input: requires => ensures" (requires is "" when there is no if-part). Prefer both directions (the right password ALWAYS gets a token AND a wrong one NEVER does). inputJson and expect are "".
- kind "scenario": a concrete input (inputJson, a JSON object with every model input) and an LSL "expect" over in.* and out.*. requires and ensures are "".
- kind "machine", for a state-machine model ("kind": "machine"): clauseKind "invariant" (ensures holds in every reachable state; in.<shared> and in.<local>_<actor>), "step" (for every transition: requires => ensures, over the state before as in.<var>, in.actor, in.event and the event inputs, and the state after as out.<var>) or "reach" (ensures describes a state that must be reachable; add one so the other clauses cannot prove nothing). Prefer a machine proof whenever a state-machine model can express the intent: it is proved over every interleaving of the actors.
- kind "driven", for behavior only the running application shows: surfaceJson {"kind": screen|route|command|api, "locator": ...} names one of the feature's surfaces, stepsJson is a list of {"input": action, "expect": observed fields}, and tolerance is the share of pixels a screenshot may change (0 unless a reference screenshot is meant). It is evidence, never proof: use it only when no model can express the intent.
- kind "property": surfaceJson as for driven, actionsJson the actions a user or client can take there, and ensures an LSL invariant over the observed state (out.<field>) that must hold after every action of fixed-seed sequences.
- Fields a kind does not use are "" (tolerance 0). Prefer the most formal kind that can express the intent: clause or machine over a finite model, then scenario, then driven or property.
- Never weaken a proof to make it pass. An intent that is beyond proof needs no proof.
- An intent that removes a feature always gets a proof that the old behavior (the feature's "before") no longer happens. When the model cannot express it, return a decision instead.
- When a new proof takes the place of a proof its intent replaces, list that proof in "replaces". Never list a proof the intent does not replace.
- If the approved behavior breaks an existing proof of the feature that no intent replaces, do not drop it: return a decision with "breaks" set to that proof's id and the intents concerned. Otherwise "breaks" is "".
- "because": the words each condition comes from, copied verbatim from the description of the intent the proof checks: one quote per condition, in order: each top-level part of requires (split on a top-level "and"; none when requires is ""), then each top-level part of ensures (a property's invariant). A scenario has exactly one quote, and a driven scenario one per step. Never paraphrase a quote.
- Every approved intent that is not beyond proof needs at least one proof in each feature it affects, or a decision. Slugs are kebab-case and unique.`;

export const DERIVE_PROOFS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["proofs", "decisions"],
  properties: {
    proofs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["intent", "feature", "slug", "name", "description", "model", "subject", "kind", "requires", "ensures", "assumptions", "inputJson", "expect", "because", "replaces", "clauseKind", "surfaceJson", "stepsJson", "actionsJson", "tolerance"],
        properties: {
          intent: STR,
          feature: STR,
          slug: STR,
          name: STR,
          description: STR,
          model: STR,
          subject: STR,
          kind: { type: "string", enum: ["clause", "scenario", "machine", "driven", "property"] },
          requires: STR,
          ensures: STR,
          assumptions: STR_ARR,
          inputJson: STR,
          expect: STR,
          because: STR_ARR,
          replaces: STR_ARR,
          clauseKind: { type: "string", enum: ["", "invariant", "step", "reach"] },
          surfaceJson: STR,
          stepsJson: STR,
          actionsJson: STR,
          tolerance: { type: "number" },
        },
      },
    },
    decisions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slug", "name", "question", "options", "recommended", "intents", "breaks"],
        properties: { slug: STR, name: STR, question: STR, options: OPTIONS, recommended: { type: "integer" }, intents: STR_ARR, breaks: STR },
      },
    },
  },
};

export function deriveProofsUserPrompt(p: Proposal, features: Feature[], models: Record<string, Model | MachineModel>, subjects: string[]): string {
  const touched = new Set(forwardIntents(p).flatMap((i) => affectsOf(i).map((a) => a.feature)));
  return JSON.stringify(
    {
      models,
      subjects,
      approvedIntents: forwardIntents(p).map((i) => ({ id: i.id, description: i.description, provability: i.provability, ...(i.beyondProofReason ? { beyondProofReason: i.beyondProofReason } : {}), affects: affectsOf(i).map((a) => ({ change: a.change, feature: a.feature, replaces: a.replaces })) })),
      features: p.features
        .filter((c) => touched.has(c.feature))
        .map((c) => ({ id: c.feature, change: c.change, name: c.name, before: c.before ?? "", after: c.after ?? "", proofs: proofView(features.find((u) => u.id === c.feature) ?? { proofs: [] } as unknown as Feature) })),
      decisions: p.decisions.map((d) => ({ question: d.question, answer: d.options[d.chosen ?? d.recommended]?.label })),
      notPromised: p.notPromised,
    },
    null,
    2,
  );
}

/** The derive step: pending proofs for the approved intents, or decisions that send the proposal back to review. */
export async function deriveProofs(ask: AskJson, p: Proposal, features: Feature[], setup: ProofSetup, opts: VerifyOptions = {}): Promise<Proposal> {
  const out = (await ask({ step: "derive", system: DERIVE_PROOFS_SYSTEM, user: deriveProofsUserPrompt(p, features, setup.models, setup.subjects), schema: DERIVE_PROOFS_SCHEMA })) as DeriveV1Out;
  return proofsFromDerivation(p, features, setup, out, opts);
}

// ---------------------------------------------------------------------------
// Derive from features: proofs straight from the established features
// ---------------------------------------------------------------------------

export const DERIVE_FEATURE_PROOFS_SYSTEM = `You derive proofs for an application's ESTABLISHED features, in LSL (Lastro Spec Language).

Each feature's description was reviewed by people and states what the code does today. You are not changing anything: write deterministic checks that the code does what the description says.

LSL expressions are JSON:
  {"var":"in.<input>"} | {"var":"out.<output>"} | {"const": true|1|"admin"}
  {"op": and|or|not|implies|iff|eq|neq|lt|le|gt|ge|add|sub|mul|ite|in, "args":[...]}
  {"call":"<def>", "args":[...]}
Only use the variables and defs of the model the proof names. Each expression is returned as a JSON STRING.

Each proof checks one feature ("feature" is its id) and names its model and subject (from the ones declared):
- kind "clause": a formal if-then promise "for every input: requires => ensures" (requires is "" when there is no if-part). Prefer both directions. inputJson and expect are "".
- kind "scenario": a concrete input (inputJson, a JSON object with every model input) and an LSL "expect" over in.* and out.*. requires and ensures are "".
- Check only what the description states. Never weaken a proof to make it pass, and never assert behavior the description does not state.
- Every feature to prove gets at least one proof, or goes in "unprovable" with the reason (no declared model expresses it, or what it states is beyond proof: external code, world facts, timing, human judgment). Never both.
- "because": the words each condition comes from, copied verbatim from the description of the feature the proof checks: one quote per condition, in order: each top-level part of requires (split on a top-level "and"; none when requires is ""), then each top-level part of ensures (a property's invariant). A scenario has exactly one quote, and a driven scenario one per step. Never paraphrase a quote.
- Slugs are kebab-case and unique within a feature.`;

export const DERIVE_FEATURE_PROOFS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["proofs", "unprovable"],
  properties: {
    proofs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["feature", "slug", "name", "description", "model", "subject", "kind", "requires", "ensures", "assumptions", "inputJson", "expect", "because"],
        properties: {
          feature: STR,
          slug: STR,
          name: STR,
          description: STR,
          model: STR,
          subject: STR,
          kind: { type: "string", enum: ["clause", "scenario"] },
          requires: STR,
          ensures: STR,
          assumptions: STR_ARR,
          inputJson: STR,
          expect: STR,
          because: STR_ARR,
        },
      },
    },
    unprovable: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["feature", "reason"], properties: { feature: STR, reason: STR } },
    },
  },
};

export function deriveFeatureProofsUserPrompt(targets: Feature[], features: Feature[], models: Record<string, Model | MachineModel>, subjects: string[]): string {
  const wanted = new Set(targets.map((u) => u.id));
  return JSON.stringify(
    {
      models,
      subjects,
      featuresToProve: targets.map((u) => ({ id: u.id, name: u.name, description: u.description })),
      provenFeatures: features.filter((u) => !wanted.has(u.id) && passedProofs(u).length).map((u) => ({ id: u.id, name: u.name, proofs: proofView({ ...u, proofs: passedProofs(u) }) })),
    },
    null,
    2,
  );
}

/** The derive step for established features: pending proofs, numbered inside each feature, or the reason it cannot be proved. */
export async function deriveFeatureProofs(ask: AskJson, features: Feature[], ids: string[] | undefined, setup: ProofSetup): Promise<FeatureDerivation> {
  const targets = featureTargets(features, ids);
  if (!targets.length) return { features: [], derived: [], unprovable: [] };
  const out = (await ask({
    step: "derive",
    system: DERIVE_FEATURE_PROOFS_SYSTEM,
    user: deriveFeatureProofsUserPrompt(targets, features, setup.models, setup.subjects),
    schema: DERIVE_FEATURE_PROOFS_SCHEMA,
  })) as FeatureDeriveOut;
  return proofsFromFeatures(features, targets.map((u) => u.id), setup, out);
}

// ---------------------------------------------------------------------------
// Quotes for proofs that have none (derive --quotes)
// ---------------------------------------------------------------------------

export const QUOTE_PROOFS_SYSTEM = `You link existing proofs to the words they check. Each proof below is already derived, proved and reviewed; you do not change it.

For each proof you get its id, the text it checks (an approved intent's description, or an established feature's description) and its conditions, in order, one per line in the same notation as the other prompts (in.* inputs, out.* outputs).

Return, for every proof, "because": one quote per condition line, in the same order, copied verbatim from that proof's text: the words the condition checks. A quote may repeat when two conditions check the same words. Never paraphrase a quote and never leave one empty.`;

export const QUOTE_PROOFS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["proofs"],
  properties: {
    proofs: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["proof", "because"], properties: { proof: STR, because: STR_ARR } },
    },
  },
};

export function quoteProofsUserPrompt(targets: QuoteTarget[], models: Record<string, Model | MachineModel>): string {
  return JSON.stringify(
    { proofs: targets.map((t) => ({ proof: t.proof.id, text: t.text, conditions: conditionLines(t.proof, models[t.proof.model]) })) },
    null,
    2,
  );
}

/** The derive step's backfill: quotes for every established proof that has none. Only `because` changes. */
export async function quoteProofs(ask: AskJson, features: Feature[], proposals: Proposal[], models: Record<string, Model | MachineModel>): Promise<QuoteBackfill> {
  const targets = quoteTargets(features, proposals);
  if (!targets.length) return { features: [], quoted: [] };
  const out = (await ask({ step: "derive", system: QUOTE_PROOFS_SYSTEM, user: quoteProofsUserPrompt(targets, models), schema: QUOTE_PROOFS_SCHEMA })) as QuoteProofsOut;
  return quotesFromAnswer(features, targets, out);
}
