/**
 * Behavior pictures: plain data the kit draws (P-009, UC-070 and UC-073). The review app computes them from a
 * proposal, its models and its proofs, or reads them from the views extracted with an intent; the kit never
 * evaluates anything, it only draws.
 */

/** What an intent does to a part of the picture. */
export type Mark = "add" | "change" | "remove" | "same";

export interface Axis {
  name: string;
  ticks: string[];
}

/** A grid of outcomes: one cell per (x, y), labeled by the outcome it shows. */
export interface HeatGrid {
  x: Axis;
  y: Axis;
  /** cells[row][column]: the outcome at (x.ticks[column], y.ticks[row]); "" when there is none. */
  cells: string[][];
}

export interface GraphNode {
  id: string;
  label: string;
  mark?: Mark;
}

export interface GraphEdge {
  from: string;
  to: string;
  label: string;
  mark?: Mark;
}

export interface WireBlock {
  id: string;
  block: string;
  label: string;
  mark: Mark;
  parent: string;
}

/** Outcomes that are not values: every output is allowed, or none is. */
export const ANY = "any output";
export const CONFLICT = "no output satisfies the rule";

export type Picture =
  | {
      kind: "decision";
      /** Input columns, then the outcome column. */
      inputs: string[];
      output: string;
      rows: { inputs: string[]; outcome: string }[];
      /** Outcome legend, in a fixed order (color follows the outcome, never its rank). */
      outcomes: string[];
      heat?: HeatGrid;
      /** How many input combinations the picture covers: the whole space the proof covers. */
      space: number;
    }
  | { kind: "table"; fields: string[]; rows: string[][] }
  | { kind: "heatmap"; heat: HeatGrid; outcomes: string[] }
  | { kind: "line" | "bar"; fields: string[]; rows: string[][] }
  | {
      kind: "statechart" | "flow" | "graph";
      nodes: GraphNode[];
      edges: GraphEdge[];
    }
  | { kind: "layout"; blocks: WireBlock[] };

/** A picture with its caption, where it came from, and the rule it shows in readable notation. */
export interface Figure {
  id: string;
  title: string;
  picture: Picture;
  /** "computed": drawn from the proposal, the models and the proofs; "ai": a view extracted with the intent. */
  origin: "computed" | "ai";
  /** The rule beside the picture, one line per clause. */
  rule?: string[];
}

/** The categorical color of the n-th outcome (fixed order, never cycled past eight). */
export function seriesColor(n: number): string {
  return n < 8 ? `var(--series-${n + 1})` : "hsl(var(--muted-foreground))";
}
