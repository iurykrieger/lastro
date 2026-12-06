// The review app's search and filters (P-016, UC-083) as subjects Lastro can prove: the real src/lib/find.ts that the
// proposals and use cases pages run in the browser, loaded by Node as it is (type-only imports). The models are in
// .lastro/models/find_*.json. The parts that only a browser shows (address, back button, / key) are evidenced by the
// Playwright tests that find_ui_tests checks for.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FEATURE_FILTERS,
  PROPOSAL_FILTERS,
  applyFind,
  choiceCounts,
  describeFind,
  featureItem,
  isEmptyFind,
  proposalItem,
  proposalStage,
  readFind,
  writeFind,
} from "../src/lib/find.ts";

const FIND_TS = fileURLToPath(new URL("../src/lib/find.ts", import.meta.url));
const SPEC = fileURLToPath(new URL("../e2e/review.spec.ts", import.meta.url));

const WORD = "Zanzibar";

function proposal(id, over = {}) {
  return {
    id,
    name: "Shipping",
    description: "Free shipping rules.",
    prose: "Orders ship for free.",
    submittedBy: "ana",
    status: "open",
    intents: [{ id: `${id}.I-01`, name: "Free over 100", description: "Orders over 100 ship free.", status: "proposed", approvals: [] }],
    decisions: [],
    useCases: [{ useCase: "UC-001", intents: [`${id}.I-01`] }],
    proofs: [],
    ...over,
  };
}

const ids = (xs) => xs.map((x) => x.id);

// I-01: the search finds a word in any of the proposal's texts, whatever its case, and hides proposals without it.
export function findProposalSearch({ field, upper }) {
  const w = upper ? WORD.toUpperCase() : WORD;
  const target = proposal("P-001");
  if (field === "id") target.id = `P-${w}`;
  else if (field === "intentName") target.intents[0].name = `About ${w}`;
  else if (field === "intentDescription") target.intents[0].description = `About ${w}.`;
  else target[field] = `About ${w}.`;
  const items = [proposalItem(target, false), proposalItem(proposal("P-002"), false)];
  const shown = ids(applyFind(items, PROPOSAL_FILTERS, { q: WORD.toLowerCase(), filters: {} }));
  return { matched: shown.includes(target.id), othersHidden: !shown.includes("P-002") };
}

// I-02: a proposal's stage, by P-017's rule, from its status, its review and its last proof run.
export function proposalStageOf({ status, reviewed, ran, passed }) {
  const p = proposal("P-001", {
    status,
    intents: [{ id: "P-001.I-01", name: "", description: "", status: reviewed ? "approved" : "proposed", approvals: reviewed ? ["ana"] : [] }],
    proofs: [{ id: "P-001.PF-01", status: passed ? "passed" : "failed" }],
    ...(ran ? { lastRun: { ok: passed } } : {}),
  });
  return { stage: proposalStage(p) };
}

// I-02: the proposal filters, alone and combined: AND across filters, OR inside one.
export function findProposalFilters({ stage, waiting, submitter, touches, stageFilter, mine, by, feature }) {
  const item = { id: "P-001", text: "", stage, waiting, submitter, features: touches ? ["UC-001"] : ["UC-002"] };
  const filters = {};
  if (stageFilter !== "any") filters.stage = [stageFilter];
  if (mine) filters.mine = ["on"];
  if (by === "both") filters.by = ["ana", "bruno"];
  else if (by !== "any") filters.by = [by];
  if (feature !== "any") filters.feature = [feature];
  return { shown: applyFind([item], PROPOSAL_FILTERS, { q: "", filters }).length === 1 };
}

// I-03: the use cases search also finds a word in a proof's name.
export function findFeatureSearch({ field, upper }) {
  const w = upper ? WORD.toUpperCase() : WORD;
  const u = { id: "UC-001", slug: "free-shipping", name: "Free shipping", description: "Orders over 100 ship free.", proofs: [{ id: "P-001.PF-01", name: "Free over 100", status: "passed" }] };
  if (field === "id") u.id = `UC-${w}`;
  else if (field === "slug") u.slug = `about-${w}`;
  else if (field === "proofName") u.proofs[0].name = `About ${w}`;
  else u[field] = `About ${w}.`;
  const other = { id: "UC-002", slug: "checkout", name: "Checkout", description: "The total.", proofs: [] };
  const shown = ids(applyFind([featureItem(u, []), featureItem(other, [])], FEATURE_FILTERS, { q: WORD.toLowerCase(), filters: {} }));
  return { matched: shown.includes(u.id), othersHidden: !shown.includes("UC-002") };
}

const PROOF_STATUS = { proved: ["passed"], none: [], failing: ["passed", "failed"], pending: ["passed", "pending"] };

// I-04: the use case filters: proofs, changing (an open proposal touches it) and proposal.
export function findFeatureFilters({ proofs, touchedBy, proofsFilter, changing, proposalFilter }) {
  const u = { id: "UC-001", slug: "u", name: "U", description: "", proofs: PROOF_STATUS[proofs].map((status, i) => ({ id: `PF-${i}`, name: "", status })) };
  const props = [{ id: "P-002", status: "open", useCases: [] }];
  if (touchedBy !== "none") props.push({ id: "P-001", status: touchedBy, useCases: [{ useCase: "UC-001", intents: ["P-001.I-01"] }] });
  const filters = {};
  if (proofsFilter !== "any") filters.proofs = [proofsFilter];
  if (changing) filters.changing = ["on"];
  if (proposalFilter === "touching") filters.proposal = ["P-001"];
  else if (proposalFilter === "other") filters.proposal = ["P-002"];
  return { shown: applyFind([featureItem(u, props)], FEATURE_FILTERS, { q: "", filters }).length === 1 };
}

// I-05: each stage choice counts the items the other filters keep, whatever stage is chosen now.
export function findCounts({ a, b, c, stageFilter, byAna }) {
  const items = [
    { id: "P-001", text: "", stage: a, waiting: false, submitter: "ana", features: [] },
    { id: "P-002", text: "", stage: b, waiting: false, submitter: "bruno", features: [] },
    { id: "P-003", text: "", stage: c, waiting: false, submitter: "bruno", features: [] },
  ];
  const state = { q: "", filters: { ...(stageFilter !== "any" ? { stage: [stageFilter] } : {}), ...(byAna ? { by: ["ana"] } : {}) } };
  const n = choiceCounts(items, PROPOSAL_FILTERS, state, "stage", ["proposed", "testing", "done"]);
  return { proposed: n.proposed, testing: n.testing, done: n.done, shown: applyFind(items, PROPOSAL_FILTERS, state).length };
}

const QS = { none: "", word: "ship", symbols: "a&b=c %20 ?/#" };
const STAGE_SETS = { none: [], one: ["testing"], two: ["in-review", "done"] };

// I-06: the address keeps the search and the filters: reading back what was written gives the same list.
export function findAddress({ q, stages, mine, feature }) {
  const state = { q: QS[q], filters: { ...(STAGE_SETS[stages].length ? { stage: STAGE_SETS[stages] } : {}), ...(mine ? { mine: ["on"] } : {}), ...(feature ? { feature: ["UC-001"] } : {}) } };
  const back = readFind(new URLSearchParams(writeFind(state, PROPOSAL_FILTERS)), PROPOSAL_FILTERS);
  const norm = (s) => JSON.stringify({ q: s.q, filters: Object.fromEntries(Object.entries(s.filters).filter(([, v]) => v.length).sort()) });
  return { roundTrips: norm(back) === norm(state) };
}

// I-07: the empty message names the search and each filter that is set; clearing leaves nothing set.
export function findEmptyMessage({ q, stage, mine }) {
  const state = { q: q ? "zebra" : "", filters: { ...(stage !== "none" ? { stage: stage === "two" ? ["in-review", "done"] : ["done"] } : {}), ...(mine ? { mine: ["on"] } : {}) } };
  const msg = describeFind(state, PROPOSAL_FILTERS);
  const cleared = readFind(new URLSearchParams(writeFind({ q: "", filters: {} }, PROPOSAL_FILTERS)), PROPOSAL_FILTERS);
  return {
    namesSearch: msg.includes("“zebra”"),
    namesStage: msg.includes("Stage: ") && (stage !== "two" || msg.includes("in-review or done")),
    namesMine: msg.includes("Waiting for me"),
    clearedEmpty: isEmptyFind(cleared),
  };
}

// I-09: find.ts imports types only (no network, no files, no storage), and searching never changes what it reads.
export function findReadOnly({ page, op }) {
  const src = readFileSync(FIND_TS, "utf8");
  const imports = src.split("\n").filter((l) => /^import\b/.test(l));
  const typeOnly = imports.every((l) => /^import type\b/.test(l)) && !/\b(fetch|localStorage|sessionStorage|XMLHttpRequest|EventSource)\b/.test(src);
  const deepFreeze = (o) => (o && typeof o === "object" ? (Object.values(o).forEach(deepFreeze), Object.freeze(o)) : o);
  const props = [proposal("P-001"), proposal("P-002", { status: "applied", submittedBy: "bruno" })];
  const ucs = [{ id: "UC-001", slug: "u", name: "Free shipping", description: "", proofs: [{ id: "PF-1", name: "Free", status: "passed" }] }];
  const before = JSON.stringify({ props, ucs });
  deepFreeze(props);
  deepFreeze(ucs);
  const specs = page === "proposals" ? PROPOSAL_FILTERS : FEATURE_FILTERS;
  const items = page === "proposals" ? props.map((p) => proposalItem(p, false)) : ucs.map((u) => featureItem(u, props));
  const state = deepFreeze({ q: "free", filters: page === "proposals" ? { stage: ["proposed"] } : { proofs: ["proved"] } });
  try {
    if (op === "search") applyFind(items, specs, { q: "free", filters: {} });
    else if (op === "filter") applyFind(items, specs, state);
    else if (op === "count") choiceCounts(items, specs, state, specs[0].key, ["proposed", "proved"]);
    else if (op === "address") readFind(new URLSearchParams(writeFind(state, specs)), specs);
    else describeFind(state, specs);
  } catch {
    return { typeOnly, unchanged: false };
  }
  return { typeOnly, unchanged: JSON.stringify({ props, ucs }) === before };
}

const TESTS = {
  "search-filters-counts": /the proposals search matches text and intents, filters combine, and each choice shows its count/,
  "waiting-for-me": /waiting for me lists the proposals with an intent or a decision waiting for the current reviewer/,
  address: /search and filters live in the address: reload keeps them, back undoes a filter, a link shows the same list/,
  "empty-and-clear": /an empty result names the search and filters, and one button clears them/,
  "slash-focus": /pressing \/ focuses the search, and Ctrl\+K still opens the palette/,
  "feature-filters": /the use cases page filters by proofs, changing and proposal, and searches proof names/,
};

// I-05..I-08: the review app's Playwright tests that search and filter both pages in a browser.
export function findUiTests({ test }) {
  return { present: existsSync(SPEC) && TESTS[test].test(readFileSync(SPEC, "utf8")) };
}
