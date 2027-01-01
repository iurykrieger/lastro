// Every proposal of the repository in one list (P62) as subjects Lastro can prove: the real src/lib/all.ts the pages of
// the persistent server run in the browser. What only a browser shows is in the Playwright tests opUiTests checks for.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { featureGroups, found } from "../src/lib/all.ts";

const item = (slug, waits, day, over = {}) => ({ waits, row: { slug, name: slug, state: "open", changedAt: `2027-01-0${day}T00:00:00Z`, worktrees: [], features: [], intents: [], ...over } });
const OPEN = { q: "", state: "open", mine: false };

// I6: what waits for the reviewer first, then what changed last.
export function opOrder({ aWaits, bWaits, aNewer }) {
  const items = [item("b", bWaits ? 1 : 0, aNewer ? 1 : 2), item("a", aWaits ? 2 : 0, aNewer ? 2 : 1)];
  return { aFirst: found(items, OPEN)[0].row.slug === "a" };
}

// I6: the search reads the name, the number and the worktrees the row shows; a proposal on main shows none.
export function opFind({ field, mine, waits }) {
  const over = { name: "Target", number: "P77", "worktree-shown": "wt-zebra", "worktree-hidden": "wt-zebra" };
  const row = { id: "P77", name: "Target", worktrees: field === "worktree-hidden" ? [] : [{ name: "wt-zebra", at: "w/wt-zebra/", changedAt: "" }], at: "w/wt-zebra/" };
  return { found: found([item("x", waits ? 1 : 0, 1, row), item("other", 1, 2)], { ...OPEN, q: over[field].toUpperCase(), mine }).some((i) => i.row.slug === "x") };
}

// I7: a feature is in the group of how many open proposals change it, and the groups come in that order.
export function opFeatures({ a, b }) {
  const changes = (feature, n) => Array.from({ length: n }, (_, i) => ({ slug: `${feature}-${i}`, state: "open", features: [{ feature, name: feature, change: "modify", intents: ["I1"] }] }));
  // Done and closed proposals change nothing any more.
  const over = ["done", "closed"].map((state) => ({ ...changes("a", 1)[0], slug: state, state }));
  const groups = Object.entries(featureGroups([{ slug: "a", name: "a" }, { slug: "b", name: "b" }], [...changes("a", a), ...changes("b", b), ...over]));
  const order = groups.flatMap(([, fs]) => fs.map((f) => f.slug));
  const [group, rows] = groups.find(([, fs]) => fs.some((f) => f.slug === "a"));
  return { aGroup: group, aFirst: order.indexOf("a") < order.indexOf("b"), proposals: rows.find((f) => f.slug === "a").changes.length };
}

const SPEC = fileURLToPath(new URL("../e2e/hub.spec.ts", import.meta.url));
const TESTS = {
  "list-rows": ["the persistent server's home is the app, with the open proposals of every worktree", [/"\[data-worktree\]"\)\)\.toHaveCount\(0\)/, /id-pill/, /worktree-pill/, /intents settled/, /Changed on/, /waiting for you/, /proposal-status/]],
  "state-filter": ["the list opens on what is in progress, and the filter shows the done ones and all", [/"free-shipping"\)\)\.toHaveCount\(0\)/, /"done"\)\.click/, /"Done"/, /"all"\)\.click/, /"Closed"/]],
  "worktree-menu": ["the worktree pill opens a menu with every worktree, the newest first, and choosing one opens the proposal there", [/\+2/, /"newest"/, /"Nov 11"/, /toHaveURL/]],
  "page-pill": ["a proposal's page shows its worktree beside the name, only while it is not on main", [/proposal-heading/, /worktree-pill/, /toHaveCount\(0\)/]],
  "search-and-waiting": ["the search finds a proposal by name, number or shown worktree, and a filter leaves what waits for the reviewer", [/"p90"/, /LOOSE/, /mine-filter/]],
  "features-groups": ["Features groups what the open proposals change: more than one, one, and the rest", [/"several"/, /"none"/, /toContainText/]],
  "live-update": ["the list follows a proposal that changes in a worktree, without reloading", [/writeFileSync/, /\.same/]],
  "broken-worktree": ["a worktree that cannot be read shows its error, and the other proposals stay", [/worktree-error/, /toBeVisible/]],
  "main-document": ["a done proposal that no worktree keeps opens its document on main", [/main-document/, /"Done"/]],
  "old-addresses": ["a worktree's address opens its proposal, and the navigation leads back to every worktree's list", [/w\/\$\{LOOSE\}/, /toHaveURL/]],
};
export function opUiTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8").replace(/\r\n/g, "\n") : "";
  const [title, fragments] = TESTS[test];
  const at = text.indexOf(`test("${title}"`);
  const next = text.indexOf("\ntest(", at + 1);
  const body = at < 0 ? "" : text.slice(at, next < 0 ? undefined : next);
  return { present: at >= 0 && fragments.every((f) => f.test(body)) };
}
