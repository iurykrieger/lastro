// P-compose-demonstrations-by-kind as subjects Lastro can prove: the kit's compositions (packages/ui/src/lib/compose.ts,
// run as written by Node's type stripping), the facts of the kit, the review app and the docs read from their files,
// and the Playwright tests that keep the compositions and the intent card true. The models are in docs/models/.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  VIEWS,
  diagramMarks as marksOf,
  unifiedSource,
  diagramElements,
  diagramPane,
  jsonDiff as diffJson,
  struck,
  csvDiff as diffCsv,
  apiDiff,
  terminalUnified,
  exampleRows,
  SENTENCE_MODES,
  sentenceShows,
} from "../../../packages/ui/src/lib/compose.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};
const filesUnder = (...p) => {
  const dir = join(REPO, ...p);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true }).filter((f) => /\.(tsx?|mjs|js)$/.test(f)).map((f) => read(...p, f));
};

// I-01: the views each kind offers, and the one it opens on.
export function views({ kind, view }) {
  const offered = VIEWS[kind] ?? [];
  return { offered: offered.includes(view), first: offered[0] === view };
}

// I-03: a node or edge in the before, the after or both, marked in the unified drawing.
export function diagramMarks({ element, inBefore, inAfter }) {
  const file = (has) => `flowchart LR\n  a[Start] --> b[End]\n${has ? (element === "node" ? "  x[Extra]\n" : "  a --> c[Other]\n") : "  c[Other]\n"}`;
  const before = file(inBefore);
  const after = file(inAfter);
  const name = element === "node" ? "x" : "a->c";
  const m = marksOf(before, after).find((x) => x.element === element && x.name === name);
  const drawn = diagramElements(unifiedSource(before, after))[element === "node" ? "nodes" : "edges"].includes(name);
  return { drawn, mark: m ? m.mark : "none" };
}

// I-04: what each side of a diagram shows when it is missing, valid or a file Mermaid cannot draw.
export function diagramPanes({ before, after }) {
  const side = (s) => (s === "none" ? {} : s === "valid" ? { text: "flowchart LR\n  a --> b\n" } : { text: "flowchart LR\n  a[x --> {{\n", error: "Parse error" });
  const beforeShows = diagramPane(side(before));
  const afterShows = diagramPane(side(after));
  // Blank would be a pane that shows nothing; every side shows its drawing, its error or the note that it does not exist.
  return { blank: !beforeShows || !afterShows, beforeShows, afterShows };
}

// I-05: a field compared by its path, with `unchanged` siblings that stay the same folded.
export function jsonDiff({ before, after, unchanged }) {
  const value = { absent: undefined, one: 1, two: 2 };
  const side = (v) => {
    const o = {};
    for (let i = 0; i < unchanged; i++) o[`same${i}`] = i;
    if (value[v] !== undefined) o.field = value[v];
    return o;
  };
  const tree = diffJson(side(before), side(after));
  const field = tree.children.find((c) => c.key === "field");
  return { mark: field ? field.mark : "same", struck: field ? struck(field) : false, hidden: tree.unchanged };
}

// I-06: a CSV row that stays, has a cell changed, enters or leaves.
export function csvDiff({ row }) {
  const head = "id,name,qty\na,Apple,1\n";
  const before = head + (row === "added" ? "" : "b,Bread,2\n");
  const after = head + (row === "removed" ? "" : row === "cell-changed" ? "b,Bread,3\n" : "b,Bread,2\n");
  const r = diffCsv(before, after).rows.find((x) => x.cells[0] === "b");
  return { rowMarked: r.mark !== "same", cellMarked: r.changedCells.length > 0 };
}

// I-07: the parts of an API contract's header and its body, each marked when it changed.
export function apiHeader({ method, path, status, body }) {
  const before = `GET /orders\n200 application/json\n{"id":1}`;
  const after = `${method ? "POST" : "GET"} ${path ? "/orders/1" : "/orders"}\n${status ? "201" : "200"} application/json\n${body === "changed" ? '{"id":2}' : '{"id":1}'}`;
  const d = apiDiff(before, after);
  return { methodMarked: d.method, pathMarked: d.path, statusMarked: d.status, bodyMark: d.body };
}

// I-08: a line of a terminal: the command line, one kept, one that entered or one that left.
export function terminal({ line }) {
  const before = "$ lastro apply P-001\nkept line\n" + (line === "removed" ? "gone line\n" : "");
  const after = "$ lastro apply P-001\nkept line\n" + (line === "added" ? "new line\n" : "");
  const text = { command: "$ lastro apply P-001", kept: "kept line", added: "new line", removed: "gone line" }[line];
  const l = terminalUnified(before, after).find((x) => x.text === text);
  return { command: l.command, mark: l.mark };
}

// I-09: a row of an examples table in the Changed rows or All rows view.
export function examples({ view, row }) {
  const rows = [
    { input: "far", before: "1", after: "1", changed: false },
    { input: "x", before: "1", after: row === "changed" ? "2" : "1", changed: row === "changed" },
    { input: "near", before: "1", after: "1", changed: false },
    { input: "farther", before: "1", after: "1", changed: false },
  ];
  const r = exampleRows(rows, view).find((x) => x.input === "x");
  return { shown: !!r, marked: !!r?.marked };
}

// I-14: the switch of the feature's sentence.
export function sentence({ mode, change }) {
  return { ...sentenceShows(mode, change), isDefault: SENTENCE_MODES[0] === mode };
}

// I-02, I-10, I-11, I-13, I-15, I-16: facts of the kit, the review app and the docs, read from their files.
const UI = ["packages", "ui"];
const DEMO = [...UI, "src", "components", "demo"];
const diagram = () => read(...DEMO, "diagram.tsx");
const card = () => read("apps", "review", "src", "components", "IntentCard.tsx");
const changes = () => read("apps", "review", "src", "components", "ChangesTab.tsx");
const intentView = () => {
  const s = changes();
  const at = s.search(/function IntentView\(/);
  if (at < 0) return "";
  const end = s.slice(at + 1).search(/\n(export )?function /);
  return end < 0 ? s.slice(at) : s.slice(at, at + 1 + end);
};
const section = (s, testid) => {
  const at = s.indexOf(`data-testid="${testid}"`);
  return at < 0 ? "" : s.slice(at);
};
const FACTS = {
  "mermaid-in-kit": () =>
    !!JSON.parse(read(...UI, "package.json") || "{}").dependencies?.mermaid &&
    /DIAGRAM_KINDS/.test(read("apps", "review", "src", "components", "Demonstrations.tsx")) &&
    /"flowchart", "sequence", "statechart"/.test(read(...UI, "src", "lib", "compose.ts")) &&
    /DiagramCompare/.test(diagram()),
  "mermaid-lazy": () =>
    /import\("mermaid"\)/.test(diagram()) &&
    [...filesUnder(...UI, "src"), ...filesUnder("apps", "review", "src")].every((s) => !/from ["']mermaid["']|require\(["']mermaid["']\)/.test(s)),
  "mermaid-offline": () => !!diagram() && !/https?:\/\/|cdn|fonts\.googleapis|@import url/i.test(diagram()),
  "mermaid-theme": () => /theme: isDark\(\) \? "dark" : "default"/.test(diagram()),
  "kit-compositions": () =>
    ["compare", "diagram", "json-diff", "csv-table", "api-contract", "terminal", "examples-table"].every((f) => existsSync(join(REPO, ...DEMO, `${f}.tsx`))),
  "review-picks-by-kind": () => {
    const s = read("apps", "review", "src", "components", "Demonstrations.tsx");
    return (
      ["DiagramCompare", "DataCompare", "ApiCompare", "TerminalCompare", "ExamplesTable"].every((c) => new RegExp(`\\b${c}\\b[^;]*from "@lastro/ui/components/demo/`).test(s) || new RegExp(`import \\{[^}]*\\b${c}\\b[^}]*\\} from "@lastro/ui`).test(s)) &&
      !/mermaid|<svg|<table/.test(s)
    );
  },
  "data-guide-path": () => {
    const s = read("docs", "demonstrations", "D-data.md");
    return /path of each value/.test(s.replace(/\s+/g, " ")) && !/line by line/.test(s.replace(/\s+/g, " "));
  },
  "docs-views": () => {
    const s = filesUnder("apps", "docs", "src", "pages").join("\n").replace(/\s+/g, " ");
    return [/A screenshot: side by side, a slider/, /onion skin and after only/, /a recording: side by side and after only/, /drawn by Mermaid/, /unified \(one drawing/, /after only and code/, /Data and an API contract: differences/, /side by side and text/, /A terminal looks like one/, /side by side and unified/, /the changed rows/, /and all rows/].every((r) => r.test(s));
  },
  "one-card": () => {
    const s = card();
    return (
      (s.match(/<article\b/g) ?? []).length === 1 &&
      /data-testid="intent-view"/.test(s) &&
      /<h2\b[^>]*id="intent-name"/.test(s) &&
      /<KindChips\b/.test(s) &&
      /<IdPill\b/.test(s) &&
      /data-testid="sentence-switch"/.test(s) &&
      /testId="demonstrations"/.test(s)
    );
  },
  "nothing-below": () => {
    const v = intentView();
    const c = card();
    return (
      !!v &&
      /return \(?\s*<IntentCard\b/.test(v) &&
      !/BehaviorPanel|from-prose|intent-text|feature-text|<Quote\b/.test(v) &&
      // The description is only edited (Amend) or compared after a rewrite, never drawn as the card's text.
      !/BehaviorPanel|from-prose|intent-text|source\.quote|<Quote\b|>\s*\{it\.description\}/.test(c) &&
      /<\/article>\s*\);\s*\}/.test(c)
    );
  },
  "card-dividers": () => {
    const s = card();
    return /<article\b[^>]*\bdivide-y\b/.test(s) && /px-5 py-4/.test(s) && /type-label/.test(s) && !/<(section|footer|header)\b[^>]*className="(?![^"]*px-5 py-4)[^"]*"[^>]*data-card-section/.test(s);
  },
  "card-footer-actions": () => {
    const f = section(card(), "intent-footer");
    return ["approvals", "intent-actions", "next-intent"].every((t) => f.includes(`"${t}"`)) && /<Threads\b/.test(f) && ["Amend", "Request changes", "Approve", "Reject", "Next intent"].every((w) => f.includes(w));
  },
  "quote-kept": () => /quote: string/.test(read("sdks", "typescript", "src", "types.ts")) && /it\.description/.test(card()),
};
export function facts({ fact }) {
  return { holds: !!FACTS[fact]?.() };
}

// I-12, I-17: the Playwright tests that keep the compositions and the card true exist, and none writes a screenshot.
const SPEC = ["apps", "review", "e2e", "compose.spec.ts"];
const TESTS = {
  "diagram-nodes": ["a flowchart, a sequence and a state machine are drawn with their nodes", [/Flowchart/, /Sequence/, /State machine/, /diagram/]],
  "diagram-unified": ["the unified diagram marks the node that entered and the one that left", [/diagram-unified/, /added/, /removed/]],
  "mermaid-invalid": ["a Mermaid file that cannot be drawn shows its error and its text", [/diagram-error/]],
  "data-diff": ["Data in JSON marks a field that entered, one that left and one that changed, folding the rest", [/added/, /removed/, /changed/, /json-fold/, /json-old/]],
  "csv-table": ["a CSV data file is a table with its changed rows and cells marked", [/csv-table/, /data-changed/]],
  "api-header": ["an API contract shows its method, path and status, marking what changed", [/api-header/, /method/, /path/, /status/]],
  terminal: ["a terminal sets the command line apart and marks the lines that changed", [/data-command/, /added/, /removed/]],
  "examples-all": ["examples open on the table, and All rows shows the whole table with the changes marked", [/All rows/, /data-marked/]],
  "one-card": ["the selected intent is one card with its name, kinds, id, sentence, demonstrations and review actions, and nothing below it", [/card\(page\)/, /id-pill/, /intent-sentence/, /demonstrations/]],
  "sentence-switch": ["the sentence switch opens on Differences and shows the sentence before or after", [/Differences/, /Before/, /After/]],
  "no-repeated-text": ["the card shows no prose quote, intent description or behavior panel", [/toHaveCount\(0\)/]],
  "card-footer": ["the selected intent is one card with its name, kinds, id, sentence, demonstrations and review actions, and nothing below it", [/intent-footer/, /Approve/, /Reject/, /Amend/, /Request changes/, /next-intent/]],
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function uiTests({ test }) {
  if (test === "no-screenshots") {
    const dir = join(REPO, "apps", "review", "e2e");
    // .work is the fixture workspace the tests build (git-ignored); its pictures are demonstrations, not screenshots kept.
    const files = readdirSync(dir).filter((f) => f !== ".work");
    const kept = files.some((f) => /\.(png|jpe?g|webp)$/i.test(f) || /-snapshots$/.test(f));
    return { present: !kept && files.filter((f) => f.endsWith(".ts")).every((f) => !/\.screenshot\(|toHaveScreenshot|toMatchSnapshot/.test(read("apps", "review", "e2e", f))) };
  }
  const [title, fragments] = TESTS[test];
  const text = read(...SPEC);
  const at = text.search(new RegExp(`test\\("${escape(title)}"`));
  if (at < 0) return { present: false };
  const next = text.slice(at + 6).search(/\ntest(\.describe)?\(|\n {2}test\(/);
  const body = next < 0 ? text.slice(at) : text.slice(at, at + 6 + next);
  return { present: fragments.every((f) => f.test(body)) };
}
