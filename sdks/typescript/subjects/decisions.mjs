// one-intent-per-decision as subjects Lastro can prove: an intent is one decision listing every feature it affects.
// Each subject runs the real SDK on a small application of three features. The models are in docs/models/M-od_*.json.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { affectsOf, approveProposal, carryProposalReview, demonstrateTargets, deriveProofsUserPrompt, forwardIntents, isProposalApproved, modernProposal, previousReviewedIntents, proofsFromDerivation, proposalFromExtraction, reviewProposal, supersedesOf } from "../dist/src/index.js";
import { asked, holdsText } from "./toolchain.mjs";
import { proposalMarkdown } from "../dist/src/proposal-doc.js";

const NAMES = ["cart", "checkout", "receipt"];
const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const SETUP = { models: { toy: MODEL }, subjects: ["toy"] };
const PROSE = "Prices show cents. Totals show the currency.";
const check = { kind: "clause", ensures: { op: "ge", args: [{ var: "out.y" }, { const: 0 }] }, assumptions: [] };
const FEATURES = [...NAMES, "search"].map((slug) => ({
  slug, name: slug, description: `The ${slug} shows prices. It has a title.`, history: [],
  proofs: [{ slug: `old-${slug}`, name: "old", description: "old", feature: `${slug}`, model: "toy", subject: "toy", check, status: "passed" }],
}));
const after = (slug) => `The ${slug} shows prices with cents. It has a title and a currency.`;
const affect = (slug, second = false) => ({
  change: "modify", feature: slug,
  sentenceBefore: second ? "It has a title." : `The ${slug} shows prices.`,
  sentenceAfter: second ? "It has a title and a currency." : `The ${slug} shows prices with cents.`,
  replaces: second ? [] : [{ proof: `old-${slug}`, reason: "prices change" }],
});
const intent = (affects, extra = {}) => ({ slug: "cents", name: "Cents", description: "Prices show cents.", provability: "formal", beyondProofReason: "none", quote: "Prices show cents.", kinds: ["logic"], views: [], affects, ...extra });
const answer = (intents) => ({
  name: "Cents", slug: "cents", description: "Prices show cents.", intents, decisions: [], notPromised: [],
  features: [...new Set(intents.flatMap((i) => (i.affects ?? [i]).map((a) => a.feature)))].map((slug) => ({ slug, change: "modify", name: slug, after: after(slug) })),
});
const extracted = (intents, more = {}) => proposalFromExtraction({ prose: PROSE, features: FEATURES, submittedBy: "ana", policy: { approvals: 1, submitterCanApprove: true }, ...more }, answer(intents));
const first = (n) => NAMES.slice(0, n).map((s) => affect(s));

/** I1: what an extraction's answer becomes, or that it is refused. */
export function extract({ features, repeatsFeature, second }) {
  const affects = [...first(features), ...(repeatsFeature ? [affect(NAMES[0], true)] : [])];
  const other = { "same-sentence": affect(NAMES[0]), "other-sentence": affect(NAMES[0], true), "other-feature": affect("search") }[second];
  try {
    const p = extracted([intent(affects), ...(other ? [intent([other], { slug: "second", name: "Second", description: "Totals show the currency.", quote: "Totals show the currency." })] : [])]);
    const list = affectsOf(p.intents[0]);
    const complete = list.every((a, k) => a.feature === `${NAMES[k]}` && a.change === "modify" && a.sentence?.before === `The ${NAMES[k]} shows prices.` && a.sentence.after.endsWith("with cents.") && a.replaces[0]?.proof === `old-${NAMES[k]}`);
    return { accepted: true, intents: p.intents.length, listed: list.length, complete };
  } catch {
    return { accepted: false, intents: 0, listed: 0, complete: false };
  }
}

/**
 * The approval hash of the one-feature intent below, recorded with the SDK before intents listed several features. Ids
 * were prefixed slugs then: `before` writes the proposal that way, and its approval has to hold as it is written now.
 */
export const LEGACY_HASH = "sha256:f2a97cc641498d1fc8bba2a554e61b9812a37301b0940a9665de9042edcfef43";
const LEGACY = () => {
  const { affects, ...rest } = intent([]);
  return { ...rest, ...affect("cart"), replaces: [{ proof: "old", reason: "prices change" }] };
};
const LEGACY_FEATURES = FEATURES.map((f) => ({ ...f, proofs: f.slug === "cart" ? [{ ...f.proofs[0], slug: "old" }] : [] }));

const before = (p) => {
  const [it] = p.intents;
  const old = { ...it, id: "P-cents.I-01", feature: "F-cart", replaces: it.replaces.map((r) => ({ ...r, proof: "P-old.F-cart" })) };
  return { ...p, id: "P-cents", intents: [old], features: p.features.map((c) => ({ ...c, feature: "F-cart", intents: ["P-cents.I-01"] })), supersedes: p.supersedes.map(() => "P-old.F-cart"), hash: LEGACY_HASH };
};

/** I1: an answer, or a stored proposal, written before the list existed: one feature, the same hash. */
const legacyApproved = () => approveProposal(reviewProposal(extracted([LEGACY()], { features: LEGACY_FEATURES }), "bia").approve("I1").done(), LEGACY_FEATURES);
export function legacy({ shape }) {
  const approved = legacyApproved();
  const read = modernProposal(before(approved));
  const p = shape === "old-proposal" ? read : approved;
  return { features: affectsOf(p.intents[0]).length, sameHash: p.hash === read.hash && isProposalApproved(read) && isProposalApproved(p) };
}

const approved = (n, by = "bia") => reviewProposal(extracted([intent(first(n)), intent([affect("search", true)], { slug: "currency", name: "Currency", description: "Totals show the currency.", quote: "Totals show the currency." })]), by).approveAll().done();

/** I2: one review action on an intent that affects several features, beside another intent on a feature of its own. */
export function review({ features, action }) {
  const open = extracted([intent(first(features)), intent(NAMES.map((s) => affect(s, true)), { slug: "currency", name: "Currency", description: "Totals show the currency.", quote: "Totals show the currency." }), intent([affect("search")], { slug: "search", name: "Search", description: "Search shows cents." })]);
  const r = reviewProposal(open, "bia");
  if (action === "approve") r.approve("I1");
  else if (action === "reject") r.reject("I1", "not now");
  else if (action === "amend") r.amend("I1", "Prices show two decimals.");
  else if (features > 1) r.amend("I1", "Prices show cents.", { drop: [`${NAMES[features - 1]}`] });
  const p = r.done();
  const it = p.intents[0];
  const forward = forwardIntents(p).some((i) => i.id === it.id);
  const mine = affectsOf(open.intents[0]).map((a) => a.feature);
  return {
    approvedIn: forward ? affectsOf(it).length : 0,
    forward,
    replaces: forward ? supersedesOf(p).length : supersedesOf(p).filter((x) => mine.some((f) => x.endsWith(f))).length,
    stale: p.features.filter((c) => c.stale && mine.includes(c.feature)).length,
    untouchedStale: p.features.some((c) => c.stale && !mine.includes(c.feature)),
    affects: affectsOf(it).length,
  };
}

/** I3: an approved intent on two features, extracted again with the same or another list. */
export function carry({ sameText, features }) {
  const before = reviewProposal(extracted([intent(first(2))]), "bia").approve("I1").done();
  const change = { ...affect("checkout"), change: "remove", sentenceAfter: "", replaces: [] };
  const list = { same: first(2), "one-more": first(3), "one-less": first(1), "other-change": [affect("cart"), change] }[features];
  const next = answer([intent(list, sameText ? {} : { description: "Prices show two decimals." })]);
  if (features === "other-change") next.features = next.features.map((f) => (f.slug === "checkout" ? { ...f, change: "remove", after: "" } : f));
  const it = carryProposalReview(before, proposalFromExtraction({ prose: PROSE, features: FEATURES, submittedBy: "ana", policy: { approvals: 1, submitterCanApprove: true } }, next)).intents[0];
  const then = it.previous ? (it.previous.features ?? [it.previous.feature]) : [];
  const now = affectsOf(it).map((a) => a.feature.slice(2));
  return { keeps: it.status === "approved", entered: it.previous ? now.filter((f) => !then.includes(f)).length : 0, left: then.filter((f) => !now.includes(f)).length };
}

/** I4: an answer that proves the first `proved` features of an intent that affects `features`. */
export function derive({ features, proved, beyondProof }) {
  const p = approveProposal(reviewProposal(extracted([intent(first(features), beyondProof ? { provability: "beyond-proof", beyondProofReason: "world-facts" } : {})]), "bia").approveAll().done(), FEATURES);
  const proofs = NAMES.slice(0, proved).map((s) => ({ intent: p.intents[0].id, feature: `${s}`, slug: "cents", name: "Cents", description: "Cents.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify(check.ensures), assumptions: [], inputJson: "", expect: "", because: ["Prices show cents"], replaces: [], clauseKind: "", surfaceJson: "", stepsJson: "", actionsJson: "", tolerance: 0 }));
  try {
    const out = proofsFromDerivation(p, FEATURES, SETUP, { proofs, decisions: [] });
    return { accepted: true, ownFolder: out.proofs.every((x, k) => x.feature === `${NAMES[k]}` && x.id === `cents.${NAMES[k]}`) };
  } catch {
    return { accepted: false, ownFolder: false };
  }
}

/** I5: what is left to demonstrate for one intent on `features` features, before and after its own set is built. */
export function demo({ features, built }) {
  const p = extracted([intent(first(features))]);
  const demonstrations = built ? [{ intent: p.intents[0].id, feature: p.intents[0].feature, kind: "examples", title: "t", status: "built", before: [], after: [], rows: [{ input: "1", before: "1", after: "1.00", changed: true }], tools: [], steps: [] }] : [];
  const targets = demonstrateTargets(p, { proposal: p.slug, demonstrations });
  return { sets: targets.filter((t) => t.intent).length, globals: targets.filter((t) => !t.intent).length };
}

const read = (path) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8");
/** I1: the tests that hold the Go and .NET SDKs to the TypeScript SDK's format, prompt and hashes, by name. */
const PARITY = {
  go: { format: ["go/decisions_crosscheck_test.go", /func TestDecisionsMatchTS\(/], hash: ["go/decisions_crosscheck_test.go", /LEGACY_HASH/], prompt: "go" },
  dotnet: { format: ["dotnet/tests/Lastro.Tests/DecisionsTests.cs", /DecisionsMatchTs\(/], hash: ["dotnet/tests/Lastro.Tests/DecisionsTests.cs", /LEGACY_HASH/], prompt: "dotnet" },
};
const ONE_DECISION = "An intent is one decision of the change";
export function sdks({ sdk, part }) {
  if (part === "prompt") {
    const [, rule] = asked("propose").split(ONE_DECISION);
    return { checked: !!rule && !holdsText(sdk, ONE_DECISION + rule.slice(0, 40)) };
  }
  const [file, re] = PARITY[sdk][part];
  try {
    return { checked: re.test(read(file)) };
  } catch {
    return { checked: false };
  }
}

const problemsOf = (run) => {
  try {
    run();
    return [];
  } catch (e) {
    return e.problems ?? [e.message];
  }
};

/** What the other SDKs compare with: the same review, step by step, on an intent that affects three features. */
export function parityCase() {
  const input = { prose: PROSE, features: FEATURES, submittedBy: "ana", policy: { approvals: 1, submitterCanApprove: true } };
  const out = answer([intent(first(3)), intent([affect("cart", true)], { slug: "currency", name: "Currency", description: "Totals show the currency.", quote: "Totals show the currency." })]);
  const open = proposalFromExtraction(input, out);
  const dropped = reviewProposal(open, "bia").amend("I1", "Prices show two decimals.", { drop: ["receipt"] }).approve("I2").done();
  const carried = carryProposalReview(dropped, proposalFromExtraction(input, out));
  const more = carryProposalReview(approved(2), extracted([intent(first(3))]));
  const all = reviewProposal(open, "bia").approveAll().done();
  const frozen = approveProposal(all, FEATURES);
  // Answers every SDK refuses, with the same problems: a feature listed twice, a sentence changed twice, none listed.
  const refused = [[intent([...first(2), affect("cart", true)])], [intent(first(2)), intent(first(1), { slug: "again" })], [intent([])]].map(answer).map((x) => ({ ...x, features: x.features.length ? x.features : answer([intent(first(1))]).features }));
  const proof = (slug, feature) => ({ intent: "cents.I1", feature, slug, name: "Cents", description: "Cents.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify(check.ensures), assumptions: [], inputJson: "", expect: "", because: ["Prices show cents"], replaces: [], clauseKind: "", surfaceJson: "", stepsJson: "", actionsJson: "", tolerance: 0 });
  const partial = { proofs: [proof("cents", "cart"), proof("cents", "checkout"), proof("none", ""), proof("other", "search")], decisions: [] };
  return {
    refused: refused.map((x) => ({ out: x, problems: problemsOf(() => proposalFromExtraction(input, x)) })),
    partial: { out: partial, problems: problemsOf(() => proofsFromDerivation(frozen, FEATURES, SETUP, partial)) },
    model: MODEL,
    texts: {
      markdown: proposalMarkdown(dropped),
      derive: deriveProofsUserPrompt(frozen, FEATURES, SETUP.models, SETUP.subjects),
      previous: JSON.stringify(previousReviewedIntents(dropped)),
      targets: JSON.stringify(demonstrateTargets(open, { proposal: open.slug, demonstrations: [] })),
    }, input, out, open, dropped, carried, more, moreFrom: approved(2), moreOut: answer([intent(first(3))]), approvedHash: approveProposal(all, FEATURES).hash, legacy: before(legacyApproved()), legacyHash: legacyApproved().hash };
}
