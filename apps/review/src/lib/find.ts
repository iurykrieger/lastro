// Search and filters for the proposals and features pages (P16, F83). Pure functions over the workspace the app
// already loaded: nothing here reads or writes `.lastro/`. Type-only imports keep the module runnable by Node as is,
// so the proofs in .lastro/ (subject apps/review/subjects/find.mjs) check this very code.
import type { Proposal, Feature } from "@lastro/sdk";

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------

export const STAGES = ["draft", "proposed", "in-review", "implementing", "testing", "done", "closed"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  draft: "Draft, iterating",
  proposed: "Proposed",
  "in-review": "In review",
  implementing: "Implementing",
  testing: "Testing",
  done: "Done",
  closed: "Closed",
};

export const STAGE_HINT: Record<Stage, string> = {
  draft: "Prose still being discussed, not ready for review",
  proposed: "Intents extracted, none reviewed yet",
  "in-review": "At least one intent or decision reviewed, not approved yet",
  implementing: "Approved, no proof run yet",
  testing: "Proofs ran, and not every proof passed",
  done: "Every proof passed, or applied",
  closed: "Closed without being applied",
};

type StageInput = Pick<Proposal, "status" | "intents" | "decisions" | "proofs" | "lastRun">;

/**
 * The stage a proposal is in, by the rule of P17.I1 (proposed > in review > implementing > testing > done), with
 * closed as a stage of its own for the filter. P17 moves this rule into the SDKs as proposalStage.
 */
export function proposalStage(p: StageInput): Stage {
  if (p.status === "closed") return "closed";
  if (p.status === "draft") return "draft";
  if (p.status === "applied") return "done";
  if (p.status === "open" || p.status === "changes-requested") {
    const reviewed = p.intents.some((i) => i.status !== "proposed" || i.approvals.length > 0) || p.decisions.some((d) => d.chosen !== undefined);
    return reviewed ? "in-review" : "proposed";
  }
  if (!p.lastRun) return "implementing";
  return p.lastRun.ok && p.proofs.length > 0 && p.proofs.every((x) => x.status === "passed") ? "done" : "testing";
}

// ---------------------------------------------------------------------------
// Items: what the search and the filters look at
// ---------------------------------------------------------------------------

export interface ProposalItem {
  /** Its number, once it has one: `P12`. */
  id?: string;
  slug: string;
  name: string;
  status: Proposal["status"];
  /** Lower-case text the search matches. */
  text: string;
  stage: Stage;
  /** An intent or a decision waits for the current reviewer. */
  waiting: boolean;
  submitter: string;
  /** Features its intents add, modify or remove. */
  features: string[];
}

export interface FeatureItem {
  id?: string;
  slug: string;
  name: string;
  text: string;
  proofs: "proved" | "none" | "failing" | "pending";
  /** An open proposal (not applied or closed) adds, modifies or removes it. */
  changing: boolean;
  /** Every proposal that touches it, whatever its status. */
  proposals: string[];
}

type ProposalLike = Pick<Proposal, "id" | "slug" | "name" | "description" | "prose" | "submittedBy" | "intents" | "features"> & StageInput;

export function proposalItem(p: ProposalLike, waiting: boolean): ProposalItem {
  const text = [p.id, p.slug, p.name, p.description, p.prose, ...p.intents.flatMap((i) => [i.name ?? "", i.description])].join("\n").toLowerCase();
  return { id: p.id, slug: p.slug, name: p.name, status: p.status, text, stage: proposalStage(p), waiting, submitter: p.submittedBy, features: p.features.filter((c) => c.intents.length > 0).map((c) => c.feature) };
}

const isOpen = (p: Pick<Proposal, "status">) => p.status !== "applied" && p.status !== "closed";

export function featureItem(u: Pick<Feature, "id" | "slug" | "name" | "description" | "proofs">, proposals: Pick<Proposal, "slug" | "status" | "features">[]): FeatureItem {
  const text = [u.id, u.slug, u.name, u.description, ...u.proofs.map((pf) => pf.name ?? "")].join("\n").toLowerCase();
  const touching = proposals.filter((p) => p.features.some((c) => c.feature === u.slug && c.intents.length > 0));
  const proofs = !u.proofs.length ? "none" : u.proofs.some((pf) => pf.status === "failed") ? "failing" : u.proofs.every((pf) => pf.status === "passed") ? "proved" : "pending";
  return { id: u.id, slug: u.slug, name: u.name, text, proofs, changing: touching.some(isOpen), proposals: touching.map((p) => p.slug) };
}

// ---------------------------------------------------------------------------
// Filters: one spec per page, combined with AND across filters and OR inside one
// ---------------------------------------------------------------------------

export interface FilterSpec<T> {
  /** The query key in the page's address. */
  key: string;
  label: string;
  /** "many": any of the chosen values; "one": a single value; "flag": on or off. */
  kind: "many" | "one" | "flag";
  /** The values an item has for this filter (a flag has ["on"] when it holds). */
  values: (item: T) => string[];
}

export type FindState = { q: string; filters: Record<string, string[]>; sort?: Sort };

// ---------------------------------------------------------------------------
// Order: the columns each list sorts by, and the one it starts with
// ---------------------------------------------------------------------------

export type ListName = "proposals" | "features";
export type Column = "id" | "slug" | "name" | "status" | "stage" | "proofs";
export interface Sort {
  column: Column;
  dir: "asc" | "desc";
}

export const COLUMNS: Record<ListName, Column[]> = { proposals: ["id", "slug", "name", "status", "stage"], features: ["id", "slug", "name", "proofs"] };
export const DEFAULT_SORT: Record<ListName, Sort> = { proposals: { column: "id", dir: "desc" }, features: { column: "slug", dir: "asc" } };

const STATUSES: Proposal["status"][] = ["draft", "open", "changes-requested", "approved", "proving", "proved", "applied", "closed"];
const PROOFS: FeatureItem["proofs"][] = ["failing", "none", "pending", "proved"];

type Sortable = { id?: string; slug: string; name: string; text: string; status?: Proposal["status"]; stage?: Stage; proofs?: FeatureItem["proofs"] };

/** What a column compares: an id by its number, with an item not numbered yet as the newest. */
const keyOf: Record<Column, (i: Sortable) => string | number> = {
  id: (i) => (i.id ? Number(i.id.replace(/^\D+/, "")) : Number.MAX_SAFE_INTEGER),
  slug: (i) => i.slug,
  name: (i) => i.name,
  status: (i) => STATUSES.indexOf(i.status!),
  stage: (i) => STAGES.indexOf(i.stage!),
  proofs: (i) => PROOFS.indexOf(i.proofs!),
};

const compare = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", { numeric: true }));

export function sorted<T extends Sortable>(items: T[], sort: Sort): T[] {
  const key = keyOf[sort.column];
  const way = sort.dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => way * compare(key(a), key(b)) || compare(a.slug, b.slug));
}

/** The order after choosing a column: the same one again is inverted. */
export const chooseColumn = (now: Sort, column: Column): Sort => ({ column, dir: now.column === column && now.dir === "asc" ? "desc" : "asc" });

/** What a list shows: the search and the filters, in the chosen order, with the item whose whole id was typed first. */
export function listed<T extends Sortable>(items: T[], specs: FilterSpec<T>[], state: FindState, list: ListName): T[] {
  const found = sorted(applyFind(items, specs, state), state.sort ?? DEFAULT_SORT[list]);
  const typed = found.findIndex((i) => i.id?.toLowerCase() === state.q.trim().toLowerCase());
  return typed > 0 ? [found[typed]!, ...found.slice(0, typed), ...found.slice(typed + 1)] : found;
}

export const PROPOSAL_FILTERS: FilterSpec<ProposalItem>[] = [
  { key: "stage", label: "Stage", kind: "many", values: (i) => [i.stage] },
  { key: "mine", label: "Waiting for me", kind: "flag", values: (i) => (i.waiting ? ["on"] : []) },
  { key: "by", label: "Submitted by", kind: "many", values: (i) => [i.submitter] },
  { key: "feature", label: "Feature", kind: "one", values: (i) => i.features },
];

export const PROOF_CHOICES = ["proved", "none", "failing"] as const;
export const PROOF_LABEL: Record<(typeof PROOF_CHOICES)[number], string> = { proved: "Proved", none: "Without proofs", failing: "Failing in the last run" };

export const FEATURE_FILTERS: FilterSpec<FeatureItem>[] = [
  { key: "proofs", label: "Proofs", kind: "many", values: (i) => [i.proofs] },
  { key: "changing", label: "Changing", kind: "flag", values: (i) => (i.changing ? ["on"] : []) },
  { key: "proposal", label: "Proposal", kind: "one", values: (i) => i.proposals },
];

/** Every word of the search must appear in the item's text, in any order. */
export function matchesText(text: string, q: string): boolean {
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => text.includes(w));
}

function passes<T>(item: T, spec: FilterSpec<T>, chosen: string[] | undefined): boolean {
  if (!chosen?.length) return true;
  const has = spec.values(item);
  return chosen.some((v) => has.includes(v));
}

/** The items that match the search and every filter. */
export function applyFind<T extends { text: string }>(items: T[], specs: FilterSpec<T>[], state: FindState): T[] {
  return items.filter((it) => matchesText(it.text, state.q) && specs.every((s) => passes(it, s, state.filters[s.key])));
}

/**
 * How many items each choice of a filter would give: the search and every other filter stay as they are, and this
 * filter is set to that choice alone.
 */
export function choiceCounts<T extends { text: string }>(items: T[], specs: FilterSpec<T>[], state: FindState, key: string, choices: string[]): Record<string, number> {
  const others = applyFind(
    items,
    specs.filter((s) => s.key !== key),
    state,
  );
  const spec = specs.find((s) => s.key === key)!;
  return Object.fromEntries(choices.map((c) => [c, others.filter((it) => spec.values(it).includes(c)).length]));
}

/** The distinct values items have for a filter, sorted, for filters whose choices come from the data. */
export function choicesOf<T>(items: T[], spec: FilterSpec<T>): string[] {
  return [...new Set(items.flatMap((i) => spec.values(i)))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

// ---------------------------------------------------------------------------
// The page's address
// ---------------------------------------------------------------------------

/**
 * Reads the search, the filters and the order from the route's query: q=text, key=a,b for each filter, and sort=name
 * (or sort=-name, from last to first), only for a column of the list.
 */
export function readFind(query: URLSearchParams, specs: FilterSpec<unknown>[] | FilterSpec<never>[], list?: ListName): FindState {
  const filters: Record<string, string[]> = {};
  for (const s of specs as FilterSpec<unknown>[]) {
    const raw = query.get(s.key);
    if (!raw) continue;
    const vs = raw.split(",").filter(Boolean);
    filters[s.key] = s.kind === "flag" ? (vs.includes("on") || raw === "1" ? ["on"] : []) : s.kind === "one" ? vs.slice(0, 1) : vs;
  }
  const raw = query.get("sort") ?? "";
  const column = COLUMNS[list!]?.find((c) => c === raw.replace(/^-/, ""));
  return { q: query.get("q") ?? "", filters, ...(column ? { sort: { column, dir: raw.startsWith("-") ? "desc" : "asc" } } : {}) };
}

/** The query that keeps the search, the filters and the order, in a stable order, without empty entries. */
export function writeFind(state: FindState, specs: FilterSpec<unknown>[] | FilterSpec<never>[]): string {
  const out = new URLSearchParams();
  if (state.q) out.set("q", state.q);
  for (const s of specs as FilterSpec<unknown>[]) {
    const vs = state.filters[s.key];
    if (vs?.length) out.set(s.key, s.kind === "flag" ? "on" : vs.join(","));
  }
  if (state.sort) out.set("sort", `${state.sort.dir === "desc" ? "-" : ""}${state.sort.column}`);
  return out.toString();
}

export const isEmptyFind = (state: FindState) => !state.q.trim() && Object.values(state.filters).every((v) => !v.length);

/** Says which search and filters gave no result, in words: `“fee”, Stage: In review or Done, Waiting for me`. */
export function describeFind(state: FindState, specs: FilterSpec<unknown>[] | FilterSpec<never>[], label: (key: string, value: string) => string = (_k, v) => v): string {
  const parts: string[] = [];
  if (state.q.trim()) parts.push(`“${state.q.trim()}”`);
  for (const s of specs as FilterSpec<unknown>[]) {
    const vs = state.filters[s.key];
    if (!vs?.length) continue;
    parts.push(s.kind === "flag" ? s.label : `${s.label}: ${vs.map((v) => label(s.key, v)).join(" or ")}`);
  }
  return parts.join(", ");
}
