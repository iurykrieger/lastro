// Every proposal of the repository in one list, on the persistent server (P62): the order, the search, the filters and
// the groups of features. Pure functions over what the server answers, with type-only imports, so the proofs (subject
// apps/review/subjects/all.mjs) check this very code. Which copy a row shows, its state and its worktrees come decided
// by the server (crates/lastro-core/src/host/everywhere.rs).
import type { Proposal } from "@lastro/sdk";

export type RowState = "open" | "done" | "closed";

export interface WorktreeCopy {
  /** The folder's name, with more of its path when another worktree's folder has the same. */
  name: string;
  /** Its address on the server: `w/<folder>/`. */
  at: string;
  changedAt: string;
}

export interface Row extends Pick<Proposal, "id" | "slug" | "name" | "status" | "submittedBy" | "policy" | "intents" | "decisions" | "features"> {
  state: RowState;
  changedAt: string;
  /** The worktree with the newest copy; absent when only main's document is left. */
  at?: string;
  /** The worktrees that hold it, newest first; none once its document is on main. */
  worktrees: WorktreeCopy[];
}

/** What `GET /api/proposals` answers. */
export interface Everything {
  reviewer: string;
  reviewerAvatar?: string;
  home: string | null;
  proposals: Row[];
  /** The features as they are on main. */
  features: { id?: string; slug: string; name: string }[];
  /** Worktrees with something that could not be read. */
  errors: { name: string; error: string }[];
}

/** A row and how many of its items wait for the reviewer. */
export interface Item {
  row: Row;
  waits: number;
}

export const SHOWN = ["open", "done", "all"] as const;
export type Shown = (typeof SHOWN)[number];

export interface AllFind {
  q: string;
  state: Shown;
  mine: boolean;
}

export const inState = (row: Pick<Row, "state">, state: Shown) => state === "all" || row.state === state;

const textOf = (r: Row) => [r.name, r.id, r.slug, ...r.worktrees.map((w) => w.name)].join("\n").toLowerCase();

/** What waits for the reviewer first, then what changed last. */
export const byNeed = (a: Item, b: Item) => Number(b.waits > 0) - Number(a.waits > 0) || Date.parse(b.row.changedAt) - Date.parse(a.row.changedAt) || a.row.slug.localeCompare(b.row.slug, "en");

export function found(items: Item[], { q, state, mine }: AllFind): Item[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => inState(i.row, state) && (!mine || i.waits > 0) && words.every((w) => textOf(i.row).includes(w))).sort(byNeed);
}

export const readAll = (q: URLSearchParams): AllFind => ({ q: q.get("q") ?? "", state: SHOWN.find((s) => s === q.get("state")) ?? "open", mine: q.get("mine") === "on" });

export function writeAll({ q, state, mine }: AllFind): string {
  return new URLSearchParams([...(q ? [["q", q]] : []), ...(state !== "open" ? [["state", state]] : []), ...(mine ? [["mine", "on"]] : [])]).toString();
}

export interface FeatureRow {
  id?: string;
  slug: string;
  name: string;
  /** It is on main; false for one that an open proposal adds. */
  onMain: boolean;
  changes: { row: Row; change: Proposal["features"][number]["change"] }[];
}

export type FeatureGroup = "several" | "one" | "none";

/** The features by how many open proposals change them: more than one, one, none. Each group by name. */
export function featureGroups(features: Everything["features"], rows: Row[]): Record<FeatureGroup, FeatureRow[]> {
  const all = new Map<string, FeatureRow>(features.map((f) => [f.slug, { ...f, onMain: true, changes: [] }]));
  for (const row of rows.filter((r) => r.state === "open"))
    for (const c of row.features.filter((c) => c.intents.length > 0)) {
      const f = all.get(c.feature) ?? { slug: c.feature, name: c.name, onMain: false, changes: [] };
      f.changes.push({ row, change: c.change });
      all.set(c.feature, f);
    }
  const out: Record<FeatureGroup, FeatureRow[]> = { several: [], one: [], none: [] };
  for (const f of [...all.values()].sort((a, b) => a.name.localeCompare(b.name))) out[f.changes.length > 1 ? "several" : f.changes.length ? "one" : "none"].push(f);
  return out;
}
