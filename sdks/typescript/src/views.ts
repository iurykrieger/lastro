/**
 * Behavior views: pictures extracted with an intent (P-009, F-073).
 *
 * A view is a JSON document naming one picture from a fixed catalog and the
 * fields it shows. It is never code and never an expression to evaluate. Views
 * are stored on their intent, so the intent's hash covers them; they decide no
 * verdict and change no proof.
 *
 * Catalog:
 * - layout:      a wireframe of the screen after the change, composed from the kit's
 *                blocks, each marked add, change, remove or same.
 * - table:       `fields` are the columns, `rows` the values.
 * - heatmap:     `fields` are [x, y, value]; each row is one cell.
 * - line, bar:   `fields[0]` is the x axis, the other fields are series.
 * - statechart:  `nodes` are states (the first is the initial one), `edges` transitions labeled by event.
 * - flow, graph: `nodes` and labeled `edges`.
 */
import { call } from "./engine.js";
import type { Model } from "./types.js";

export type ViewKind = "layout" | "table" | "heatmap" | "line" | "bar" | "statechart" | "flow" | "graph";
export const VIEW_KINDS: readonly ViewKind[] = ["layout", "table", "heatmap", "line", "bar", "statechart", "flow", "graph"];

export type LayoutBlockKind = "page" | "sidebar" | "header" | "card" | "table" | "form" | "button" | "chart" | "graph" | "text";
export const LAYOUT_BLOCKS: readonly LayoutBlockKind[] = ["page", "sidebar", "header", "card", "table", "form", "button", "chart", "graph", "text"];

export type BlockMark = "add" | "change" | "remove" | "same";
export const BLOCK_MARKS: readonly BlockMark[] = ["add", "change", "remove", "same"];

export interface LayoutBlock {
  id: string;
  block: LayoutBlockKind;
  label: string;
  mark: BlockMark;
  /** The id of the enclosing block; empty for a top-level block. */
  parent: string;
}

export interface ViewNode {
  id: string;
  label: string;
}

export interface ViewEdge {
  from: string;
  to: string;
  label: string;
}

/** A view as stored on its intent: only the parts its kind uses. */
export interface IntentView {
  kind: ViewKind;
  title: string;
  /** The model whose fields the view shows; absent when it shows values the intent names. */
  model?: string;
  fields?: string[];
  rows?: string[][];
  blocks?: LayoutBlock[];
  nodes?: ViewNode[];
  edges?: ViewEdge[];
}

/** A view as the extraction answers it: every key present, unused ones empty. */
export interface ViewOut {
  kind: string;
  title: string;
  model: string;
  fields: string[];
  rows: string[][];
  blocks: LayoutBlock[];
  nodes: ViewNode[];
  edges: ViewEdge[];
}

/**
 * Check one extracted view against the catalog and the models. Returns the view
 * as stored, or the problems that make the SDK drop it.
 */
export function checkView(v: Partial<ViewOut>, models: Record<string, Model> = {}): { view?: IntentView; problems: string[] } {
  return call("checkView", v, models);
}

/** Check an intent's extracted views: keep the valid ones, and say why each other one was dropped. */
export function checkViews(where: string, views: Partial<ViewOut>[] | undefined, models: Record<string, Model> = {}): { views: IntentView[]; warnings: string[] } {
  return call("checkViews", where, views, models);
}

