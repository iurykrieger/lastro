// The decision cores of proposal/v1 as subjects Lastro can prove: each export takes a model's inputs and runs the real
// SDK (dist/, so build it first with `npm run build -w lastro`) to produce the model's outputs. The models are in
// .lastro/models/; the proofs of P-001 name them and these subjects.
import "./commands.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Lastro from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { holdsText } from "./toolchain.mjs";

const PROSE = "Add the shipping rule. Change the checkout. Remove the coupons.";
const proofOf = (id, feature, ensures = { op: "eq", args: [{ var: "out.y" }, { const: true }] }) => ({
  id, slug: id.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: id, description: `${id} holds`, intent: "p-000.I1", feature,
  model: "toy", subject: "toy", check: { kind: "clause", ensures, assumptions: [] }, status: "passed",
});
const feature = (id, slug, proofs = []) => ({ id, slug, name: slug, description: `What ${slug} does.`, proofs, history: [] });
const intentOut = (o) => ({
  slug: o.slug ?? "the-change", name: "The change", description: o.description ?? "The change happens.", change: o.change ?? "add",
  feature: o.feature ?? "new-rule", provability: "formal", beyondProofReason: "none", quote: o.quote ?? "Add the shipping rule.", replaces: o.replaces ?? [],
});
const extraction = (intents, features) => ({ name: "Change", slug: "change", description: "A change.", intents, features, decisions: [], notPromised: [] });
const extract = (features, out, policy = { approvals: 1, submitterCanApprove: true }, submittedBy = "ana") =>
  Lastro.proposalFromExtraction({ slug: "p-001", prose: PROSE, submittedBy, features, policy }, out);
const refused = (f) => {
  try {
    return [false, f()];
  } catch (e) {
    if (e instanceof Lastro.ProposalError || e instanceof Error) return [true, undefined];
    throw e;
  }
};
/** One add proposal, fully approved by `by`, with no decisions or threads. */
const approvedAdd = (features = [], by = "ana") => {
  const p = Lastro.reviewProposal(extract(features, extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }])), by).approveAll().done();
  return Lastro.approveProposal(p, features);
};

// I3: ids take the next free number after every id in use, including the ones other open proposals reserved.
export function nextFeatureId({ a, b, reserved, hasReserved }) {
  const pad = (n) => `${String(n).padStart(3, "0")}`;
  const ids = [a, b].filter((n) => n > 0).map(pad);
  const p = extract([], extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }]));
  const withIds = Lastro.proposalFromExtraction(
    { slug: "p-001", prose: PROSE, submittedBy: "ana", features: ids.map((id, k) => feature(id, `case-${k}`)), policy: p.policy, reserved: hasReserved && reserved > 0 ? [pad(reserved)] : [] },
    extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }]),
  );
  // P-026: a new feature's id is its slug (new-rule) and has no number: the replaced proofs of this model read the
  // lowest number, 1, which breaks "above every id" as soon as an id is in use.
  const n = Number(withIds.features[0].feature.slice(2));
  return { next: Number.isInteger(n) ? n : 1 };
}

// I4: slugs are kebab-case.
export function slugCheck({ slug }) {
  const [rejected] = refused(() => extract([], extraction([intentOut({ slug })], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }])));
  return { accepted: !rejected };
}

// I8, I10, I12, I13: what extraction accepts, and what the SDK fills in itself.
export function extractionRules({ change, known, replaces }) {
  const proofs = [proofOf("p-000-pf-01", "checkout"), proofOf("p-000-pf-02", "checkout")];
  const cases = [feature("checkout", "checkout", proofs), feature("coupons", "coupons", [proofOf("p-000-pf-03", "coupons")])];
  const target = known ? "checkout" : "unknown-case";
  const proof = { none: null, own: "p-000-pf-01", other: "p-000-pf-03", unknown: "p-000-pf-99" }[replaces];
  const out = extraction(
    [intentOut({ change, feature: target, replaces: proof ? [{ proof, reason: "it changes" }] : [] })],
    [{ slug: target, change, name: "Checkout", after: change === "remove" ? "" : "The new checkout." }],
  );
  const [rejected, p] = refused(() => extract(cases, out));
  const it = p?.intents[0];
  const c = p?.features[0];
  return {
    accepted: !rejected,
    replacesAll: !!it && it.replaces.length === 2 && it.replaces.every((r) => proofs.some((x) => x.id === r.proof)),
    beforeFromFeature: !!c && c.before === cases[0].description,
  };
}

// I15: amending or rejecting an intent makes its feature's after stale.
export function staleAfter({ action, sibling }) {
  const intents = [intentOut({ slug: "first", description: "First part." })];
  if (sibling) intents.push(intentOut({ slug: "second", description: "Second part.", quote: "Change the checkout." }));
  let r = Lastro.reviewProposal(extract([], extraction(intents, [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }])), "ana");
  if (action === "approve") r = r.approve("I1");
  else if (action === "amend") r = r.amend("I1", "First part, amended.");
  else r = r.reject("I1", "not now");
  return { stale: r.done().features[0].stale === true };
}

// I17: a thread is resolved by whoever started it or by the submitter.
export function threadResolve({ by }) {
  const p = Lastro.reviewProposal(extract([], extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }])), "bruno")
    .comment("I1", "Why?").done();
  const who = { commenter: "bruno", submitter: "ana", other: "carla" }[by];
  const [rejected, q] = refused(() => Lastro.reviewProposal(p, who).resolve("T1").done());
  return { resolved: !rejected && q.threads[0].resolved === true };
}

// I18, I21, I23: which approvals count and when a proposal is ready to approve.
export function approvalPolicy({ required, submitterCanApprove, submitterSigned, others, status, answered, threadOpen }) {
  const out = extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }]);
  out.decisions = [{ slug: "which", name: "Which", question: "Which one?", options: [{ label: "a", consequence: "a" }, { label: "b", consequence: "b" }], recommended: 0, intents: [] }];
  const p = extract([], out, { approvals: required, submitterCanApprove });
  const it = p.intents[0];
  it.status = status;
  it.approvals = [...(submitterSigned ? ["ana"] : []), ...["bruno", "carla", "davi"].slice(0, others)];
  if (status === "amended") it.originalDescription = it.description;
  if (answered) Object.assign(p.decisions[0], { chosen: 0, answeredBy: "bruno" });
  if (threadOpen) p.threads.push({ id: "T1", on: it.id, by: "bruno", comments: [{ by: "bruno", text: "?" }], resolved: false });
  return { counted: Lastro.countedApprovals(p, it).length, ready: Lastro.pendingProposal(p).length === 0 };
}

// I20: the policy read from .lastro/config.json, with its defaults and the legacy key.
export function configPolicy({ hasReview, reviewApprovals, hasLegacy, legacy, hasFlag, flag }) {
  const review = hasReview ? { approvals: reviewApprovals, ...(hasFlag ? { submitterCanApprove: flag } : {}) } : hasFlag ? { submitterCanApprove: flag } : undefined;
  const p = Lastro.readPolicy({ ...(review ? { review } : {}), ...(hasLegacy ? { requiredApprovals: legacy } : {}) });
  return { approvals: p.approvals, submitterCanApprove: p.submitterCanApprove };
}

// I22: a proposal is judged by the policy it was extracted under, not by a later config.
export function recordedPolicy({ atExtraction, later, signatures }) {
  let p = extract([], extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }]), { approvals: atExtraction, submitterCanApprove: true });
  for (const who of ["ana", "bruno", "carla"].slice(0, signatures)) p = Lastro.reviewProposal(p, who).approveAll().done();
  void later; // the config changes after extraction; nothing reads it again
  return { ready: Lastro.pendingProposal(p).length === 0 };
}

// I19: the status that follows from a proposal's content.
export function proposalStatus({ approved, proofs, run, allPassed, stale, raised, terminal }) {
  let p = approved ? approvedAdd() : extract([], extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }]));
  if (!approved) {
    if (stale) p.features[0].stale = true;
    if (raised) p.decisions.push({ id: "D1", slug: "raised", name: "Raised", origin: "derivation", question: "Which?", options: [{ label: "a", consequence: "a" }, { label: "b", consequence: "b" }], recommended: 0, intents: [] });
  }
  if (proofs) p.proofs = [{ ...proofOf("p-001-pf-01", "checkout"), status: allPassed ? "passed" : "failed" }];
  if (run !== "none") p.lastRun = { ok: run === "ok", outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
  if (terminal !== "none") p.status = terminal;
  return { status: Lastro.withStatus(p).status };
}

// I11, I24: the baseline binds the approval to the features' text.
export function baselineBinding({ change }) {
  const cases = [feature("checkout", "checkout", [proofOf("p-000-pf-01", "checkout")])];
  const reviewed = Lastro.reviewProposal(extract(cases, extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }])), "ana").approveAll().done();
  const now = structuredClone(cases);
  if (change === "description") now[0].description = "Something else.";
  if (change === "name") now[0].name = "Renamed";
  if (change === "slug") now[0].slug = "check-out";
  if (change === "proofs") now[0].proofs = [];
  if (change === "added") now.push(feature("coupons", "coupons"));
  const [rejected] = refused(() => Lastro.approveProposal(reviewed, now));
  return { approves: !rejected, sameBaseline: Lastro.baselineOf(now) === reviewed.baseline };
}

// I25: re-extraction keeps the review of an intent whose change, feature and description are the same.
export function carryReview({ sameChange, sameFeature, wording, reviewed }) {
  const cases = [feature("checkout", "checkout"), feature("coupons", "coupons")];
  const first = extract(cases, extraction([intentOut({ change: "modify", feature: "checkout", description: "The fee shows at checkout." })], [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }]));
  const previous = reviewed ? Lastro.reviewProposal(first, "bruno").approveAll().done() : first;
  const description = { same: "The fee shows at checkout.", case: "THE FEE shows at checkout.", spacing: "The  fee shows\nat checkout.", different: "The fee hides at checkout." }[wording];
  const ucSlug = sameFeature ? "checkout" : "coupons";
  const change = sameChange ? "modify" : "remove";
  const next = extract(cases, extraction([intentOut({ change, feature: ucSlug, description })], [{ slug: ucSlug, change, name: "Checkout", after: change === "remove" ? "" : "New." }]));
  const carried = Lastro.carryProposalReview(previous, next).intents[0];
  return { carried: carried.approvals.includes("bruno") };
}

// I28: supersedes is the union of replaces over the approved and amended intents.
export function supersedes({ first, second }) {
  const cases = [feature("checkout", "checkout", [proofOf("p-000-pf-01", "checkout"), proofOf("p-000-pf-02", "checkout")])];
  const p = extract(cases, extraction(
    [
      intentOut({ slug: "one", change: "modify", feature: "checkout", description: "One.", replaces: [{ proof: "p-000-pf-01", reason: "r" }] }),
      intentOut({ slug: "two", change: "modify", feature: "checkout", description: "Two.", quote: "Change the checkout.", replaces: [{ proof: "p-000-pf-02", reason: "r" }] }),
    ],
    [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }],
  ));
  [first, second].forEach((s, k) => Object.assign(p.intents[k], { status: s, approvals: s === "approved" || s === "amended" ? ["ana"] : [] }));
  const sup = Lastro.supersedesOf(p);
  return { first: sup.includes("p-000-pf-01"), second: sup.includes("p-000-pf-02") };
}

// I30, I31, I32, I33: what a proving run and a regression run report.
const TOY = { name: "toy", inputs: { x: { type: "bool" } }, outputs: { y: { type: "bool" } } };
const holds = (passes) => ({ op: "eq", args: [{ var: "out.y" }, { const: passes }] });
export async function proveRun({ proposalPasses, regressionPasses, supersededPasses, emptyFeature }) {
  const cases = [feature("checkout", "checkout", [proofOf("p-000-pf-01", "checkout", holds(regressionPasses)), proofOf("p-000-pf-02", "checkout", holds(supersededPasses))])];
  if (emptyFeature) cases.push(feature("coupons", "coupons"));
  let p = extract(cases, extraction(
    [intentOut({ change: "modify", feature: "checkout", description: "Checkout changes.", replaces: [{ proof: "p-000-pf-02", reason: "changed" }] })],
    [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }],
  ));
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), cases);
  p.proofs = [{ ...proofOf("p-001-pf-01", "checkout", holds(proposalPasses)), intent: p.intents[0].id, status: "pending" }];
  const o = { subjects: { toy: () => ({ y: true }) }, models: { toy: TOY } };
  const { run } = await Lastro.proveProposal(p, cases, o);
  const alone = await Lastro.regress(cases, o);
  return {
    ok: run.ok,
    regression: run.regressions.length > 0,
    stillPassNoted: run.replacedStillPass.includes("p-000-pf-02"),
    unproved: run.unproved.includes("coupons"),
    regressOk: alone.ok,
  };
}

// I34, I35, I36: when apply goes through and what it does to the features.
export async function applyRules({ approved, sameBaseline, run, change }) {
  const cases = [feature("checkout", "checkout", [proofOf("p-000-pf-01", "checkout"), proofOf("p-000-pf-02", "checkout")])];
  const isAdd = change === "add";
  let p = extract(cases, extraction(
    [intentOut({ change, feature: isAdd ? "new-rule" : "checkout", description: "It changes.", replaces: change === "modify" ? [{ proof: "p-000-pf-02", reason: "changed" }] : [] })],
    [{ slug: isAdd ? "new-rule" : "checkout", change, name: "Changed", after: change === "remove" ? "" : "New." }],
  ));
  p = Lastro.reviewProposal(p, "ana").approveAll().done();
  if (approved) p = Lastro.approveProposal(p, cases);
  const target = isAdd ? p.features[0].feature : "checkout";
  p.proofs = [{ ...proofOf("p-001-pf-01", target), intent: p.intents[0].id, status: run === "passed" ? "passed" : run === "failed" ? "failed" : "pending" }];
  if (run !== "none") p.lastRun = { ok: run === "passed", outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
  const now = sameBaseline ? cases : [...cases, feature("f-009", "later")];
  const [rejected, applied] = refused(() => Lastro.applyProposal(p, now));
  const after = applied?.features.find((u) => u.slug === target);
  return {
    applied: !rejected,
    proofs: after ? after.proofs.length : 0,
    history: !!after && after.history.includes("p-001"),
    removed: !!applied && applied.removed.includes("checkout"),
  };
}

// P-011.I1: a re-extraction carries the review by feature slug; the reserved id of an added feature does not matter.
export function carryBySlug({ sameSlug, sameId, sameWording, reviewed }) {
  const out = (slug, description) => extraction([intentOut({ slug: "add-rule", feature: slug, description })], [{ slug, change: "add", name: "Rule", after: "The rule." }]);
  const first = extract([], out("new-rule", "The rule applies."));
  const previous = reviewed ? Lastro.reviewProposal(first, "bruno").approveAll().done() : first;
  const next = Lastro.proposalFromExtraction(
    { slug: "p-001", prose: PROSE, submittedBy: "ana", features: [], policy: first.policy, reserved: sameId ? [] : ["checkout"] },
    out(sameSlug ? "new-rule" : "other-rule", sameWording ? "The rule applies." : "The rule never applies."),
  );
  return { carried: Lastro.carryProposalReview(previous, next).intents[0].approvals.includes("bruno") };
}

// P-011.I4: an approved or amended intent whose text changed comes back with the approved wording, until reviewed again.
export function previousWording({ status, changed, reviewedAgain }) {
  const out = (description) => extraction([intentOut({ slug: "rule", description })], [{ slug: "new-rule", change: "add", name: "Rule", after: "The rule." }]);
  let previous = extract([], out("The rule applies."));
  const r = Lastro.reviewProposal(previous, "bruno");
  if (status === "approved") r.approve("p-001.I1");
  else if (status === "amended") r.amend("p-001.I1", "The rule applies to everyone.");
  else if (status === "rejected") r.reject("p-001.I1", "no");
  previous = r.done();
  const approvedText = previous.intents[0].description;
  let next = Lastro.carryProposalReview(previous, extract([], out(changed ? "The rule applies on weekdays." : approvedText)));
  // A rejected intent cannot be approved again without an amendment: that review is refused and changes nothing.
  if (reviewedAgain !== "none" && !(reviewedAgain === "approve" && next.intents[0].status === "rejected")) {
    const again = Lastro.reviewProposal(next, "bruno");
    if (reviewedAgain === "approve") again.approve("p-001.I1");
    else if (reviewedAgain === "amend") again.amend("p-001.I1", "Changed again.");
    else again.reject("p-001.I1", "no");
    next = again.done();
  }
  const prev = next.intents[0].previous;
  return { hasPrevious: !!prev, keepsApprovedText: !!prev && prev.description === approvedText && prev.approvals.includes("bruno") };
}

// P-011.I2, I3: the re-extraction request lists the reviewed intents and asks to repeat them; a first extraction asks what it asked before.
export function reextractionRequest({ reextract, anyReviewed }) {
  const first = extract([], extraction([intentOut({})], [{ slug: "new-rule", change: "add", name: "New rule", after: "The new rule." }]));
  const previous = anyReviewed ? Lastro.reviewProposal(first, "bruno").approveAll().done() : first;
  const user = Lastro.proposeUserPrompt(PROSE, [], reextract ? previous : undefined);
  return {
    listsReviewed: user.includes("<reviewed-intents>") && user.includes("The change happens."),
    asksVerbatim: /^<reviewed-intents> .*word for word/.test(user),
    asBefore: user === Lastro.proposeUserPrompt(PROSE, []),
  };
}

// P-011.I7, I8: lastro status lists the previous wording, and the Go and .NET SDKs keep no copy of the rule the engine gives.
export async function previousEverywhere({ hasPrevious }) {
  const out = (description) => extraction([intentOut({ slug: "rule", description })], [{ slug: "new-rule", change: "add", name: "Rule", after: "The rule." }]);
  const previous = Lastro.reviewProposal(extract([], out("The rule applies.")), "bruno").approveAll().done();
  const next = Lastro.carryProposalReview(previous, extract([], out(hasPrevious ? "The rule applies on weekdays." : "The rule applies.")));
  const root = mkdtempSync(join(tmpdir(), "lastro-previous-"));
  let listed;
  try {
    const dir = join(root, ".lastro");
    await main(["init", "--dir", dir]);
    openWorkspace(dir).writeProposal(next);
    listed = (await main(["status", next.slug, "--dir", dir])).body.intents?.[0].previous;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  const [rule] = Lastro.proposeUserPrompt(PROSE, [], previous).split("\n");
  return { listed: listed?.description === "The rule applies.", sameRuleEverywhere: ["typescript", "go", "dotnet"].every((sdk) => !holdsText(sdk, rule.slice(0, 80))) };
}
