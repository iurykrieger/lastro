// How each kind of demonstration is composed (P-compose-demonstrations-by-kind): the views each kind offers, and the
// comparisons behind the diagram, JSON, CSV, API, terminal and examples compositions. Pure functions with no imports,
// so the components draw them and Lastro's subjects run them as written (Node's type stripping).

export type DemoKind = "screenshot" | "recording" | "flowchart" | "sequence" | "statechart" | "data" | "api" | "terminal" | "examples";
export type DemoView = "side" | "slider" | "onion" | "before" | "after" | "unified" | "code" | "diff" | "text" | "rows" | "all";

/** The views each kind offers, the first one opened by default. */
export const VIEWS: Record<DemoKind, DemoView[]> = {
  screenshot: ["side", "slider", "onion", "before", "after"],
  recording: ["side", "before", "after"],
  flowchart: ["side", "unified", "before", "after", "code"],
  sequence: ["unified", "side", "before", "after", "code"],
  statechart: ["side", "unified", "before", "after", "code"],
  data: ["diff", "side", "text"],
  api: ["diff", "side", "text"],
  terminal: ["side", "unified", "before", "after"],
  examples: ["rows", "all"],
};

export const VIEW_LABELS: Record<DemoView, [string, string]> = {
  side: ["Side by side", "Lado a lado"],
  slider: ["Slider", "Deslizar"],
  onion: ["Onion skin", "Sobreposição"],
  before: ["Before only", "Só o antes"],
  after: ["After only", "Só o depois"],
  unified: ["Unified", "Unificado"],
  code: ["Code", "Código"],
  diff: ["Differences", "Diferenças"],
  text: ["Text", "Texto"],
  rows: ["Changed rows", "Linhas que mudam"],
  all: ["All rows", "Todas as linhas"],
};

export type Mark = "added" | "removed" | "changed" | "same";

// ---------------------------------------------------------------------------------------------------------------
// Diagrams

export const DIAGRAM_KINDS: DemoKind[] = ["flowchart", "sequence", "statechart"];

/** The kinds drawn as pictures, which the toolbar zooms. */
export const zooms = (kind: DemoKind) => kind === "screenshot" || DIAGRAM_KINDS.includes(kind);

export interface DiagramElements {
  nodes: string[];
  edges: string[];
}

const SKIP = /^(%%|flowchart\b|graph\b|sequenceDiagram\b|stateDiagram(-v2)?\b|end\b|subgraph\b|classDef\b|class\b|style\b|linkStyle\b|click\b|direction\b|note\b|loop\b|alt\b|else\b|opt\b|par\b|and\b|rect\b|critical\b|break\b|activate\b|deactivate\b|autonumber\b|title\b|accTitle\b|accDescr\b)/;
const ARROW = /\s*<?(?:[-=.]{2,}|-)(?:>>|>|x|o|\))?[+-]?\s*/;
const star = (n: string) => (n === "__star__" ? "[*]" : n);

/**
 * The nodes and edges of a Mermaid flowchart, sequence or state diagram, by name: a node by its id, an edge as
 * "from->to". Labels, quotes and edge texts are left out, so a relabeled node is the same node.
 */
export function diagramElements(text: string): DiagramElements {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  for (const raw of text.split("\n")) {
    let line = raw.trim();
    const declared = line.match(/^(?:participant|actor)\s+(\w+)/) ?? line.match(/^state\s+(?:"[^"]*"\s+as\s+)?(\w+)/);
    if (declared) {
      nodes.add(declared[1]!);
      continue;
    }
    if (!line || SKIP.test(line)) continue;
    line = line.replace(/\[\*\]/g, "__star__").replace(/"[^"]*"/g, "");
    // Labels in brackets, innermost first: a["x"], b((x)), c{x}, d([x]).
    for (let k = 0; k < 6 && /[[({][^[\](){}]*[\])}]/.test(line); k++) line = line.replace(/[[({][^[\](){}]*[\])}]/g, "");
    line = line
      .replace(/\|[^|]*\|/g, "")
      .replace(/\s(--|==|-\.)\s.*?\s(-->|==>|\.->)/g, " --> ")
      .replace(/:.*$/, "");
    const segments = line
      .split(ARROW)
      .map((s) => s.split("&").map((x) => x.trim().match(/^\w+/)?.[0]).filter((x): x is string => !!x))
      .filter((s) => s.length);
    segments.flat().forEach((n) => nodes.add(star(n)));
    for (let k = 1; k < segments.length; k++) for (const a of segments[k - 1]!) for (const b of segments[k]!) edges.add(`${star(a)}->${star(b)}`);
  }
  return { nodes: [...nodes], edges: [...edges] };
}

export interface DiagramMark {
  element: "node" | "edge";
  name: string;
  mark: "added" | "removed" | "same";
}

/** Every node and edge of either file, marked by whether it is only in the after (added), only in the before, or in both. */
export function diagramMarks(before: string | undefined, after: string | undefined): DiagramMark[] {
  const b = diagramElements(before ?? "");
  const a = diagramElements(after ?? "");
  const out: DiagramMark[] = [];
  for (const element of ["node", "edge"] as const) {
    const was = new Set(element === "node" ? b.nodes : b.edges);
    const is = element === "node" ? a.nodes : a.edges;
    for (const name of is) out.push({ element, name, mark: was.has(name) ? "same" : "added" });
    for (const name of was) if (!is.includes(name)) out.push({ element, name, mark: "removed" });
  }
  return out;
}

/**
 * The Mermaid source of the unified drawing: the after file, with the lines of the before that hold a removed node or
 * edge added back, so the drawing can show them (marked removed). Only for flowcharts and state machines.
 */
export function unifiedSource(before: string | undefined, after: string | undefined): string {
  const marks = diagramMarks(before, after).filter((m) => m.mark === "removed");
  if (!before || !after || !marks.length) return after ?? before ?? "";
  const gone = new Set(marks.map((m) => m.name));
  const extra = before.split("\n").filter((line) => {
    const e = diagramElements(line);
    return e.edges.some((x) => gone.has(x)) || (e.edges.length === 0 && e.nodes.some((x) => gone.has(x)));
  });
  return `${after.replace(/\n+$/, "")}\n${extra.join("\n")}\n`;
}

/** What one side of a diagram shows: its drawing, its error with its text, or a note that the side does not exist. */
export type PaneShows = "drawing" | "error" | "missing";

export function diagramPane(side: { text?: string; error?: string }): PaneShows {
  if (side.text === undefined) return "missing";
  return side.error ? "error" : "drawing";
}

// ---------------------------------------------------------------------------------------------------------------
// JSON, compared by the path of each value

export interface JsonNode {
  key: string;
  path: string;
  mark: Mark;
  /** Objects and arrays on both sides have children; any other value is a leaf. */
  type: "object" | "array" | "value";
  before?: unknown;
  after?: unknown;
  children?: JsonNode[];
  /** For a container: how many of its children are unchanged (folded beside the changed ones). */
  unchanged: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Two JSON values compared path by path: a value only after is added, only before removed, different changed. */
export function jsonDiff(before: unknown, after: unknown, key = "$", path = "$"): JsonNode {
  if ((isObj(before) && isObj(after)) || (Array.isArray(before) && Array.isArray(after))) {
    const arr = Array.isArray(after);
    const keys = arr
      ? Array.from({ length: Math.max((before as unknown[]).length, (after as unknown[]).length) }, (_, i) => String(i))
      : [...new Set([...Object.keys(before as object), ...Object.keys(after as object)])];
    const children = keys.map((k) =>
      jsonDiff((before as Record<string, unknown>)[k], (after as Record<string, unknown>)[k], k, arr ? `${path}[${k}]` : `${path}.${k}`),
    );
    const unchanged = children.filter((c) => c.mark === "same").length;
    return { key, path, type: arr ? "array" : "object", mark: unchanged === children.length ? "same" : "changed", before, after, children, unchanged };
  }
  const v = after === undefined ? before : after;
  const type = Array.isArray(v) ? "array" : isObj(v) ? "object" : "value";
  const mark: Mark = before === undefined && after === undefined ? "same" : before === undefined ? "added" : after === undefined ? "removed" : same(before, after) ? "same" : "changed";
  return { key, path, type, mark, before, after, unchanged: 0 };
}

/** A changed value shows its old value struck beside the new one. */
export const struck = (n: JsonNode) => n.mark === "changed" && !n.children;

/** Parses JSON; not ok when the text is missing or is not JSON. */
export function parseJson(text: string | undefined): { ok: true; value: unknown } | { ok: false } {
  if (text === undefined) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// CSV

/** The rows of a CSV text (quoted cells may hold commas, quotes doubled). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") {
        cells.push(cur);
        cur = "";
      } else cur += ch;
    }
    cells.push(cur);
    rows.push(cells);
  }
  return rows;
}

export interface CsvRow {
  cells: string[];
  /** The before cells of a row whose cells changed. */
  was?: string[];
  mark: Mark;
  /** The columns whose cell changed. */
  changedCells: number[];
}

/**
 * Two CSV files as one table: the header from the after (else the before), rows matched by their first cell. A row only
 * after is added, only before removed, and a row whose cells differ is changed with those cells marked.
 */
export function csvDiff(before: string | undefined, after: string | undefined): { header: string[]; rows: CsvRow[] } {
  const b = parseCsv(before ?? "");
  const a = parseCsv(after ?? "");
  const header = a[0] ?? b[0] ?? [];
  const bRows = b.slice(1);
  const aRows = a.slice(1);
  const byKey = new Map(bRows.map((r) => [r[0], r]));
  const keys = new Set(aRows.map((r) => r[0]));
  const rows: CsvRow[] = [];
  // Removed rows sit where they were: after the row that preceded them in the before.
  const removedAfter = new Map<string | undefined, string[][]>();
  let prev: string | undefined;
  for (const r of bRows) {
    if (!keys.has(r[0])) removedAfter.set(prev, [...(removedAfter.get(prev) ?? []), r]);
    else prev = r[0];
  }
  const pushRemoved = (k: string | undefined) => (removedAfter.get(k) ?? []).forEach((r) => rows.push({ cells: r, mark: "removed", changedCells: [] }));
  pushRemoved(undefined);
  for (const r of aRows) {
    const old = byKey.get(r[0]);
    if (!old) rows.push({ cells: r, mark: "added", changedCells: [] });
    else {
      const changedCells = r.map((c, i) => (c === old[i] ? -1 : i)).filter((i) => i >= 0);
      for (let i = r.length; i < old.length; i++) changedCells.push(i);
      rows.push(changedCells.length ? { cells: r, was: old, mark: "changed", changedCells } : { cells: r, mark: "same", changedCells: [] });
    }
    pushRemoved(r[0]);
  }
  return { header, rows };
}

// ---------------------------------------------------------------------------------------------------------------
// API contract

export interface ApiCall {
  method: string;
  path: string;
  status: string;
  /** What follows the status on its line, such as the content type. */
  type: string;
  body: string;
}

/** An API contract file: "METHOD /path", then "STATUS type", then the body. */
export function parseApi(text: string | undefined): ApiCall | undefined {
  if (text === undefined) return undefined;
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const req = (lines[0] ?? "").trim().match(/^([A-Z]+)\s+(\S+)/);
  const res = (lines[1] ?? "").trim().match(/^(\d{3})\b\s*(.*)$/);
  if (!req) return { method: "", path: "", status: "", type: "", body: text.trim() };
  return { method: req[1]!, path: req[2]!, status: res?.[1] ?? "", type: res?.[2] ?? "", body: lines.slice(res ? 2 : 1).join("\n").trim() };
}

/** The header marks of a contract (each part marked when it differs) and the body, compared by path when it is JSON. */
export function apiDiff(before: string | undefined, after: string | undefined) {
  const b = parseApi(before);
  const a = parseApi(after);
  const differs = (k: "method" | "path" | "status") => !!b && !!a && b[k] !== a[k];
  const jb = parseJson(b?.body || undefined);
  const ja = parseJson(a?.body || undefined);
  const json = (jb.ok || !b?.body) && (ja.ok || !a?.body) && (jb.ok || ja.ok) ? jsonDiff(jb.ok ? jb.value : undefined, ja.ok ? ja.value : undefined) : undefined;
  const changed = json ? json.mark !== "same" : (b?.body ?? "") !== (a?.body ?? "");
  return { before: b, after: a, method: differs("method"), path: differs("path"), status: differs("status"), json, body: changed ? ("changed" as const) : ("same" as const) };
}

// ---------------------------------------------------------------------------------------------------------------
// Terminal

export interface TerminalLine {
  text: string;
  /** The command line: the one that starts with "$". */
  command: boolean;
  mark: "added" | "removed" | "none";
}

const isCommand = (line: string) => /^\s*\$/.test(line);
const linesOf = (text: string | undefined) => (text ? text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n") : []);

/** One side of a terminal: its lines, the command one flagged. */
export function terminalLines(text: string | undefined): TerminalLine[] {
  return linesOf(text).map((l) => ({ text: l, command: isCommand(l), mark: "none" }));
}

/** The unified terminal: both sides' lines by the longest common subsequence, lines that entered or left marked. */
export function terminalUnified(before: string | undefined, after: string | undefined): TerminalLine[] {
  const a = linesOf(before);
  const b = linesOf(after);
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: TerminalLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ text: a[i]!, command: isCommand(a[i]!), mark: "none" });
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || L[i + 1]![j]! >= L[i]![j + 1]!)) {
      out.push({ text: a[i]!, command: isCommand(a[i]!), mark: "removed" });
      i++;
    } else {
      out.push({ text: b[j]!, command: isCommand(b[j]!), mark: "added" });
      j++;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Examples

export interface ExampleRow {
  input: string;
  before: string;
  after: string;
  changed: boolean;
}

/** The rows a view shows: "rows" only the changed ones (and, with edges, their neighbors); "all" every row, changed ones marked. */
export function exampleRows(rows: ExampleRow[], view: "rows" | "all", edges = false): (ExampleRow & { marked: boolean })[] {
  return rows
    .filter((r, n) => view === "all" || r.changed || (edges && (rows[n - 1]?.changed || rows[n + 1]?.changed)))
    .map((r) => ({ ...r, marked: r.changed }));
}

// ---------------------------------------------------------------------------------------------------------------
// The feature's sentence in the intent card

export type SentenceMode = "diff" | "before" | "after";

/** The switch of the feature's sentence, its first position the default: Differences, then Before and After. */
export const SENTENCE_MODES: SentenceMode[] = ["diff", "before", "after"];

/** Which sides of the sentence a position shows, for a modified, added or removed feature. */
export function sentenceShows(mode: SentenceMode, change: "modify" | "add" | "remove"): { before: boolean; after: boolean } {
  const hasBefore = change !== "add";
  const hasAfter = change !== "remove";
  if (mode === "before") return { before: hasBefore, after: false };
  if (mode === "after") return { before: false, after: hasAfter };
  return { before: hasBefore, after: hasAfter };
}
