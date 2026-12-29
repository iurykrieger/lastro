/**
 * The readable notation: a deterministic, multi-line view of one proof for
 * people, generated from LSL and never parsed back. LSL stays the only format
 * the engines read, prove, hash and store.
 *
 *   proof above-every-number on next_feature_id
 *   ensures
 *     -- "above every existing and reserved number"
 *     output.next > input.a
 *     and output.next > input.b
 *
 * The Go and .NET SDKs render the same text byte for byte (cross-checked).
 */
import { call } from "../engine.js";
import type { Model, Value } from "../types.js";
import type { MachineModel } from "../machine.js";
import { canonicalJson } from "../artifact.js";
import type { Expr } from "./expr.js";

/** The parts of a proof the notation reads. */
export interface RenderableProof {
  slug: string;
  model: string;
  check:
    | { kind: "clause"; requires?: Expr; ensures: Expr }
    | { kind: "scenario"; input: Record<string, Value>; expect: Expr }
    | { kind: "machine"; clause: "invariant" | "step" | "reach"; requires?: Expr; ensures: Expr }
    | { kind: "driven"; surface: { kind: string; locator: string }; steps: { input: Record<string, unknown>; expect: Record<string, unknown> }[]; tolerance?: number }
    | { kind: "property"; surface: { kind: string; locator: string }; actions: Record<string, unknown>[]; invariant: Expr };
  /**
   * One quote per condition line, in order (requires, then ensures; a property's invariant); one for a scenario,
   * one per step of a driven scenario.
   */
  because?: string[];
}

export interface RenderedProof {
  text: string;
  /** Each condition line (1-based, in `text`) with the quote it comes from, when it has one. */
  lines: { line: number; quote: string }[];
}

/** A constant: strings quoted, numbers and booleans as written. */
export function notationValue(v: Value): string {
  return call("notationValue", v);
}

/** An input or output by its label, when the model gives one, else by its name. */
export function notationVar(name: string, model?: Model | MachineModel): string {
  return call("notationVar", name, model);
}

/** One expression on one line. `parent` is the precedence of the operator it sits in (0 at the top). */
export function notationExpr(e: Expr, model?: Model | MachineModel): string {
  return call("notationExpr", e, model);
}

/** The condition lines of one block: each top-level `and` on its own line. */
export function conditionsOf(e: Expr): Expr[] {
  return call("conditionsOf", e);
}

/** How many condition lines a proof has: the number of quotes its `because` holds. */
export function conditionCount(check: RenderableProof["check"]): number {
  return call("conditionCount", check);
}

/** A scenario on one line: its input, then its expectation. */
export function scenarioLine(input: Record<string, Value>, expect: Expr, model?: Model | MachineModel): string {
  return call("scenarioLine", input, expect, model);
}

/** Render one proof in the readable notation. */
/** A value in a driven step or an action: a constant as the notation prints it, anything else as canonical JSON. */
function anyValue(v: unknown): string {
  return v === null || ["string", "number", "boolean"].includes(typeof v) ? notationValue(v as Value) : canonicalJson(v);
}

/** Fields of a driven step's input or expectation, sorted by name ("nothing" when it has none). */
export function notationFields(o: Record<string, unknown> | undefined): string {
  const keys = Object.keys(o ?? {}).sort();
  return keys.length ? keys.map((k) => `${k} = ${anyValue(o![k])}`).join(", ") : "nothing";
}

export function renderProof(proof: RenderableProof, model?: Model | MachineModel): RenderedProof {
  return call("renderProof", proof, model);
}
