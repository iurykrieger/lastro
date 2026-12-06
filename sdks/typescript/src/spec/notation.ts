/**
 * The readable notation: a deterministic, multi-line view of one proof for
 * people, generated from LSL and never parsed back. LSL stays the only format
 * the engines read, prove, hash and store.
 *
 *   proof P-001.PF-01 on next_use_case_id
 *   ensures
 *     -- "above every existing and reserved number"
 *     output.next > input.a
 *     and output.next > input.b
 *
 * The Go and .NET SDKs render the same text byte for byte (cross-checked).
 */
import type { Model, Value } from "../types.js";
import type { MachineModel } from "../machine.js";
import { canonicalJson } from "../artifact.js";
import type { Expr, Op } from "./expr.js";

/** The parts of a proof the notation reads. */
export interface RenderableProof {
  id: string;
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

const PREC: Partial<Record<Op, number>> = {
  implies: 1,
  iff: 1,
  or: 2,
  and: 3,
  not: 4,
  eq: 5,
  neq: 5,
  lt: 5,
  le: 5,
  gt: 5,
  ge: 5,
  in: 5,
  add: 6,
  sub: 6,
  mul: 7,
};

const WORD: Partial<Record<Op, string>> = {
  implies: "implies",
  iff: "exactly when",
  or: "or",
  and: "and",
  eq: "=",
  neq: "!=",
  lt: "<",
  le: "<=",
  gt: ">",
  ge: ">=",
  add: "+",
  sub: "-",
  mul: "*",
};

const ASSOCIATIVE = new Set<Op>(["and", "or", "add", "mul"]);

/** A number as the notation prints it: integers without a decimal point. */
function num(n: number): string {
  return Number.isInteger(n) ? n.toFixed(0) : String(n);
}

function str(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** A constant: strings quoted, numbers and booleans as written. */
export function notationValue(v: Value): string {
  if (typeof v === "string") return str(v);
  if (typeof v === "number") return num(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return "null";
}

/** An input or output by its label, when the model gives one, else by its name. */
export function notationVar(name: string, model?: Model | MachineModel): string {
  const [ns, rest] = name.startsWith("in.") ? ["input", name.slice(3)] : name.startsWith("out.") ? ["output", name.slice(4)] : ["", name];
  if (!ns) return name;
  const m = model as Partial<Model> | undefined;
  const domain = (ns === "input" ? m?.inputs : m?.outputs)?.[rest] as { label?: string } | undefined;
  return domain?.label ? `${ns} ${str(domain.label)}` : `${ns}.${rest}`;
}

function precOf(e: Expr): number {
  if ("op" in e) return e.op === "ite" ? 0 : PREC[e.op]!;
  return 9;
}

/** One expression on one line. `parent` is the precedence of the operator it sits in (0 at the top). */
export function notationExpr(e: Expr, model?: Model | MachineModel, parent = 0, parentOp?: Op): string {
  const text = bare(e, model);
  if (!("op" in e)) return text;
  const p = precOf(e);
  const mixed = e.op === "and" && parentOp === "or";
  const wrap = parent > 0 && (p < parent || (p === parent && !(e.op === parentOp && ASSOCIATIVE.has(e.op))) || e.op === "ite" || mixed);
  return wrap ? `(${text})` : text;
}

function bare(e: Expr, model?: Model | MachineModel): string {
  if ("const" in e) return notationValue(e.const);
  if ("var" in e) return notationVar(e.var, model);
  if ("call" in e) return `${e.call}(${e.args.map((a) => notationExpr(a, model)).join(", ")})`;
  const a = e.args;
  const p = precOf(e);
  switch (e.op) {
    case "not":
      return `not ${notationExpr(a[0]!, model, p, e.op)}`;
    case "ite":
      return `if ${notationExpr(a[0]!, model)} then ${notationExpr(a[1]!, model)} else ${notationExpr(a[2]!, model)}`;
    case "in":
      return `${notationExpr(a[0]!, model, p + 0.5, e.op)} is one of {${a.slice(1).map((x) => notationExpr(x, model)).join(", ")}}`;
    default: {
      // Binary and n-ary infix. Comparisons and implications do not chain, so their operands sit one level tighter.
      const tight = ASSOCIATIVE.has(e.op) ? p : p + 0.5;
      return a.map((x, i) => notationExpr(x, model, i === 0 && e.op === "sub" ? p - 0.5 : tight, e.op)).join(` ${WORD[e.op]} `);
    }
  }
}

/** The condition lines of one block: each top-level `and` on its own line. */
export function conditionsOf(e: Expr): Expr[] {
  return "op" in e && e.op === "and" ? e.args : [e];
}

/** How many condition lines a proof has: the number of quotes its `because` holds. */
export function conditionCount(check: RenderableProof["check"]): number {
  if (check.kind === "scenario") return 1;
  if (check.kind === "driven") return check.steps.length;
  if (check.kind === "property") return conditionsOf(check.invariant).length;
  return (check.requires ? conditionsOf(check.requires).length : 0) + conditionsOf(check.ensures).length;
}

function quoteLine(q: string): string {
  return `  -- "${q.replace(/\s+/g, " ").trim()}"`;
}

/** A scenario on one line: its input, then its expectation. */
export function scenarioLine(input: Record<string, Value>, expect: Expr, model?: Model | MachineModel): string {
  return `given ${Object.keys(input).sort().map((k) => `${notationVar(`in.${k}`, model)} = ${notationValue(input[k]!)}`).join(", ")} expect ${notationExpr(expect, model)}`;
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
  const out: string[] = [`proof ${proof.id} on ${proof.model}`];
  const lines: RenderedProof["lines"] = [];
  const because = proof.because ?? [];
  let n = 0;
  const cond = (text: string) => {
    const q = because[n++];
    if (q && q.trim()) out.push(quoteLine(q));
    out.push(text);
    if (q && q.trim()) lines.push({ line: out.length, quote: q });
  };
  // With several conditions, each one is an operand of the block's `and`: an `or`, an implication or an `if` is
  // parenthesized so the line cannot be misread. A single condition needs no parentheses.
  const block = (head: string, e: Expr) => {
    out.push(head);
    const conds = conditionsOf(e);
    const parent = conds.length > 1 ? PREC.and! : 0;
    conds.forEach((c, i) => cond(`  ${i === 0 ? "" : "and "}${notationExpr(c, model, parent, conds.length > 1 ? "and" : undefined)}`));
  };
  const c = proof.check;
  if (c.kind === "clause") {
    if (c.requires) block("when", c.requires);
    block("ensures", c.ensures);
  } else if (c.kind === "machine") {
    // A state-machine clause: an invariant holds in every reachable state, a step relates a state (input.*) to the
    // next one (output.*), a reach names a state some interleaving gets to.
    if (c.clause === "invariant") block("always", c.ensures);
    else if (c.clause === "reach") block("reachable", c.ensures);
    else {
      if (c.requires) block("when", c.requires);
      block("after each step", c.ensures);
    }
  } else if (c.kind === "driven") {
    out.push(`on ${c.surface.kind} ${str(c.surface.locator)}`);
    if (c.tolerance) out.push(`within ${num(c.tolerance)} of the reference screen`);
    out.push("steps");
    c.steps.forEach((s, i) => cond(`  ${i + 1}. given ${notationFields(s.input)} expect ${notationFields(s.expect)}`));
  } else if (c.kind === "property") {
    out.push(`on ${c.surface.kind} ${str(c.surface.locator)}`, "actions");
    for (const a of c.actions) out.push(`  ${canonicalJson(a)}`);
    block("always", c.invariant);
  } else {
    const q = because[0];
    if (q && q.trim()) out.push(quoteLine(q).slice(2));
    out.push("given");
    if (q && q.trim()) lines.push({ line: out.length, quote: q });
    for (const k of Object.keys(c.input).sort()) out.push(`  ${notationVar(`in.${k}`, model)} = ${notationValue(c.input[k]!)}`);
    out.push("expect", `  ${notationExpr(c.expect, model)}`);
  }
  return { text: out.join("\n"), lines };
}
