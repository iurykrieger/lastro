/**
 * The Behavior panel's pictures (P-009, UC-070), computed from the proposal, the models and the proofs only:
 * the same files always give the same pictures. Expressions are interpreted by the SDK (`holds`), never
 * evaluated as code. Views extracted with an intent are added after the computed pictures, labeled as
 * proposed by the AI; they never replace one.
 */
import {
  domainSize,
  enumerateSpace,
  holds,
  show,
  spaceSize,
  type Domain,
  type Env,
  type Model,
  type ProofEntry,
  type Proposal,
  type ProposalIntent,
  type UseCase,
  type Value,
} from "@lastro/sdk";
import { ANY, CONFLICT, type Figure, type HeatGrid, type Picture } from "@lastro/ui/lib/behavior";

/** Past these sizes the panel says so instead of drawing. */
export const MAX_INPUTS = 100_000;
export const MAX_OUTPUTS = 64;
const MAX_HEAT_COLUMNS = 24;
const MAX_HEAT_ROWS = 32;

type Clause = Extract<ProofEntry["check"], { kind: "clause" }>;
const isClause = (pf: ProofEntry): pf is ProofEntry & { check: Clause } => pf.check.kind === "clause";

const text = (v: Value) => (typeof v === "string" ? v : JSON.stringify(v));
const values = (d: Domain) => [...enumerateSpace({ v: d })].map((e) => e.v!);
const envLabel = (keys: string[], env: Env) => (keys.length === 1 ? text(env[keys[0]!]!) : keys.map((k) => `${k}=${text(env[k]!)}`).join(", "));

/** The rule a proof states, in the SDK's readable infix notation. */
export function ruleOf(pf: ProofEntry): string {
  if (pf.check.kind === "clause") return `${pf.id}: ${pf.check.requires ? `${show(pf.check.requires)} ⇒ ` : ""}${show(pf.check.ensures)}`;
  const c = pf.check;
  if (c.kind === "scenario") return `${pf.id}: given ${JSON.stringify(c.input)}, expect ${show(c.expect)}`;
  if (c.kind === "machine") return `${pf.id}: ${c.clause} ${c.requires ? `${show(c.requires)} ⇒ ` : ""}${show(c.ensures)}`;
  if (c.kind === "property") return `${pf.id}: on ${c.surface.locator}, always ${show(c.invariant)}`;
  return `${pf.id}: on ${c.surface.locator}, ${c.steps.length} driven steps`;
}

/** Why a model cannot be drawn as a decision table, or undefined when it can. */
export function undrawable(model: Model): string | undefined {
  const inputs = spaceSize(model.inputs);
  const outputs = spaceSize(model.outputs);
  if (!Number.isFinite(inputs)) return `${model.name} has an input without a finite domain, so there is no whole space to draw`;
  if (inputs > MAX_INPUTS) return `${model.name} has ${inputs.toLocaleString("en-US")} input combinations, more than the panel draws`;
  if (!Number.isFinite(outputs) || outputs > MAX_OUTPUTS) return `${model.name} has more possible outputs than the panel tells apart`;
  return undefined;
}

/**
 * The decision the clauses make over the model's whole input space: for each input combination, the outputs
 * that satisfy every clause whose `requires` holds. One output is drawn as itself; every output as "any
 * output"; none as a conflict; several as "one of".
 */
export function decide(model: Model, clauses: Clause[]): Extract<Picture, { kind: "decision" }> {
  const inputKeys = Object.keys(model.inputs);
  const outKeys = Object.keys(model.outputs).sort();
  const outputs = [...enumerateSpace(model.outputs)];
  const outLabels = outputs.map((o) => envLabel(outKeys, o));
  const outcomeOf = (input: Env): string => {
    const ok = outputs.filter((output) =>
      clauses.every(
        (c) => !(c.requires ? holds(c.requires, { input, output, defs: model.defs }) : true) || holds(c.ensures, { input, output, defs: model.defs }),
      ),
    );
    if (ok.length === outputs.length) return ANY;
    if (!ok.length) return CONFLICT;
    if (ok.length === 1) return envLabel(outKeys, ok[0]!);
    return `one of ${ok.map((o) => envLabel(outKeys, o)).join(" | ")}`;
  };

  // x: the input with the most values (runs of equal columns merge into ranges); y: every combination of the others.
  const xKey = [...inputKeys].sort((a, b) => domainSize(model.inputs[b]!) - domainSize(model.inputs[a]!))[0]!;
  const yKeys = inputKeys.filter((k) => k !== xKey);
  const xs = values(model.inputs[xKey]!);
  const ys = yKeys.length ? [...enumerateSpace(Object.fromEntries(yKeys.map((k) => [k, model.inputs[k]!])))] : [{}];
  const column = (x: Value) => ys.map((y) => outcomeOf({ ...y, [xKey]: x }));
  const runs: { from: Value; to: Value; outcomes: string[] }[] = [];
  for (const x of xs) {
    const col = column(x);
    const last = runs[runs.length - 1];
    if (last && last.outcomes.every((o, k) => o === col[k])) last.to = x;
    else runs.push({ from: x, to: x, outcomes: col });
  }
  const tick = (r: { from: Value; to: Value }) => (r.from === r.to ? text(r.from) : `${text(r.from)}–${text(r.to)}`);
  const yLabel = (y: Env) => (yKeys.length === 1 ? text(y[yKeys[0]!]!) : yKeys.length ? yKeys.map((k) => `${k}=${text(y[k]!)}`).join(", ") : "all");
  const rows = ys.flatMap((y, r) =>
    runs.map((run) => ({
      inputs: inputKeys.map((k) => (k === xKey ? tick(run) : text(y[k]!))),
      outcome: run.outcomes[r]!,
    })),
  );
  const seen = new Set(rows.map((r) => r.outcome));
  const outcomes = [...outLabels, ...[...seen].filter((o) => !outLabels.includes(o) && o !== ANY && o !== CONFLICT).sort()];
  const heat: HeatGrid | undefined =
    runs.length <= MAX_HEAT_COLUMNS && ys.length <= MAX_HEAT_ROWS
      ? {
          x: { name: xKey, ticks: runs.map(tick) },
          y: { name: yKeys.join(", ") || "inputs", ticks: ys.map(yLabel) },
          cells: ys.map((_, r) => runs.map((run) => run.outcomes[r]!)),
        }
      : undefined;
  return {
    kind: "decision",
    inputs: inputKeys,
    output: outKeys.join(", "),
    rows,
    outcomes,
    ...(heat ? { heat } : {}),
    space: xs.length * ys.length,
  };
}

/** A view extracted with the intent, as a picture the kit draws. */
export function pictureOfView(v: NonNullable<ProposalIntent["views"]>[number]): Picture {
  switch (v.kind) {
    case "layout":
      return { kind: "layout", blocks: v.blocks ?? [] };
    case "table":
    case "line":
    case "bar":
      return { kind: v.kind, fields: v.fields ?? [], rows: v.rows ?? [] };
    case "heatmap": {
      const rows = v.rows ?? [];
      const xs = [...new Set(rows.map((r) => r[0]!))];
      const ys = [...new Set(rows.map((r) => r[1]!))];
      const cells = ys.map((y) => xs.map((x) => rows.find((r) => r[0] === x && r[1] === y)?.[2] ?? ""));
      const outcomes = [...new Set(rows.map((r) => r[2]!))];
      const [fx, fy] = v.fields ?? [];
      return {
        kind: "heatmap",
        heat: {
          x: { name: fx ?? "x", ticks: xs },
          y: { name: fy ?? "y", ticks: ys },
          cells,
        },
        outcomes,
      };
    }
    default:
      return { kind: v.kind, nodes: v.nodes ?? [], edges: v.edges ?? [] };
  }
}

export interface Behavior {
  figures: Figure[];
  /** Set before proofs exist: the panel shows the use case's description before and after instead. */
  pending: boolean;
  /** Why a computed picture could not be drawn. */
  notes: string[];
}

/** Every picture of one intent: the decision its proofs make, the use case before and after, then the AI's views. */
export function behaviorOf(p: Proposal, it: ProposalIntent, useCases: UseCase[], models: Record<string, Model>): Behavior {
  const figures: Figure[] = [];
  const notes: string[] = [];
  const own = p.proofs.filter((x) => x.intent === it.id);
  const short = it.id.split(".").pop();

  const draw = (id: string, title: string, model: Model | undefined, proofs: (ProofEntry & { check: Clause })[]) => {
    if (!model) return void notes.push(`${title}: the model is not in this workspace's config.json`);
    const why = undrawable(model);
    if (why) return void notes.push(`${title}: ${why}`);
    try {
      figures.push({
        id,
        title,
        origin: "computed",
        picture: decide(
          model,
          proofs.map((x) => x.check),
        ),
        rule: proofs.map(ruleOf),
      });
    } catch (e) {
      notes.push(`${title}: the rule names something the model does not declare (${(e as Error).message})`);
    }
  };

  const byModel = new Map<string, ProofEntry[]>();
  for (const pf of own) byModel.set(pf.model, [...(byModel.get(pf.model) ?? []), pf]);
  for (const [name, proofs] of byModel) {
    const clauses = proofs.filter(isClause);
    if (clauses.length) draw(`${it.id}:${name}`, `What ${short} decides over ${name}`, models[name], clauses);
    const scenarios = proofs.filter((x) => x.check.kind === "scenario");
    if (scenarios.length) {
      const keys = [...new Set(scenarios.flatMap((x) => Object.keys(x.check.kind === "scenario" ? x.check.input : {})))];
      figures.push({
        id: `${it.id}:${name}:scenarios`,
        title: `Scenarios ${short} runs`,
        origin: "computed",
        picture: {
          kind: "table",
          fields: [...keys, "expect"],
          rows: scenarios.map((x) =>
            x.check.kind === "scenario" ? [...keys.map((k) => text((x.check as { input: Env }).input[k] ?? "")), show(x.check.expect)] : [],
          ),
        },
        rule: scenarios.map(ruleOf),
      });
    }
  }

  // A modified use case with a model: the same picture before and after, side by side.
  const u = useCases.find((x) => x.id === it.useCase);
  if (it.change === "modify" && u && own.length) {
    const retired = new Set(
      p.supersedes.length ? p.supersedes : p.intents.flatMap((i) => (i.status === "approved" || i.status === "amended" ? i.replaces.map((r) => r.proof) : [])),
    );
    for (const name of byModel.keys()) {
      const before = u.proofs.filter((x) => x.model === name && x.status === "passed").filter(isClause);
      if (!before.length) continue;
      const after = [...before.filter((x) => !retired.has(x.id)), ...p.proofs.filter((x) => x.useCase === u.id && x.model === name).filter(isClause)];
      draw(`${u.id}:${name}:before`, `${u.name}: before`, models[name], before);
      draw(`${u.id}:${name}:after`, `${u.name}: after`, models[name], after);
    }
  }

  (it.views ?? []).forEach((v, k) =>
    figures.push({
      id: `${it.id}:view-${k + 1}`,
      title: v.title,
      origin: "ai",
      picture: pictureOfView(v),
    }),
  );
  return { figures, pending: !own.length, notes };
}
