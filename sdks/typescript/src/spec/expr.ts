/**
 * LSL — Lastro Spec Language.
 *
 * A tiny, JSON-serializable expression AST. It is safe to accept from an LLM
 * (no eval), evaluable in TS, and compilable to SMT-LIB2 for external provers.
 *
 * Variables are namespaced: `in.<name>` for model inputs, `out.<name>` for
 * outputs. Inside a def body, parameters are referenced by bare name.
 */
import { call } from "../engine.js";
import type { Env, Model, Value } from "../types.js";

export type Op =
  | "and"
  | "or"
  | "not"
  | "implies"
  | "iff"
  | "eq"
  | "neq"
  | "lt"
  | "le"
  | "gt"
  | "ge"
  | "add"
  | "sub"
  | "mul"
  | "ite"
  | "in"
  | "div"
  | "mod"
  | "length"
  | "concat"
  | "substring"
  | "startsWith"
  | "endsWith"
  | "contains"
  | "item";

export type Expr =
  | { var: string }
  | { const: Value }
  | { op: Op; args: Expr[] }
  | { call: string; args: Expr[] }
  /** The body holds for every (or some) item of the list, which it reads as the bare name. */
  | { forall: string; in: Expr; body: Expr }
  | { exists: string; in: Expr; body: Expr };

export const OPS: Op[] = ["and", "or", "not", "implies", "iff", "eq", "neq", "lt", "le", "gt", "ge", "add", "sub", "mul", "ite", "in", "div", "mod", "length", "concat", "substring", "startsWith", "endsWith", "contains", "item"];

// ---------------------------------------------------------------------------
// Builders (ergonomic authoring)
// ---------------------------------------------------------------------------

const lit = (v: Expr | Value): Expr => (typeof v === "object" && !Array.isArray(v) ? v : { const: v });

export const L = {
  in: (name: string): Expr => ({ var: `in.${name}` }),
  out: (name: string): Expr => ({ var: `out.${name}` }),
  v: (name: string): Expr => ({ var: name }),
  c: (value: Value): Expr => ({ const: value }),
  and: (...args: Expr[]): Expr => ({ op: "and", args }),
  or: (...args: Expr[]): Expr => ({ op: "or", args }),
  not: (a: Expr): Expr => ({ op: "not", args: [a] }),
  implies: (a: Expr, b: Expr): Expr => ({ op: "implies", args: [a, b] }),
  iff: (a: Expr, b: Expr): Expr => ({ op: "iff", args: [a, b] }),
  eq: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "eq", args: [lit(a), lit(b)] }),
  neq: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "neq", args: [lit(a), lit(b)] }),
  lt: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "lt", args: [lit(a), lit(b)] }),
  le: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "le", args: [lit(a), lit(b)] }),
  gt: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "gt", args: [lit(a), lit(b)] }),
  ge: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "ge", args: [lit(a), lit(b)] }),
  /** Whole division: the rest (`mod`) is never negative, and dividing by zero is an error. */
  div: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "div", args: [lit(a), lit(b)] }),
  mod: (a: Expr | Value, b: Expr | Value): Expr => ({ op: "mod", args: [lit(a), lit(b)] }),
  /** Of a text, in characters, or of a list. */
  length: (a: Expr | Value): Expr => ({ op: "length", args: [lit(a)] }),
  /** Joins texts, or lists. */
  concat: (...args: (Expr | Value)[]): Expr => ({ op: "concat", args: args.map(lit) }),
  /** What lies inside the text from `start`, `length` characters long. */
  substring: (text: Expr | Value, start: Expr | Value, length: Expr | Value): Expr => ({ op: "substring", args: [lit(text), lit(start), lit(length)] }),
  startsWith: (text: Expr | Value, prefix: Expr | Value): Expr => ({ op: "startsWith", args: [lit(text), lit(prefix)] }),
  endsWith: (text: Expr | Value, suffix: Expr | Value): Expr => ({ op: "endsWith", args: [lit(text), lit(suffix)] }),
  /** A text inside a text, or an item inside a list. */
  contains: (within: Expr | Value, what: Expr | Value): Expr => ({ op: "contains", args: [lit(within), lit(what)] }),
  /** The item at a position, from 0; a position outside the list is an error. */
  item: (list: Expr | Value, position: Expr | Value): Expr => ({ op: "item", args: [lit(list), lit(position)] }),
  forall: (item: string, list: Expr, body: Expr): Expr => ({ forall: item, in: list, body }),
  exists: (item: string, list: Expr, body: Expr): Expr => ({ exists: item, in: list, body }),
  ite: (c: Expr, a: Expr | Value, b: Expr | Value): Expr => ({ op: "ite", args: [c, lit(a), lit(b)] }),
  oneOf: (a: Expr, ...values: Value[]): Expr => ({ op: "in", args: [a, ...values.map((v) => lit(v))] }),
  call: (name: string, ...args: Expr[]): Expr => ({ call: name, args }),
};

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

export { LslError } from "../errors.js";

export interface EvalContext {
  input: Env;
  output: Env;
  defs?: Model["defs"];
}

export function evaluate(e: Expr, ctx: EvalContext, locals: Env = {}): Value {
  return call("evaluate", e, ctx, locals);
}

export function holds(e: Expr, ctx: EvalContext): boolean {
  return call("holds", e, ctx);
}

// ---------------------------------------------------------------------------
// Static validation
// ---------------------------------------------------------------------------

/** Returns a list of problems; empty means the expression is well-formed for the model. */
export function validateExpr(e: unknown, model: Model, locals: string[] = [], path = "expr"): string[] {
  return call("validateExpr", e, model, locals, path);
}

export function freeVars(e: Expr): Set<string> {
  return new Set(call<string[]>("freeVars", e));
}

// ---------------------------------------------------------------------------
// Pretty printing
// ---------------------------------------------------------------------------

export function show(e: Expr): string {
  return call("show", e);
}

// ---------------------------------------------------------------------------
// SMT-LIB2 export (bridge to Z3 / cvc5 / Rust backends)
// ---------------------------------------------------------------------------

/** `requires => ensures` as an SMT-LIB 2 script that asserts its negation: `unsat` means that the clause holds for every input and output the domains allow. */
export function toSmtLib(model: Model, clause: { requires?: Expr; ensures: Expr }): string {
  return call("toSmtLib", model, clause);
}

