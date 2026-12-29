// Slugs and ids in the review app: what an address opens, the order of the two lists and what their search finds, run
// on the real src/lib/names.ts and src/lib/find.ts. What only a browser shows is evidenced by the Playwright tests of
// e2e/identifiers.spec.ts, which `uiTests` checks for.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// names.ts imports the SDK as "@lastro/sdk", the alias Vite and tsc resolve: Node resolves it to the built SDK.
const SDK = new URL("../../../sdks/typescript/dist/src/index.js", import.meta.url).href;
registerHooks({ resolve: (spec, ctx, next) => (spec === "@lastro/sdk" ? { url: SDK, shortCircuit: true } : next(spec, ctx)) });
const { opened } = await import("../src/lib/names.ts");
const { COLUMNS, FEATURE_FILTERS, PROPOSAL_FILTERS, chooseColumn, listed, readFind, writeFind } = await import("../src/lib/find.ts");

const SPEC = fileURLToPath(new URL("../e2e/identifiers.spec.ts", import.meta.url));

const proof = (id, slug) => ({ id, slug, name: slug, status: "passed", intent: "fee-rules.I1" });
const proposal = (n, slug, name) => ({
  id: `P${n}`, slug, name, description: "", prose: "", submittedBy: "ana", status: "open", decisions: [],
  intents: [{ id: `${slug}.I1`, name: "", description: "", status: "proposed", approvals: [] }, { id: `${slug}.I2`, name: "", description: "", status: "proposed", approvals: [] }],
  features: [{ feature: "shipping", intents: [`${slug}.I1`] }],
  proofs: [proof("PRF7", "free-over-100"), proof("PRF8", "flat-fee")],
});
const feature = (n, slug, name) => ({ id: `F${n}`, slug, name, description: "", history: [], proofs: [] });

const PROPOSALS = [proposal(11, "other", "Other"), proposal(12, "fee-rules", "Fee rules")];
const FEATURES = [feature(8, "checkout", "Checkout"), feature(81, "shipping", "Shipping")];

const PATHS = {
  proposal: { id: "proposals/P12", slug: "proposals/fee-rules", "old-prefixed": "proposals/P-fee-rules" },
  feature: { id: "features/F81", slug: "features/shipping", "old-prefixed": "features/F-shipping" },
  intent: { id: "proposals/P12/features/F81/I2", slug: "proposals/fee-rules/features/shipping/I2", "old-prefixed": "proposals/P-fee-rules/features/F-shipping/I-02" },
  proof: { id: "proposals/P12/proofs/I1/PRF8", slug: "proposals/fee-rules/proofs/I1/flat-fee", "old-prefixed": "proposals/P-fee-rules/proofs/I-01/P-flat-fee.F-shipping" },
};

/** The link the app writes for what is open, read from its own sources: `proposals/${p.slug}/features/…`. */
const sources = ["ChangesTab", "ProofsTab"].map((f) => readFileSync(new URL(`../src/components/${f}.tsx`, import.meta.url), "utf8")).concat(["Proposals", "Features"].map((f) => readFileSync(new URL(`../src/pages/${f}.tsx`, import.meta.url), "utf8")));
const LINKS = { proposal: "`proposals/${p.slug}`", feature: "`features/${u.slug}`", intent: "`proposals/${p.slug}/features", proof: "`proposals/${p.slug}/proofs" };

export function address({ page, form }) {
  const at = opened(PATHS[page][form].split("/"), new URLSearchParams(), PROPOSALS, FEATURES);
  const same = {
    proposal: () => at.proposal === PROPOSALS[1],
    feature: () => at.feature === FEATURES[1],
    intent: () => at.proposal === PROPOSALS[1] && at.change === "shipping" && at.intent === PROPOSALS[1].intents[1],
    proof: () => at.proposal === PROPOSALS[1] && at.intent === PROPOSALS[1].intents[0] && at.proof === PROPOSALS[1].proofs[1],
  };
  const byId = /`(?:proposals|features)\/\$\{\w+\.id\b/;
  return { samePage: same[page](), linkUsesSlug: sources.some((s) => s.includes(LINKS[page])) && !sources.some((s) => byId.test(s)) };
}

const item = (n, slug, over = {}) => ({ id: `P${n}`, slug, name: slug, text: `p${n}\n${slug}`, status: "open", stage: "proposed", proofs: "none", ...over });
const show = (items, state, list = "proposals") => listed(items, [], { q: "", filters: {}, ...state }, list);

export function sortById({ a, b, dir }) {
  const [x, y] = [item(a, "a"), item(b, "b")];
  return { aFirst: show([y, x], { sort: { column: "id", dir } })[0] === x };
}

const SPECS = { proposals: PROPOSAL_FILTERS, features: FEATURE_FILTERS };

export function columns({ list, column }) {
  const sort = { column, dir: "desc" };
  const back = readFind(new URLSearchParams(writeFind({ q: "", filters: {}, sort }, SPECS[list])), SPECS[list], list);
  return { offered: COLUMNS[list].includes(column), keptInAddress: back.sort?.column === column && back.sort.dir === "desc" };
}

/** Found by looking at the list itself: the column and direction whose order it shows when nobody chose one. */
export function defaultOrder({ list }) {
  // Every column orders these four differently, both ways.
  const items = [
    item(9, "b", { name: "c", status: "open", stage: "proposed", proofs: "failing" }),
    item(12, "a", { name: "b", status: "applied", stage: "done", proofs: "proved" }),
    item(3, "c", { name: "a", status: "draft", stage: "in-review", proofs: "none" }),
    item(10, "d", { name: "d", status: "closed", stage: "draft", proofs: "pending" }),
  ];
  const order = (sort) => show(items, sort ? { sort } : {}, list).map((i) => i.slug).join();
  const all = COLUMNS[list].flatMap((column) => ["asc", "desc"].map((dir) => ({ column, dir })));
  const same = all.filter((s) => order(s) === order());
  // Choosing the column in use inverts it.
  const inverted = order(chooseColumn(same[0], same[0].column)) === order().split(",").reverse().join();
  return same.length === 1 && inverted ? same[0] : { column: "ambiguous", dir: "asc" };
}

export async function search({ list, query }) {
  const { proposalItem, featureItem } = await import("../src/lib/find.ts");
  // P1 and F1 are also the start of other ids, and those come first in either order.
  const slugs = ["a-first", "fee-rules", "z-last"];
  const numbers = [10, 1, 12];
  const items = list === "proposals" ? slugs.map((s, k) => proposalItem(proposal(numbers[k], s, "X"), false)) : slugs.map((s, k) => featureItem(feature(numbers[k], s, "X"), []));
  const id = list === "proposals" ? "P1" : "F1";
  const q = { "full-id": id, "full-id-lower": id.toLowerCase(), slug: "fee-rules", "part-of-slug": "rules" }[query];
  const found = listed(items, SPECS[list], { q, filters: {} }, list).map((i) => i.slug);
  return { found: found.includes("fee-rules"), first: found[0] === "fee-rules" };
}

const TESTS = {
  "slug-on-page-top": "the top of a proposal's, a feature's and a proof's page shows the slug and the id",
  "slug-in-palette": "the command palette shows and finds slugs",
  "slug-copy": "the slug's button copies it",
  "id-pill": "the id is a discreet pill, and what has no id yet is marked new",
  "names-in-sentences": "sentences use the name, never the slug or the id",
  "slug-on-proposal-rows": "every proposal's row shows its slug",
  "slug-on-feature-rows": "every feature's row shows its slug",
  "no-prefix-in-lists": "no list shows an old prefix",
  "sort-and-address": "choosing a column sorts, choosing it again inverts, and the address keeps the order",
};

export function uiTests({ test }) {
  return { present: readFileSync(SPEC, "utf8").includes(`test("${TESTS[test]}"`) };
}
