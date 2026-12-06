/**
 * Behavior views: pictures extracted with an intent (P-009, UC-073).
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

const S = { type: "string" };
const SA = { type: "array", items: S };

/** The JSON schema of one view in the extraction answer. */
export const VIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "title", "model", "fields", "rows", "blocks", "nodes", "edges"],
  properties: {
    kind: { type: "string", enum: [...VIEW_KINDS] },
    title: S,
    model: S,
    fields: SA,
    rows: { type: "array", items: SA },
    blocks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "block", "label", "mark", "parent"],
        properties: { id: S, block: { type: "string", enum: [...LAYOUT_BLOCKS] }, label: S, mark: { type: "string", enum: [...BLOCK_MARKS] }, parent: S },
      },
    },
    nodes: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "label"], properties: { id: S, label: S } } },
    edges: { type: "array", items: { type: "object", additionalProperties: false, required: ["from", "to", "label"], properties: { from: S, to: S, label: S } } },
  },
};

const TABULAR: readonly ViewKind[] = ["table", "heatmap", "line", "bar"];
const NODAL: readonly ViewKind[] = ["statechart", "flow", "graph"];

/**
 * Check one extracted view against the catalog and the models. Returns the view
 * as stored, or the problems that make the SDK drop it.
 */
export function checkView(v: Partial<ViewOut>, models: Record<string, Model> = {}): { view?: IntentView; problems: string[] } {
  const problems: string[] = [];
  const kind = v.kind as ViewKind;
  if (!VIEW_KINDS.includes(kind)) return { problems: [`unknown kind "${v.kind}"`] };
  const title = (v.title ?? "").trim();
  if (!title) problems.push("a view needs a title");
  const view: IntentView = { kind, title };
  const modelName = (v.model ?? "").trim();
  const model = modelName ? models[modelName] : undefined;
  if (modelName && !model) problems.push(`unknown model "${modelName}"`);

  if (kind === "layout") {
    const blocks = v.blocks ?? [];
    if (!blocks.length) problems.push("a layout needs blocks");
    const ids = new Set<string>();
    for (const b of blocks) {
      if (!b.id) problems.push("a block needs an id");
      else if (ids.has(b.id)) problems.push(`duplicate block id "${b.id}"`);
      ids.add(b.id);
      if (!LAYOUT_BLOCKS.includes(b.block)) problems.push(`unknown block "${b.block}"`);
      if (!BLOCK_MARKS.includes(b.mark)) problems.push(`unknown mark "${b.mark}"`);
    }
    for (const b of blocks) if (b.parent && (!ids.has(b.parent) || b.parent === b.id)) problems.push(`block "${b.id}" names unknown parent "${b.parent}"`);
    view.blocks = blocks.map((b) => ({ id: b.id, block: b.block, label: b.label ?? "", mark: b.mark, parent: b.parent ?? "" }));
  } else if (TABULAR.includes(kind)) {
    const fields = v.fields ?? [];
    const need = kind === "table" ? 1 : kind === "heatmap" ? 3 : 2;
    if (kind === "heatmap" ? fields.length !== 3 : fields.length < need) problems.push(`a ${kind} needs ${kind === "heatmap" ? "exactly" : "at least"} ${need} field${need > 1 ? "s" : ""}`);
    if (new Set(fields).size !== fields.length) problems.push("duplicate field");
    for (const f of fields) {
      if (!f.trim()) problems.push("a field needs a name");
      else if (model && !(f in model.inputs) && !(f in model.outputs)) problems.push(`unknown field "${f}" in model "${modelName}"`);
    }
    const rows = v.rows ?? [];
    rows.forEach((r, k) => r.length !== fields.length && problems.push(`row ${k + 1} has ${r.length} values for ${fields.length} fields`));
    if (model) view.model = modelName;
    view.fields = [...fields];
    view.rows = rows.map((r) => [...r]);
  } else if (NODAL.includes(kind)) {
    const nodes = v.nodes ?? [];
    if (!nodes.length) problems.push(`a ${kind} needs nodes`);
    const ids = new Set<string>();
    for (const n of nodes) {
      if (!n.id) problems.push("a node needs an id");
      else if (ids.has(n.id)) problems.push(`duplicate node id "${n.id}"`);
      ids.add(n.id);
    }
    const edges = v.edges ?? [];
    for (const e of edges) for (const end of [e.from, e.to]) if (!ids.has(end)) problems.push(`edge ${e.from} -> ${e.to} names unknown node "${end}"`);
    if (model) view.model = modelName;
    view.nodes = nodes.map((n) => ({ id: n.id, label: n.label ?? "" }));
    view.edges = edges.map((e) => ({ from: e.from, to: e.to, label: e.label ?? "" }));
  }
  return problems.length ? { problems } : { view, problems };
}

/** Check an intent's extracted views: keep the valid ones, and say why each other one was dropped. */
export function checkViews(where: string, views: Partial<ViewOut>[] | undefined, models: Record<string, Model> = {}): { views: IntentView[]; warnings: string[] } {
  const out: IntentView[] = [];
  const warnings: string[] = [];
  (views ?? []).forEach((v, k) => {
    const { view, problems } = checkView(v, models);
    if (view) out.push(view);
    else warnings.push(`${where}: dropped view ${k + 1}${v.title ? ` ("${v.title}")` : ""}: ${problems.join("; ")}`);
  });
  return { views: out, warnings };
}

/** The input-to-output models among a workspace's models: the ones a view may name (state machines are drawn from their proofs). */
export function ioModels(models?: Record<string, Model | { kind: "machine" }>): Record<string, Model> {
  return Object.fromEntries(Object.entries(models ?? {}).filter(([, m]) => (m as { kind?: string }).kind !== "machine")) as Record<string, Model>;
}
