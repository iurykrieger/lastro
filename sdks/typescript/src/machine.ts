/**
 * State-machine proofs.
 *
 * A machine model has shared state variables, per-actor (local) variables, an initial state and events with finite
 * inputs. Actors are copies of the same process: their events interleave in every possible order, which is how races
 * between them are found. The code under proof is a step function from a state and an event, raised by an actor, to
 * the next state (or null when the event is not enabled there).
 *
 * In LSL, a step sees `in.<shared>`, `in.<local>` (the acting actor's own copy), `in.actor`, `in.event` and
 * `in.<event input>`, and the next state as `out.<shared>` and `out.<local>`. An invariant or a reachability
 * condition sees the whole state: `in.<shared>` and `in.<local>_<actor>` (actors numbered from 1).
 *
 * The exploration is the engine's (crates/lastro-core/src/machine.rs): breadth first, in one canonical order, so it
 * finds the shortest counterexample. A space of at most `limit` reachable states (100,000 by default) is visited
 * completely and proves; a larger one is explored by random walks with a fixed seed and only evidences.
 */
import { canonicalJson } from "./artifact.js";
import { call, engineTools, runEngine } from "./engine.js";
import { type Domain } from "./spec/domain.js";
import { type Expr } from "./spec/expr.js";
import type { ClauseVerdict, Env, Evidence, Model, Tried, Value } from "./types.js";

export interface MachineModel {
  name: string;
  kind: "machine";
  /** Shared state variables. */
  state: Record<string, Domain>;
  /** Per-actor variables: every actor has its own copy. */
  local?: Record<string, Domain>;
  /** Copies of the process. Default 1. */
  actors?: number;
  /** Initial values: every shared variable and every local variable (the same for each actor). */
  initial: Env;
  /** Event name -> its inputs (finite domains; {} for none). */
  events: Record<string, Record<string, Domain>>;
  /**
   * The transitions in LSL, so a space too large to visit can be proved by SMT: per event, the guard (`when`, over
   * in.* as a step sees it; always enabled when left out) and the next value of each variable it changes.
   */
  transitions?: Record<string, { when?: Expr; next: Record<string, Expr> }>;
}

export type MachineClause = (
  | { id: string; kind: "invariant"; description?: string; holds: Expr }
  | { id: string; kind: "step"; description?: string; requires?: Expr; ensures: Expr }
  | { id: string; kind: "reach"; description?: string; condition: Expr }
) & {
  /** The clause's proof in Lean 4 (tactics), for when it comes to Lean. */
  lean?: string;
};

/** The code under proof: null when the event is not enabled in that state. */
export type MachineStep = (input: Env) => Env | null | undefined | Promise<Env | null | undefined>;

export interface MachineEvent {
  actor: number;
  event: string;
  input: Env;
}

export type MachineMethod = "bfs" | "z3" | "cvc5" | "lean" | "random-walk" | "conflict";

export interface MachineClauseResult {
  clauseId: string;
  kind: MachineClause["kind"];
  verdict: ClauseVerdict;
  evidence: Evidence | "counterexample";
  method: MachineMethod;
  /** States visited (bfs) or steps taken (random walks). */
  checked: number;
  /** A violation (or, for a reach clause, the witness): the events from the initial state, each with its actor. */
  path?: MachineEvent[];
  /** The state the path ends in. */
  state?: Env;
  /** For random walks: the rule-of-three upper bound on the failure rate per step. */
  failureRateUpperBound95?: number;
  note?: string;
  /** The technologies that came before `method` and why each did not decide. */
  tried?: Tried[];
}

export interface MachineReport {
  engine: string;
  model: string;
  /** "bfs" when every reachable state was visited. */
  method: MachineMethod;
  states: number;
  transitions: number;
  complete: boolean;
  clauses: MachineClauseResult[];
  /** Problems with the model or the step function's outputs. */
  errors: string[];
  /** Why the code cannot run on this machine: every clause is not-run. */
  setup?: string;
}

export interface MachineOptions {
  /** Max reachable states visited breadth first. Default 100,000. */
  limit?: number;
  seed?: number;
  walks?: number;
  depth?: number;
  /** Max state/event pairs on which the code is checked against the model's transitions. Default: `limit`. */
  conformanceLimit?: number;
  /** Max steps of the bounded search for a violation of the model. Default 12. */
  boundedDepth?: number;
}

export const isMachine = (m: unknown): m is MachineModel => typeof m === "object" && m !== null && (m as { kind?: unknown }).kind === "machine";

const actorsOf = (m: MachineModel) => Math.max(1, m.actors ?? 1);
const sortedKeys = (o: object) => Object.keys(o).sort();

/** Problems with a machine model: the state is finite, the initial state is in it and the events have finite inputs. */
export function machineProblems(m: MachineModel): string[] {
  return call("machineProblems", m);
}

/** The model a step clause is written against (in.* = state, actor, event and inputs; out.* = next state). */
export function stepModel(m: MachineModel): Model {
  const inputs: Record<string, Domain> = { ...m.state, ...(m.local ?? {}), actor: { type: "int", min: 1, max: actorsOf(m) }, event: { type: "enum", values: sortedKeys(m.events) } };
  for (const ev of Object.values(m.events)) Object.assign(inputs, ev);
  return { name: m.name, inputs, outputs: { ...m.state, ...(m.local ?? {}) } };
}

/** The model an invariant or a reachability condition is written against (in.* = the whole state). */
export function stateModel(m: MachineModel): Model {
  const inputs: Record<string, Domain> = { ...m.state };
  for (let k = 1; k <= actorsOf(m); k++) for (const [v, d] of Object.entries(m.local ?? {})) inputs[`${v}_${k}`] = d;
  return { name: m.name, inputs, outputs: {} };
}

export function machineClauseProblems(m: MachineModel, c: MachineClause): string[] {
  return call("machineClauseProblems", m, c);
}

/** Checks a machine's clauses over every interleaving of its actors, with the code's step function. */
export async function exploreMachine(m: MachineModel, step: MachineStep, clauses: MachineClause[], opts: MachineOptions = {}): Promise<MachineReport> {
  return runEngine<MachineReport>({ machine: { machine: m, clauses, options: { ...opts, tools: engineTools() } } }, async (x) => (await step(x)) || null);
}

// ---------------------------------------------------------------------------
// Statechart
// ---------------------------------------------------------------------------

/** A step that answers from a recorded table ({input, output|null} rows), as the other SDKs record it. */
export function tableStep(rows: { input: Env; output: Env | null }[]): MachineStep {
  const by = new Map(rows.map((r) => [canonicalJson(r.input), r.output] as const));
  return (input) => {
    const k = canonicalJson(input);
    if (!by.has(k)) throw new Error(`the table has no row for ${k}`);
    return by.get(k) ?? null;
  };
}

export interface StatechartRegion {
  /** "shared" or "actor <k>". */
  name: string;
  states: { id: string; label: string; initial: boolean; forbidden: boolean }[];
  transitions: { from: string; to: string; event: string; onPath: boolean }[];
}

export interface Statechart {
  model: string;
  regions: StatechartRegion[];
}

/**
 * The machine as the user sees it: one region for the shared state and one per actor (its own variables), each state
 * a valuation of that region's variables, each transition labelled with the event that causes it. States that appear
 * in a state an invariant forbids are marked, and the counterexample path, when there is one, is flagged.
 */
export async function statechart(m: MachineModel, step: MachineStep, clauses: MachineClause[] = [], path: MachineEvent[] = []): Promise<Statechart> {
  return (await runEngine<{ chart: Statechart }>({ chart: { machine: m, clauses, path } }, async (x) => (await step(x)) || null)).chart;
}

/** The statechart in Mermaid (stateDiagram-v2), one concurrent region per actor. Forbidden states are styled. */
export function mermaidStatechart(c: Statechart): string {
  return call("mermaidStatechart", c);
}

export type { Value };
