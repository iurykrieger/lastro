/**
 * Finite and infinite value domains for model inputs/outputs.
 *
 * A model whose inputs are all finite (and small enough) can be verified by
 * exhaustive enumeration, which is a complete proof over the declared domain.
 */
import { call } from "../engine.js";
import type { Env } from "../types.js";

export type Domain = (
  | { type: "bool" }
  | { type: "enum"; values: (string | number)[] }
  | { type: "int"; min?: number; max?: number }
  | { type: "string"; examples?: string[] }
  /** Exact decimals with up to `places` digits after the point (2 when absent). */
  | { type: "decimal"; min?: number; max?: number; places?: number }
  /** Lists of up to `max` items. */
  | { type: "list"; items: Domain; max?: number }
) & {
  /** Display-only name for the readable notation; never part of a domain, a verdict or a hash. */
  label?: string;
};

export const D = {
  bool: (): Domain => ({ type: "bool" }),
  enum: (...values: (string | number)[]): Domain => ({ type: "enum", values }),
  int: (min?: number, max?: number): Domain => ({ type: "int", min, max }),
  string: (...examples: string[]): Domain => ({ type: "string", examples }),
  decimal: (min?: number, max?: number, places?: number): Domain => ({ type: "decimal", min, max, places }),
  list: (items: Domain, max?: number): Domain => ({ type: "list", items, max }),
};

export function domainOf(d: Domain): Domain {
  return d;
}

export function domainSize(d: Domain): number {
  return call("domainSize", d) ?? Infinity;
}

export function spaceSize(table: Record<string, Domain>): number {
  return call("spaceSize", table) ?? Infinity;
}

/** Cartesian product of a record of finite domains, in a deterministic order. */
export function* enumerateSpace(table: Record<string, Domain>): Generator<Env> {
  yield* call<Env[]>("enumerateSpace", table);
}

export function inDomain(v: unknown, d: Domain): boolean {
  return call("inDomain", v, d);
}
