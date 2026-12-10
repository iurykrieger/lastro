// P-015 as subjects Lastro can prove: the kit's layout rules (packages/ui/src/lib/layout.ts, run as written by Node's
// type stripping), the review app's Playwright tests that keep the layout and the typography true, and the kit's
// bundled fonts and type scale. The models are in .lastro/models/.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { columnsFor, resizeBorder } from "../../../packages/ui/src/lib/layout.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

// I-02: how many columns the proposal page shows for a window width.
export function proposalColumns({ width }) {
  return { columns: columnsFor(width) };
}

// I-05: dragging the border between two columns (shares in percent of the row, moved by `delta` percent).
export function columnResize({ left, right, delta }) {
  const [l, r] = resizeBorder([left / 100, right / 100], 0, delta / 100);
  return { left: Math.round(l * 100), right: Math.round(r * 100) };
}

// I-01..I-09: the Playwright tests that keep the layout and the typography true exist, and none writes a screenshot.
const LAYOUT = ["apps", "review", "e2e", "layout.spec.ts"];
const TESTS = {
  "columns-by-width": [LAYOUT, /test\("the proposal page shows one column at 390 px, two at 1280 px and three at 1920 px, and never scrolls sideways"/],
  "full-width": [LAYOUT, /test\("pages fill the window's width beside a sidebar on the left, instead of a centered column"/],
  // P-024 renamed it: the intent opens beside the side menu that lists it.
  "intent-beside-list": [LAYOUT, /test\("(a selected intent opens in the column beside the list, and review works from there"|an intent selected in the side menu opens beside it, review works from there)/],
  "list-columns": [LAYOUT, /test\("the proposals and (use cases|features) lists show their facts as columns of each row"/],
  "prose-measure": [LAYOUT, /test\("prose keeps a line length of about 75 characters, whatever the column's width"/],
  "resize-every-border": [LAYOUT, /test\("every border between rendered columns can be dragged, and the widths survive a reload"/],
  "bundled-fonts": [LAYOUT, /test\("text is set in the bundled Inter, ids in the bundled JetBrains Mono, and counts in tabular figures, with no font from the network"/],
  "type-scale": [LAYOUT, /test\("each role of the type scale has one size and weight"/],
  contrast: [LAYOUT, /for \(const scheme of \["light", "dark"\] as const\)[\s\S]*text keeps a contrast of at least 4\.5:1/],
};
export function layoutTests({ test }) {
  if (test === "no-screenshots") {
    const dir = join(REPO, "apps", "review", "e2e");
    const specs = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    return { present: specs.every((f) => !/\.screenshot\(|toHaveScreenshot|toMatchSnapshot/.test(read("apps", "review", "e2e", f))) };
  }
  const [file, pattern] = TESTS[test];
  return { present: pattern.test(read(...file)) };
}

// I-06..I-08: the kit bundles the fonts and holds the type scale, and the three apps take both from it.
const pkg = () => JSON.parse(read("packages", "ui", "package.json") || "{}");
const preset = () => read("packages", "ui", "tailwind-preset.js");
const tokens = () => read("packages", "ui", "src", "tokens.css");
const FACTS = {
  "inter-bundled": () => !!pkg().dependencies?.["@fontsource-variable/inter"] && /@import "@fontsource-variable\/inter\/[\w-]+\.css";/.test(tokens()),
  "mono-bundled": () => !!pkg().dependencies?.["@fontsource-variable/jetbrains-mono"] && /@import "@fontsource-variable\/jetbrains-mono\/[\w-]+\.css";/.test(tokens()),
  "text-in-inter": () => /sans: \["Inter Variable"/.test(preset()),
  "ids-in-mono": () => /mono: \["JetBrains Mono Variable"/.test(preset()) && /"\.type-id": \{\s*"font-family": '"JetBrains Mono Variable"/.test(preset()),
  "one-type-scale": () => ["title", "heading", "name", "body", "meta", "label", "id"].every((r) => new RegExp(`"\\.type-${r}": \\{`).test(preset())),
  "tabular-counts": () => /font-variant-numeric: tabular-nums/.test(tokens()),
  "apps-share-the-kit": () =>
    ["review", "sandbox", "docs"].every(
      (a) => /from "@lastro\/ui\/tailwind-preset"/.test(read("apps", a, "tailwind.config.js")) && /@import "@lastro\/ui\/tokens\.css"/.test(read("apps", a, "src", "index.css")),
    ),
};
export function kitTypography({ fact }) {
  return { holds: FACTS[fact]() };
}
