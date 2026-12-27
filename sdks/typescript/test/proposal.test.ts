import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  ProposalError,
  SetupError,
  waiveNotRun,
  applyProposal,
  approveProposal,
  baselineOf,
  carryProposalReview,
  previousReviewedIntents,
  proposeUserPrompt,
  REVIEWED_INTENTS_RULE,
  deriveProofs,
  extractProposal,
  isProposalApproved,
  loadRustProver,
  pendingProposal,
  proposalFeedback,
  proofsFromDerivation,
  proposalFromExtraction,
  proveProposal,
  regress,
  renderProposalReceipt,
  reviewProposal,
  type AskJson,
  type DeriveV1Out,
  type Model,
  type Proposal,
  type ProposeOut,
  type Subject,
  type Feature,
  type ViewOut,
  checkView,
  checkViews,
  hashOf,
  proposalStage,
  stageLine,
  type ProposalStage,
  draftProposal,
} from "../src/index.js";
import { stageRecord } from "../src/workspace.js";

const MODEL: Model = {
  name: "shipping_fee",
  inputs: { subtotal: { type: "int", min: 0, max: 200 }, member: { type: "bool" } },
  outputs: { fee: { type: "enum", values: [0, 15] } },
};
const models = { shipping_fee: MODEL };
const setup = { models, subjects: ["shipping"] };
const policy = { approvals: 1, submitterCanApprove: true };

const fee = (threshold: number): Subject => ({ subtotal, member }) => ({ fee: member || (subtotal as number) >= threshold ? 0 : 15 });
const offByOne: Subject = ({ subtotal, member }) => ({ fee: member || (subtotal as number) > 100 ? 0 : 15 });

const j = (e: unknown) => JSON.stringify(e);
const GE = (n: number) => j({ op: "ge", args: [{ var: "in.subtotal" }, { const: n }] });
const LT_NONMEMBER = (n: number) => j({ op: "and", args: [{ op: "not", args: [{ var: "in.member" }] }, { op: "lt", args: [{ var: "in.subtotal" }, { const: n }] }] });
const FREE = j({ op: "eq", args: [{ var: "out.fee" }, { const: 0 }] });
const PAYS = j({ op: "eq", args: [{ var: "out.fee" }, { const: 15 }] });

const PROSE_1 = "Orders of 100 or more ship free. Members always ship free. Every other order pays a flat shipping fee of 15.";

const EXTRACT_1: ProposeOut = {
  name: "Shipping fee",
  slug: "shipping-fee",
  description: "Charge shipping at checkout.",
  intents: [
    { slug: "free-over-100", name: "Free over 100", description: "Orders of 100 or more ship free.", change: "add", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Orders of 100 or more ship free.", replaces: [] },
    { slug: "members-free", name: "Members ship free", description: "Members always ship free.", change: "add", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Members always ship free.", replaces: [] },
    { slug: "flat-fee", name: "Flat fee", description: "Every other order pays 15.", change: "add", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Every other order pays a flat shipping fee of 15.", replaces: [] },
  ],
  features: [{ slug: "charge-shipping", change: "add", name: "Charge shipping", after: "Orders of 100 or more and members ship free; every other order pays 15." }],
  decisions: [],
  notPromised: ["How fast the fee renders."],
};

const DERIVE_1: DeriveV1Out = {
  proofs: [
    { intent: "P-001.I-01", slug: "free-at-100", name: "Free at 100", description: "A subtotal of 100 or more ships free.", model: "shipping_fee", subject: "shipping", kind: "clause", requires: GE(100), ensures: FREE, assumptions: [], inputJson: "", expect: "", replaces: [] },
    { intent: "P-001.I-02", slug: "members-free", name: "Members free", description: "Members always ship free.", model: "shipping_fee", subject: "shipping", kind: "clause", requires: j({ var: "in.member" }), ensures: FREE, assumptions: [], inputJson: "", expect: "", replaces: [] },
    { intent: "P-001.I-03", slug: "pays-15", name: "Pays 15", description: "A non-member under 100 pays 15.", model: "shipping_fee", subject: "shipping", kind: "clause", requires: LT_NONMEMBER(100), ensures: PAYS, assumptions: [], inputJson: "", expect: "", replaces: [] },
    { intent: "P-001.I-03", slug: "guest-40", name: "A guest with 40", description: "A guest with a 40 cart pays 15.", model: "shipping_fee", subject: "shipping", kind: "scenario", requires: "", ensures: "", assumptions: [], inputJson: j({ subtotal: 40, member: false }), expect: PAYS, replaces: [] },
  ],
  decisions: [],
};

const answers = (extract: unknown, derive: unknown): AskJson => async (req) => (req.step === "extract" ? structuredClone(extract) : structuredClone(derive));

async function appliedP1(): Promise<Feature[]> {
  const ask = answers(EXTRACT_1, DERIVE_1);
  let p = await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy });
  p = approveProposal(reviewProposal(p, "ana").approveAll().done(), []);
  p = await deriveProofs(ask, p, [], setup);
  p = (await proveProposal(p, [], { subjects: { shipping: fee(100) }, models })).proposal;
  return applyProposal(p, []).features;
}

test("propose: intents change features, the SDK assigns ids and copies before", async () => {
  const p = await extractProposal(answers(EXTRACT_1, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy });
  assert.equal(p.lastro, "proposal/v1");
  assert.equal(p.status, "open");
  assert.deepEqual(p.intents.map((i) => i.id), ["P-001.I-01", "P-001.I-02", "P-001.I-03"]);
  assert.deepEqual([...new Set(p.intents.map((i) => i.feature))], ["F-charge-shipping"]);
  assert.deepEqual(p.features, [{ feature: "F-charge-shipping", slug: "charge-shipping", change: "add", name: "Charge shipping", after: EXTRACT_1.features[0]!.after, intents: ["P-001.I-01", "P-001.I-02", "P-001.I-03"] }]);
  assert.equal(p.baseline, baselineOf([]));
  assert.deepEqual(p.intents[0]!.source, { quote: "Orders of 100 or more ship free.", start: 0, end: 32 });
});

test("propose: ids are the type prefix and the slug, never a number", async () => {
  const p = await extractProposal(answers(EXTRACT_1, DERIVE_1), { prose: PROSE_1, submittedBy: "ana", features: [], policy });
  assert.equal(p.id, `P-${EXTRACT_1.slug}`);
  assert.deepEqual(p.features.map((c) => c.feature), ["F-charge-shipping"]);
  assert.deepEqual(p.intents.map((i) => i.id), [1, 2, 3].map((n) => `P-${EXTRACT_1.slug}.I-0${n}`));
});

test("propose: bad references, kinds and replaced proofs reject the extraction", async () => {
  const features = await appliedP1();
  const base = { id: "P-002", prose: "Orders of 150 or more ship free.", submittedBy: "ana", features, policy };
  const intent = { slug: "x", name: "x", description: "x", provability: "formal" as const, beyondProofReason: "none", quote: "Orders of 150 or more ship free.", replaces: [] as { proof: string; reason: string }[] };
  const out = (o: Partial<ProposeOut>): ProposeOut => ({ name: "n", slug: "n", description: "", intents: [], features: [], decisions: [], notPromised: [], ...o });
  const problems = (o: ProposeOut) => {
    try {
      proposalFromExtraction(base, o);
      return [];
    } catch (e) {
      assert.ok(e instanceof ProposalError);
      return e.problems;
    }
  };
  assert.match(problems(out({ intents: [{ ...intent, change: "modify", feature: "nope" }], features: [{ slug: "nope", change: "modify", name: "n", after: "a" }] })).join(), /modify names unknown feature "nope"/);
  assert.match(problems(out({ intents: [{ ...intent, change: "add", feature: "charge-shipping" }], features: [{ slug: "charge-shipping", change: "add", name: "n", after: "a" }] })).join(), /add names existing feature F-charge-shipping/);
  assert.match(problems(out({ intents: [{ ...intent, change: "modify", feature: "charge-shipping" }], features: [] })).join(), /expected exactly one feature change, got 0/);
  assert.match(problems(out({ intents: [{ ...intent, change: "modify", feature: "charge-shipping" }], features: [{ slug: "charge-shipping", change: "modify", name: "n", after: "" }] })).join(), /needs the complete after/);
  assert.match(problems(out({ intents: [{ ...intent, change: "modify", feature: "charge-shipping", replaces: [{ proof: "P-009.PF-01", reason: "r" }] }], features: [{ slug: "charge-shipping", change: "modify", name: "n", after: "a" }] })).join(), /replaces unknown proof P-009.PF-01/);
  assert.match(problems(out({ intents: [{ ...intent, change: "modify", feature: "charge-shipping", quote: "not there" }], features: [{ slug: "charge-shipping", change: "modify", name: "n", after: "a" }] })).join(), /quote not found/);
  // A remove replaces every proof of its feature, without asking the LLM.
  const removed = proposalFromExtraction(base, out({ intents: [{ ...intent, change: "remove", feature: "charge-shipping" }], features: [{ slug: "charge-shipping", change: "remove", name: "n", after: "" }] }));
  assert.deepEqual(removed.intents[0]!.replaces.map((r) => r.proof), ["P-free-at-100.F-charge-shipping", "P-members-free.F-charge-shipping", "P-pays-15.F-charge-shipping", "P-guest-40.F-charge-shipping"]);
  assert.equal(removed.features[0]!.before, features[0]!.description);
  // Mixed kinds on one feature come back as a decision.
  const mixed = proposalFromExtraction(base, out({ intents: [{ ...intent, change: "modify", feature: "charge-shipping" }, { ...intent, slug: "y", change: "remove", feature: "charge-shipping" }], features: [{ slug: "charge-shipping", change: "modify", name: "n", after: "a" }] }));
  assert.equal(mixed.decisions[0]!.slug, "change-kind-charge-shipping");
});

test("review: per intent, threads and decisions block approval; the policy can exclude the submitter", async () => {
  let p = await extractProposal(answers(EXTRACT_1, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy: { approvals: 1, submitterCanApprove: false } });
  assert.throws(() => reviewProposal(p, "ana").approveAll(), /submitter can amend but not approve/);
  p = reviewProposal(p, "bia").approveAll().comment("P-001.I-02", "Gold members only?").done();
  assert.deepEqual(pendingProposal(p), ["T1 open thread on P-001.I-02"]);
  assert.throws(() => reviewProposal(p, "caio").resolve("T1"), /resolved by bia or ana/);
  p = reviewProposal(p, "ana").amend("P-001.I-02", "Every member ships free.").resolve("T1").done();
  assert.equal(p.status, "changes-requested");
  assert.deepEqual(pendingProposal(p), ["P-001.I-02 needs 1 more approval(s) from someone other than the submitter", "F-charge-shipping after is stale: rewrite it or recombine it"]);
  p = reviewProposal(p, "ana").rewriteAfter("F-charge-shipping", "Orders of 100 or more and every member ship free; others pay 15.").done();
  assert.equal(p.intents[0]!.status, "proposed", "rewriting after puts the feature's intents back in review");
  p = reviewProposal(p, "bia").approveAll().done();
  assert.deepEqual(pendingProposal(p), []);
  p = approveProposal(p, []);
  assert.equal(p.status, "approved");
  assert.ok(isProposalApproved(p));
  // Any change after approval withdraws it.
  const again = reviewProposal(p, "bia").reject("P-001.I-03", "not now").done();
  assert.equal(isProposalApproved(again), false);
  assert.equal(again.status, "changes-requested");
});

test("approval binds the baseline", async () => {
  const p = reviewProposal(await extractProposal(answers(EXTRACT_1, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }), "ana").approveAll().done();
  const other: Feature[] = [{ id: "F-x", slug: "x", name: "x", description: "x", proofs: [], history: [] }];
  assert.throws(() => approveProposal(p, other), /features changed since P-001 was extracted/);
});

test("derive, prove with counterexamples, apply: proofs join the feature", async () => {
  const ask = answers(EXTRACT_1, DERIVE_1);
  let p = await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy });
  await assert.rejects(deriveProofs(ask, p, [], setup), /not approved/);
  p = approveProposal(reviewProposal(p, "ana").approveAll().done(), []);
  p = await deriveProofs(ask, p, [], setup);
  assert.equal(p.status, "proving");
  assert.deepEqual(p.proofs.map((x) => [x.id, x.feature, x.check.kind, x.status]), [
    ["P-free-at-100.F-charge-shipping", "F-charge-shipping", "clause", "pending"],
    ["P-members-free.F-charge-shipping", "F-charge-shipping", "clause", "pending"],
    ["P-pays-15.F-charge-shipping", "F-charge-shipping", "clause", "pending"],
    ["P-guest-40.F-charge-shipping", "F-charge-shipping", "scenario", "pending"],
  ]);
  assert.throws(() => applyProposal(p, []), /has not been proved/);

  const wasm = new URL("../../wasm/lastro_core.wasm", import.meta.url);
  const rust = existsSync(wasm) ? await loadRustProver(readFileSync(wasm)) : undefined;
  const bad = await proveProposal(p, [], { subjects: { shipping: offByOne }, models, ...(rust ? { rust } : {}) });
  assert.equal(bad.run.ok, false);
  assert.deepEqual(bad.run.outcomes.filter((x) => !x.passed).map((x) => [x.proof, x.verdict, x.counterexample?.input]), [["P-free-at-100.F-charge-shipping", "violated", { member: false, subtotal: 100 }]]);
  if (rust) assert.equal(bad.run.enginesAgree, true);
  assert.match(proposalFeedback(bad.proposal, []), /P-free-at-100.F-charge-shipping \(P-001.I-01\).*\n.*\n  counterexample: \{"member":false,"subtotal":100\} returned \{"fee":15\}/);
  assert.throws(() => applyProposal(bad.proposal, []), /last run failed: violated: P-free-at-100.F-charge-shipping/);

  const good = await proveProposal(bad.proposal, [], { subjects: { shipping: fee(100) }, models });
  assert.equal(good.run.ok, true);
  assert.equal(good.proposal.status, "proved");
  assert.deepEqual(good.proposal.proofs.map((x) => x.verdict), ["proved", "proved", "proved", "evidenced"]);
  const applied = applyProposal(good.proposal, []);
  assert.equal(applied.proposal.status, "applied");
  assert.deepEqual(applied.written, ["F-charge-shipping"]);
  const [uc] = applied.features;
  assert.equal(uc!.description, EXTRACT_1.features[0]!.after);
  assert.deepEqual(uc!.history, ["P-001"]);
  assert.deepEqual(uc!.proofs.map((x) => x.id), ["P-free-at-100.F-charge-shipping", "P-members-free.F-charge-shipping", "P-pays-15.F-charge-shipping", "P-guest-40.F-charge-shipping"]);
  assert.equal(applied.baseline, baselineOf(applied.features));
  assert.match(renderProposalReceipt(good.proposal, []), /### ➕ F-charge-shipping Charge shipping \(add\)/);
});

test("derive refuses proofs that are malformed, uncovered or replace what the intent does not", async () => {
  const ask = answers(EXTRACT_1, DERIVE_1);
  const p = approveProposal(reviewProposal(await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }), "ana").approveAll().done(), []);
  const bad = structuredClone(DERIVE_1);
  bad.proofs[0]!.model = "other";
  bad.proofs[1]!.ensures = j({ var: "out.nope" });
  bad.proofs[2]!.replaces = ["P-000.PF-01"];
  bad.proofs.pop();
  try {
    proofsFromDerivation(p, [], setup, bad);
    assert.fail("should throw");
  } catch (e) {
    assert.ok(e instanceof ProposalError);
    const all = e.problems.join("\n");
    assert.match(all, /P-free-at-100.F-charge-shipping: unknown model "other"/);
    assert.match(all, /out\.nope/);
    assert.match(all, /P-pays-15.F-charge-shipping: replaces P-000.PF-01, which its intent does not list/);
    assert.match(all, /P-001.I-01: no proof derived/);
  }
});

test("a change that replaces proven behavior: supersedes, regression run, apply", async () => {
  const features = await appliedP1();
  const prose = "Orders of 150 or more ship free; below that, non-members pay 15.";
  const extract: ProposeOut = {
    name: "Raise the free-shipping threshold",
    slug: "raise-threshold",
    description: "Free shipping starts at 150.",
    intents: [
      { slug: "free-over-150", name: "Free over 150", description: "Orders of 150 or more ship free; non-members below 150 pay 15.", change: "modify", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Orders of 150 or more ship free", replaces: [{ proof: "P-free-at-100.F-charge-shipping", reason: "orders of 100 to 149 now pay" }, { proof: "P-pays-15.F-charge-shipping", reason: "the fee band now ends at 150" }] },
    ],
    features: [{ slug: "charge-shipping", change: "modify", name: "Charge shipping", after: "Orders of 150 or more and members ship free; every other order pays 15." }],
    decisions: [],
    notPromised: [],
  };
  const derive: DeriveV1Out = {
    proofs: [
      { intent: "P-002.I-01", slug: "free-at-150", name: "Free at 150", description: "A subtotal of 150 or more ships free.", model: "shipping_fee", subject: "shipping", kind: "clause", requires: GE(150), ensures: FREE, assumptions: [], inputJson: "", expect: "", replaces: ["P-free-at-100.F-charge-shipping"] },
      { intent: "P-002.I-01", slug: "pays-under-150", name: "Pays under 150", description: "A non-member under 150 pays 15.", model: "shipping_fee", subject: "shipping", kind: "clause", requires: LT_NONMEMBER(150), ensures: PAYS, assumptions: [], inputJson: "", expect: "", replaces: ["P-pays-15.F-charge-shipping"] },
    ],
    decisions: [],
  };
  const ask = answers(extract, derive);
  let p = await extractProposal(ask, { id: "P-002", prose, submittedBy: "ana", features, policy });
  assert.equal(p.features[0]!.before, features[0]!.description, "before comes from the feature");
  p = approveProposal(reviewProposal(p, "ana").approveAll().done(), features);
  assert.deepEqual(p.supersedes, ["P-free-at-100.F-charge-shipping", "P-pays-15.F-charge-shipping"]);
  p = await deriveProofs(ask, p, features, setup);

  // Old code: the new proofs fail, the superseded ones still pass and are noted.
  const old = await proveProposal(p, features, { subjects: { shipping: fee(100) }, models });
  assert.equal(old.run.ok, false);
  assert.deepEqual(old.run.replacedStillPass, ["P-free-at-100.F-charge-shipping", "P-pays-15.F-charge-shipping"]);
  assert.deepEqual(old.run.regressions, []);
  assert.deepEqual(old.run.outcomes.filter((x) => x.role === "regression").map((x) => x.proof), ["P-members-free.F-charge-shipping", "P-guest-40.F-charge-shipping"]);

  // Code that charges members breaks a proof nobody replaced: a regression.
  const charged: Subject = ({ subtotal }) => ({ fee: (subtotal as number) >= 150 ? 0 : 15 });
  const reg = await proveProposal(p, features, { subjects: { shipping: charged }, models });
  assert.deepEqual(reg.run.regressions, ["P-members-free.F-charge-shipping"]);
  assert.match(proposalFeedback(reg.proposal, features), /P-members-free.F-charge-shipping \(regression in F-charge-shipping\)/);
  assert.match(renderProposalReceipt(reg.proposal, features), /❌ \*\*P-members-free.F-charge-shipping\*\* \(F-charge-shipping\)/);

  const good = await proveProposal(p, features, { subjects: { shipping: fee(150) }, models });
  assert.equal(good.run.ok, true);
  const receipt = renderProposalReceipt(good.proposal, features);
  assert.match(receipt, /replaces P-free-at-100.F-charge-shipping \(A subtotal of 100 or more ships free.\): orders of 100 to 149 now pay; now guarded by P-free-at-150.F-charge-shipping/);
  const applied = applyProposal(good.proposal, features);
  assert.deepEqual(applied.features[0]!.proofs.map((x) => x.id), ["P-members-free.F-charge-shipping", "P-guest-40.F-charge-shipping", "P-free-at-150.F-charge-shipping", "P-pays-under-150.F-charge-shipping"]);
  assert.deepEqual(applied.features[0]!.history, ["P-001", "P-002"]);
  const after = await regress(applied.features, { subjects: { shipping: fee(150) }, models });
  assert.equal(after.ok, true);
});

test("derivation never retires a proof: an unlisted break sends the intent back to review", async () => {
  const features = await appliedP1();
  const prose = "Members pay shipping too.";
  const extract: ProposeOut = {
    name: "Members pay",
    slug: "members-pay",
    description: "",
    intents: [{ slug: "members-pay", name: "Members pay", description: "Members pay shipping like everyone else.", change: "modify", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Members pay shipping too.", replaces: [] }],
    features: [{ slug: "charge-shipping", change: "modify", name: "Charge shipping", after: "Orders of 100 or more ship free; every other order pays 15." }],
    decisions: [],
    notPromised: [],
  };
  const derive: DeriveV1Out = {
    proofs: [],
    decisions: [{ slug: "members-free-breaks", name: "Members free breaks", question: "P-members-free.F-charge-shipping guarantees members ship free, which this change breaks. Replace it?", options: [{ label: "Replace it", consequence: "P-members-free.F-charge-shipping is retired." }, { label: "Keep it", consequence: "Reject the intent." }], recommended: 0, intents: ["P-002.I-01"], breaks: "P-members-free.F-charge-shipping" }],
  };
  const ask = answers(extract, derive);
  let p = approveProposal(reviewProposal(await extractProposal(ask, { id: "P-002", prose, submittedBy: "ana", features, policy }), "ana").approveAll().done(), features);
  p = await deriveProofs(ask, p, features, setup);
  assert.equal(p.status, "changes-requested");
  assert.equal(isProposalApproved(p), false);
  assert.deepEqual(p.intents[0]!.replaces.map((r) => r.proof), ["P-members-free.F-charge-shipping"]);
  assert.equal(p.intents[0]!.status, "proposed");
  assert.deepEqual(p.supersedes, []);
  assert.deepEqual(pendingProposal(p), ["P-002.I-01 not reviewed", "D1 unanswered: P-members-free.F-charge-shipping guarantees members ship free, which this change breaks. Replace it?"]);
});

test("re-extraction carries the review of unchanged intents", async () => {
  const ask = answers(EXTRACT_1, DERIVE_1);
  const first = reviewProposal(await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }), "ana").approve("P-001.I-01").amend("P-001.I-02", "Every member ships free.").done();
  const edited = structuredClone(EXTRACT_1);
  edited.intents[2]!.description = "Every other order pays 15 at checkout.";
  const again: Proposal = carryProposalReview(first, await extractProposal(answers(edited, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }));
  assert.deepEqual(again.intents.map((i) => [i.status, i.approvals]), [["approved", ["ana"]], ["amended", ["ana"]], ["proposed", []]]);
  assert.equal(again.intents[1]!.description, "Every member ships free.");
});

test("an approved intent that comes back keeps the approved wording as previous until it is reviewed again", async () => {
  const ask = answers(EXTRACT_1, DERIVE_1);
  const first = reviewProposal(await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }), "ana").approveAll().done();
  const edited = structuredClone(EXTRACT_1);
  edited.intents[2]!.description = "Every other order pays 15 at checkout.";
  const again = carryProposalReview(first, await extractProposal(answers(edited, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }));
  assert.equal(again.intents[2]!.status, "proposed");
  assert.deepEqual(again.intents[2]!.previous, { description: "Every other order pays 15.", feature: "charge-shipping", approvals: ["ana"] });
  assert.equal(again.intents[0]!.previous, undefined);
  // Extracting once more before anyone reviews it keeps what was approved.
  const third = carryProposalReview(again, await extractProposal(answers(edited, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }));
  assert.equal(third.intents[2]!.previous?.description, "Every other order pays 15.");
  const reviewed = reviewProposal(third, "ana").approve("P-001.I-03").done();
  assert.equal(reviewed.intents[2]!.previous, undefined);
});

test("a re-extraction request shows the reviewed intents and asks to repeat them word for word", async () => {
  const ask = answers(EXTRACT_1, DERIVE_1);
  const first = reviewProposal(await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }), "ana").approve("P-001.I-01").done();
  let seen = "";
  await extractProposal(async (req) => ((seen = req.user), structuredClone(EXTRACT_1)), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy, previous: first });
  assert.ok(seen.startsWith(REVIEWED_INTENTS_RULE));
  assert.deepEqual(previousReviewedIntents(first), [{ slug: "free-over-100", status: "approved", description: "Orders of 100 or more ship free.", affects: [{ change: "add", feature: "charge-shipping" }], quote: "Orders of 100 or more ship free." }]);
  assert.ok(seen.includes(JSON.stringify(previousReviewedIntents(first), null, 2)));
  // A first extraction asks exactly what it asked before.
  assert.equal(proposeUserPrompt(PROSE_1, []), proposeUserPrompt(PROSE_1, [], reviewProposal(first, "ana").done() && undefined));
  assert.ok(!proposeUserPrompt(PROSE_1, []).includes("reviewed-intents"));
});

// ---------------------------------------------------------------------------
// Views extracted with the intents (P-009)
// ---------------------------------------------------------------------------

const EMPTY_VIEW: ViewOut = { kind: "table", title: "", model: "", fields: [], rows: [], blocks: [], nodes: [], edges: [] };
const FEE_TABLE: ViewOut = { ...EMPTY_VIEW, title: "Fee by subtotal", model: "shipping_fee", fields: ["subtotal", "member", "fee"], rows: [["99", "false", "15"], ["100", "false", "0"]] };
const CHECKOUT_LAYOUT: ViewOut = {
  ...EMPTY_VIEW,
  kind: "layout",
  title: "Checkout after the change",
  blocks: [
    { id: "page", block: "page", label: "Checkout", mark: "same", parent: "" },
    { id: "fee", block: "text", label: "Free shipping from 100", mark: "add", parent: "page" },
  ],
};

test("views: extraction keeps valid views on their intent and drops the others with a warning", async () => {
  const out = structuredClone(EXTRACT_1);
  out.intents[0]!.views = [
    FEE_TABLE,
    CHECKOUT_LAYOUT,
    { ...EMPTY_VIEW, kind: "pie", title: "A pie" },
    { ...FEE_TABLE, title: "Unknown field", fields: ["subtotal", "discount"], rows: [] },
    { ...CHECKOUT_LAYOUT, title: "Unknown block", blocks: [{ id: "x", block: "carousel" as never, label: "", mark: "add", parent: "" }] },
    { ...EMPTY_VIEW, kind: "statechart", title: "Dangling edge", nodes: [{ id: "cart", label: "Cart" }], edges: [{ from: "cart", to: "paid", label: "pay" }] },
  ];
  const warnings: string[] = [];
  const p = await extractProposal(answers(out, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy, models, warnings });
  assert.deepEqual(p.intents[0]!.views, [
    { kind: "table", title: "Fee by subtotal", model: "shipping_fee", fields: ["subtotal", "member", "fee"], rows: [["99", "false", "15"], ["100", "false", "0"]] },
    { kind: "layout", title: "Checkout after the change", blocks: CHECKOUT_LAYOUT.blocks },
  ]);
  assert.equal(p.intents[1]!.views, undefined);
  assert.deepEqual(warnings, [
    'P-001.I-01: dropped view 3 ("A pie"): unknown kind "pie"',
    'P-001.I-01: dropped view 4 ("Unknown field"): unknown field "discount" in model "shipping_fee"',
    'P-001.I-01: dropped view 5 ("Unknown block"): unknown block "carousel"',
    'P-001.I-01: dropped view 6 ("Dangling edge"): edge cart -> paid names unknown node "paid"',
  ]);
  // The catalog and the shapes it checks.
  assert.deepEqual(checkView({ ...EMPTY_VIEW, kind: "heatmap", title: "h", fields: ["a", "b"] }).problems, ["a heatmap needs exactly 3 fields"]);
  assert.deepEqual(checkView({ ...EMPTY_VIEW, kind: "line", title: "l", fields: ["x", "y"], rows: [["1"]] }).problems, ["row 1 has 1 values for 2 fields"]);
  assert.deepEqual(checkView({ ...FEE_TABLE, model: "billing" }).problems, ['unknown model "billing"']);
  assert.deepEqual(checkView({ ...EMPTY_VIEW, kind: "flow", title: "f", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b", label: "" }] }).view, {
    kind: "flow",
    title: "f",
    nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
    edges: [{ from: "a", to: "b", label: "" }],
  });
});

test("views: the shared fixture (also read by the Go and .NET SDKs) checks out the same", () => {
  const fx = JSON.parse(readFileSync(new URL("../../test/views.fixture.json", import.meta.url), "utf8"));
  const out = checkViews("P-001.I-01", fx.views, fx.models);
  assert.deepEqual({ ...out, hash: hashOf(out.views) }, fx.expected);
});

test("views: the hash covers them, and a re-extraction that changes them sends the intent back to review", async () => {
  const out = structuredClone(EXTRACT_1);
  out.intents[0]!.views = [FEE_TABLE];
  const first = approveProposal(reviewProposal(await extractProposal(answers(out, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy, models }), "ana").approveAll().done(), []);
  assert.ok(isProposalApproved(first));
  const tampered = structuredClone(first);
  tampered.intents[0]!.views![0]!.rows![0]![2] = "0";
  assert.equal(isProposalApproved(tampered), false);
  // Same views: the review carries over.
  const same = carryProposalReview(first, await extractProposal(answers(out, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy, models }));
  assert.deepEqual(same.intents.map((i) => i.status), ["approved", "approved", "approved"]);
  // Changed views: back to review, with what was approved.
  const changed = structuredClone(out);
  changed.intents[0]!.views = [{ ...FEE_TABLE, rows: [["100", "false", "0"]] }];
  const again = carryProposalReview(first, await extractProposal(answers(changed, DERIVE_1), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy, models }));
  assert.deepEqual(again.intents.map((i) => i.status), ["proposed", "approved", "approved"]);
  assert.deepEqual(again.intents[0]!.previous?.views, first.intents[0]!.views);
  // The re-extraction request repeats the approved views, and names the models views may use.
  let seen = "";
  await extractProposal(async (req) => ((seen = req.user), structuredClone(out)), { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy, models, previous: first });
  assert.deepEqual(previousReviewedIntents(first)[0]!.views, first.intents[0]!.views);
  assert.ok(seen.includes(`<models>\n${JSON.stringify([{ name: "shipping_fee", inputs: ["subtotal", "member"], outputs: ["fee"] }], null, 2)}\n</models>`));
  assert.ok(!proposeUserPrompt(PROSE_1, []).includes("<models>"));
});

// ---------------------------------------------------------------------------
// CLI: the same flow from any harness, with the agent's own model (handoff)
// ---------------------------------------------------------------------------

import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as cli } from "../src/cli.js";

test("cli: propose → review → derive → prove → apply → regress, LLM steps by handoff", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-"));
  const ws = ["--dir", join(dir, ".lastro"), "--llm", "handoff"];
  writeFileSync(join(dir, "model.json"), JSON.stringify(MODEL));
  writeFileSync(join(dir, "prose.md"), `# Shipping\n\n${PROSE_1}\n`);
  writeFileSync(join(dir, "shipping.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal >= 100 ? 0 : 15 });\n");
  writeFileSync(join(dir, "buggy.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal > 100 ? 0 : 15 });\n");

  let r = await cli(["init", "--model", join(dir, "model.json"), "--subject", "shipping.mjs", "--subject-name", "shipping", ...ws]);
  assert.equal(r.code, 0);
  assert.deepEqual(r.body.review, { approvals: 1, submitterCanApprove: true });
  // Only .lastro.yaml and docs/ are versioned: the model goes to docs/models/, the subject to docs/subjects/, .lastro/ to .gitignore.
  assert.match(readFileSync(join(dir, ".lastro.yaml"), "utf8"), /^review:\n {2}approvals: 1\n {2}submitterCanApprove: true\n\nproofs:\n {2}enforcement: required/m);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "docs", "subjects", "S-shipping.json"), "utf8")), { name: "shipping", module: "shipping.mjs" });
  assert.ok(existsSync(join(dir, "docs", "models", "M-shipping_fee.json")));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "docs", "features", "index.json"), "utf8")), { features: [] });
  assert.deepEqual(readFileSync(join(dir, ".gitignore"), "utf8").trim().split("\n"), [".lastro/"]);

  r = await cli(["propose", join(dir, "prose.md"), "--section", "Shipping", "--as", "ana", ...ws]);
  assert.equal(r.code, 3);
  assert.equal(r.body.step, "extract");
  writeFileSync(r.body.answer as string, JSON.stringify(EXTRACT_1));
  r = await cli(["propose", join(dir, "prose.md"), "--section", "Shipping", "--as", "ana", ...ws]);
  assert.equal(r.code, 1, "proposed, review pending");
  assert.equal((r.body.proposal as { id: string }).id, "P-shipping-fee");
  assert.ok(existsSync(join(dir, "docs", "proposals", "P-shipping-fee.md")), "the prose is versioned in docs/proposals/");
  assert.ok(!readdirSync(join(dir, ".lastro", "proposals")).some((f) => f.endsWith(".md")), "the workspace keeps only the local record");

  assert.equal((await cli(["derive", "P-shipping-fee", ...ws])).body.status, "review-pending");
  r = await cli(["review", "P-shipping-fee", "--as", "ana", "comment", "I-02", "Gold members only?", ...ws]);
  assert.deepEqual(r.body.pending, ["P-shipping-fee.I-01 not reviewed", "P-shipping-fee.I-02 not reviewed", "P-shipping-fee.I-03 not reviewed", "T1 open thread on P-shipping-fee.I-02"]);
  await cli(["review", "P-shipping-fee", "--as", "ana", "resolve", "T1", ...ws]);
  r = await cli(["review", "shipping-fee", "--as", "ana", "approve-all", ...ws]);
  assert.equal(r.code, 0);
  assert.equal((r.body.proposal as { status: string }).status, "approved");

  r = await cli(["derive", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 3);
  assert.equal(r.body.step, "derive");
  writeFileSync(r.body.answer as string, JSON.stringify(DERIVE_1).replaceAll("P-001.", "P-shipping-fee."));
  r = await cli(["derive", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.equal((r.body.proofs as unknown[]).length, 4);

  r = await cli(["prove", "P-shipping-fee", join(dir, "buggy.mjs"), ...ws]);
  assert.equal(r.code, 1);
  assert.deepEqual((r.body.failures as { proof: string }[]).map((f) => f.proof), ["P-free-at-100.F-charge-shipping"]);
  assert.match(r.body.feedback as string, /counterexample: \{"member":false,"subtotal":100\} returned \{"fee":15\}/);
  assert.equal((await cli(["apply", "P-shipping-fee", ...ws])).code, 1, "apply refuses a failing run");

  const events: Record<string, unknown>[] = [];
  r = await cli(["prove", "P-shipping-fee", "--stream", ...ws], (e) => events.push(e));
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(events[0], { event: "start", proposal: "P-shipping-fee", proofs: ["P-free-at-100.F-charge-shipping", "P-members-free.F-charge-shipping", "P-pays-15.F-charge-shipping", "P-guest-40.F-charge-shipping"] });
  assert.deepEqual(events.filter((e) => e.event === "proof").map((e) => e.proof), ["P-free-at-100.F-charge-shipping", "P-members-free.F-charge-shipping", "P-pays-15.F-charge-shipping", "P-guest-40.F-charge-shipping"]);
  assert.deepEqual(r.body.unproved, []);
  // Every prove run is kept, one JSON line each, outside the hashed proposal.
  const runs = readFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.runs.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { run: number; at: string; ok: boolean; outcomes: unknown[] });
  assert.deepEqual(runs.map((x) => [x.run, x.ok, x.outcomes.length]), [[1, false, 4], [2, true, 4]]);
  assert.ok(!Number.isNaN(Date.parse(runs[0]!.at)));

  r = await cli(["apply", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(r.body.written, ["F-charge-shipping"]);
  const uc = JSON.parse(readFileSync(join(dir, "docs", "features", "charge-shipping", "F-charge-shipping.json"), "utf8")) as Feature;
  assert.equal("proofs" in uc, false);
  const proofFiles = readdirSync(join(dir, "docs", "features", "charge-shipping", "proofs")).sort();
  assert.deepEqual(proofFiles.map((f) => f.replace(/\.json$/, "")), ["P-free-at-100.F-charge-shipping", "P-guest-40.F-charge-shipping", "P-members-free.F-charge-shipping", "P-pays-15.F-charge-shipping"]);
  // The feature map, and the proposal's text pointing to what it changed, by id.
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "docs", "features", "index.json"), "utf8")), { features: [{ id: "F-charge-shipping", slug: "charge-shipping", name: "Charge shipping", surfaces: [], dependsOn: [] }] });
  const md = readFileSync(join(dir, "docs", "proposals", "P-shipping-fee.md"), "utf8");
  assert.ok(md.startsWith(PROSE_1), "the prose comes first, as written");
  assert.match(md, /## Applied\n\n- add `F-charge-shipping`/);
  assert.match(md, /- `P-free-at-100.F-charge-shipping`/);
  assert.ok(!md.includes(EXTRACT_1.features[0]!.after), "the proposal does not copy the feature");
  assert.match(readFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.receipt.md"), "utf8"), /Status: \*\*applied\*\*/);

  // An en-US workspace records no language anywhere (P-022): files stay as they were.
  assert.equal("language" in uc, false);
  assert.equal("language" in JSON.parse(readFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.json"), "utf8")), false);

  assert.equal((await cli(["regress", ...ws])).code, 0);
  r = await cli(["regress", join(dir, "buggy.mjs"), ...ws]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.body.regressions, ["P-free-at-100.F-charge-shipping"]);
  r = await cli(["status", ...ws]);
  assert.deepEqual(r.body.proposals, [{ id: "P-shipping-fee", slug: "shipping-fee", name: "Shipping fee", status: "applied", stage: { stage: "done", outcome: "applied", closed: false }, pending: 0 }]);
  // P-017: every change of stage was logged as the commands wrote the proposal.
  const stages = readFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.stages.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(stages.map((x) => [x.stage, x.outcome ?? null]), STAGE_LOG);
  assert.ok(stages.every((x) => !Number.isNaN(Date.parse(x.at)) && x.closed === false && !x.back));
});

test("cli: old workspaces and commands are refused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-"));
  const ws = ["--dir", join(dir, ".lastro")];
  writeFileSync(join(dir, "model.json"), JSON.stringify(MODEL));
  await cli(["init", "--model", join(dir, "model.json"), ...ws]);
  assert.match(String((await cli(["plan", "prose.md", ...ws])).body.error), /was replaced: use `lastro propose`/);
  mkdirSync(join(dir, ".lastro"), { recursive: true });
  writeFileSync(join(dir, ".lastro", "intents.json"), "{}");
  const r = await cli(["status", ...ws]);
  assert.equal(r.code, 2);
  assert.match(String(r.body.error), /old workspace format.*run `lastro propose <prose-file>` again/);
});

test("cli: in a pt-BR workspace the proposal, its proofs and the features it writes record pt-BR (P-022)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-"));
  const ws = ["--dir", join(dir, ".lastro"), "--llm", "handoff"];
  writeFileSync(join(dir, "model.json"), JSON.stringify(MODEL));
  writeFileSync(join(dir, "prose.md"), `# Shipping\n\n${PROSE_1}\n`);
  writeFileSync(join(dir, "shipping.mjs"), "export default ({ subtotal, member }) => ({ fee: member || subtotal >= 100 ? 0 : 15 });\n");
  assert.equal((await cli(["init", "--language", "pt-BR", "--model", join(dir, "model.json"), "--subject", "shipping.mjs", "--subject-name", "shipping", ...ws])).code, 0);
  let r = await cli(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  writeFileSync(r.body.answer as string, JSON.stringify(EXTRACT_1));
  r = await cli(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  const file = join(dir, ".lastro", "proposals", "P-shipping-fee.json");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).language, "pt-BR");
  await cli(["review", "P-shipping-fee", "--as", "ana", "approve-all", ...ws]);
  r = await cli(["derive", "P-shipping-fee", ...ws]);
  writeFileSync(r.body.answer as string, JSON.stringify(DERIVE_1).replaceAll("P-001.", "P-shipping-fee."));
  assert.equal((await cli(["derive", "P-shipping-fee", ...ws])).code, 0);
  assert.deepEqual((JSON.parse(readFileSync(file, "utf8")) as Proposal).proofs.map((x) => x.language), ["pt-BR", "pt-BR", "pt-BR", "pt-BR"]);
  assert.equal((await cli(["prove", "P-shipping-fee", ...ws])).code, 0);
  assert.equal((await cli(["apply", "P-shipping-fee", ...ws])).code, 0);
  const folder = join(dir, "docs", "features", "charge-shipping");
  assert.equal(JSON.parse(readFileSync(join(folder, "F-charge-shipping.json"), "utf8")).language, "pt-BR");
  for (const f of readdirSync(join(folder, "proofs"))) assert.equal(JSON.parse(readFileSync(join(folder, "proofs", f), "utf8")).language, "pt-BR", f);
  // Switching back to en-US changes nothing already written.
  await cli(["config", "language", "en-US", ...ws]);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).language, "pt-BR");
});

// P-017: every proposal is at one of five stages. The cases below, and the stage records between them, are the shared
// fixture the Go and .NET SDKs check too (sdks/typescript/test/stages.fixture.json; LASTRO_WRITE_FIXTURES=1 rewrites it).
async function stageCases(): Promise<{ name: string; proposal: Proposal; stage: ProposalStage }[]> {
  const ask = answers(EXTRACT_1, DERIVE_1);
  const out: { name: string; proposal: Proposal }[] = [];
  const add = (name: string, proposal: Proposal) => (out.push({ name, proposal: structuredClone(proposal) }), proposal);
  const extracted = add("extracted, nobody reviewed it", await extractProposal(ask, { id: "P-001", prose: PROSE_1, submittedBy: "ana", features: [], policy }));
  add("one intent approved", reviewProposal(extracted, "ana").approve("P-001.I-01").done());
  add("changes requested", reviewProposal(extracted, "ana").amend("P-001.I-02", "Every member ships free.").done());
  add("only a thread started", reviewProposal(extracted, "bia").comment("prose", "Which members?").done());
  const approved = add("approved, nothing derived", approveProposal(reviewProposal(extracted, "ana").approveAll().done(), []));
  const derived = add("derived, never proved", await deriveProofs(ask, approved, [], setup));
  const failing = add("proved once, a proof fails", (await proveProposal(derived, [], { subjects: { shipping: offByOne }, models })).proposal);
  const proved = add("every proof passes", (await proveProposal(failing, [], { subjects: { shipping: fee(100) }, models })).proposal);
  add("applied", applyProposal(proved, []).proposal);
  add("closed while testing", { ...failing, status: "closed" });
  add("closed before any review", { ...extracted, status: "closed" });
  add("sent back to review after a run", reviewProposal(failing, "ana").reject("P-001.I-03", "not now").done());
  const raised = approveProposal(reviewProposal(extracted, "ana").approveAll().done(), []);
  add("a derivation raised a decision", await deriveProofs(answers(EXTRACT_1, { proofs: DERIVE_1.proofs.filter((x) => x.intent !== "P-001.I-02"), decisions: [{ slug: "which", name: "Which", question: "Which members?", options: [{ label: "All", consequence: "a" }, { label: "Gold", consequence: "b" }], recommended: 0, intents: ["P-001.I-02"], breaks: "" }] }), raised, [], setup));
  add("a draft, still being discussed", draftProposal({ prose: PROSE_1, slug: "draft", submittedBy: "ana", features: [], policy }));
  return out.map((c) => ({ ...c, stage: proposalStage(c.proposal) }));
}

const STAGE_LOG = [
  ["proposed", null],
  ["in-review", null],
  ["implementing", null],
  ["testing", null],
  ["done", "proved"],
  ["done", "applied"],
];

/** Pairs of case indexes (before, after; -1 for a new proposal) and the stage record a write between them logs. */
const STAGE_STEPS: [number, number][] = [[-1, 0], [0, 1], [1, 4], [4, 5], [5, 6], [6, 6], [6, 7], [7, 8], [6, 11], [5, 12], [6, 9]];

test("proposalStage: the stage of every status, review and run history, as in the shared fixture", async () => {
  const cases = await stageCases();
  const stage = (i: number) => cases[i]!.stage;
  assert.deepEqual(stage(0), { stage: "proposed", closed: false });
  assert.deepEqual(stage(1), { stage: "in-review", closed: false });
  assert.deepEqual(stage(2), { stage: "in-review", closed: false });
  assert.equal(cases[2]!.proposal.status, "changes-requested");
  assert.deepEqual(stage(3), { stage: "in-review", closed: false });
  assert.deepEqual(stage(4), { stage: "implementing", closed: false });
  assert.deepEqual(stage(5), { stage: "implementing", closed: false });
  assert.equal(cases[5]!.proposal.status, "proving");
  assert.deepEqual(stage(6), { stage: "testing", closed: false });
  assert.deepEqual(stage(7), { stage: "done", outcome: "proved", closed: false });
  assert.deepEqual(stage(8), { stage: "done", outcome: "applied", closed: false });
  assert.deepEqual(stage(9), { stage: "testing", closed: true });
  assert.deepEqual(stage(10), { stage: "proposed", closed: true });
  assert.deepEqual(stage(11), { stage: "in-review", closed: false });
  assert.deepEqual(stage(12), { stage: "in-review", closed: false });
  assert.deepEqual(stage(13), { stage: "draft", closed: false });
  assert.equal(stageLine(stage(13)), "● Draft, iterating · not ready for review");
  // The status itself does not change.
  for (const c of cases) assert.equal(proposalStage(c.proposal) && c.proposal.status, c.proposal.status);
  assert.equal(stageLine(stage(6)), "✓ Proposed › ✓ In review › ✓ Implementing › ● Testing › ○ Done");
  assert.equal(stageLine(stage(8)), "✓ Proposed › ✓ In review › ✓ Implementing › ✓ Testing › ● Done (applied)");
  assert.equal(stageLine(stage(10)), "● Proposed › ○ In review › ○ Implementing › ○ Testing › ○ Done · closed");

  const steps = STAGE_STEPS.map(([b, a]) => ({ before: b, after: a, record: stageRecord(b < 0 ? undefined : cases[b]!.proposal, cases[a]!.proposal, "T") ?? null }));
  assert.deepEqual(steps.find((s) => s.before === 6 && s.after === 11)!.record, { stage: "in-review", closed: false, at: "T", back: true });
  assert.equal(steps.find((s) => s.before === 6 && s.after === 6)!.record, null);

  const fixture = { cases: cases.map((c) => ({ name: c.name, proposal: c.proposal, stage: c.stage, line: stageLine(c.stage) })), steps };
  const url = new URL("../../test/stages.fixture.json", import.meta.url);
  if (process.env.LASTRO_WRITE_FIXTURES) writeFileSync(url, JSON.stringify(fixture, null, 2) + "\n");
  assert.deepEqual(JSON.parse(readFileSync(url, "utf8")), JSON.parse(JSON.stringify(fixture)));
});

test("a setup error makes its proofs not-run; a reviewer waives a not-run regression and apply goes through", async () => {
  const toy: Model = { name: "toy", inputs: { x: { type: "int", min: 0, max: 3 } }, outputs: { y: { type: "bool" } } };
  const clause = { kind: "clause" as const, ensures: { op: "eq", args: [{ var: "out.y" }, { const: true }] } as never, assumptions: [] };
  const proof = (id: string, subject: string, status: "pending" | "passed", intent = "P-000.I-01") => ({ id, slug: id.toLowerCase(), name: id, description: `${id} holds`, intent, feature: "F-checkout", model: "toy", subject, check: clause, status });
  const features: Feature[] = [{ id: "F-checkout", slug: "checkout", name: "checkout", description: "What checkout does.", proofs: [proof("P-old.F-checkout", "go", "passed")], history: [] }];
  let p = proposalFromExtraction(
    { id: "P-001", prose: "Change the checkout.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: false } },
    { name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [], intents: [{ slug: "the-change", name: "The change", description: "The checkout changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }], features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }] },
  );
  p = approveProposal(reviewProposal(p, "bruno").approveAll().done(), features);
  p.proofs = [proof("P-new.F-checkout", "ok", "pending", p.intents[0]!.id)];
  const go: Subject = () => {
    throw new SetupError("go is not on PATH");
  };
  const { proposal, run } = await proveProposal(p, features, { subjects: { ok: () => ({ y: true }), go }, models: { toy } });
  assert.equal(run.ok, false, "ok stays strict");
  assert.deepEqual(run.notRun, ["P-old.F-checkout"]);
  assert.deepEqual(run.regressions, ["P-old.F-checkout"]);
  assert.equal(run.outcomes.find((x) => x.proof === "P-old.F-checkout")!.note, "setup: go is not on PATH");
  assert.match(proposalFeedback(proposal, features), /^No proof is violated\.\n\nThese proofs did not run on this machine.*\n- P-old.F-checkout: setup: go is not on PATH$/);
  assert.throws(() => applyProposal(proposal, features), /last run failed: not run here: P-old.F-checkout \(setup: go is not on PATH\); a reviewer can waive/);
  assert.throws(() => waiveNotRun(proposal, "P-old.F-checkout", "claude", "x"), /a person's name/);
  assert.throws(() => waiveNotRun(proposal, "P-old.F-checkout", "ana", "x"), /does not let the submitter approve/);
  assert.throws(() => waiveNotRun(proposal, "P-new.F-checkout", "bruno", "x"), /own proofs: it must run here/);
  const waived = waiveNotRun(proposal, "P-old.F-checkout", "bruno", "runs on CI", "2026-12-14T00:00:00.000Z");
  assert.deepEqual(waived.waivers, [{ proof: "P-old.F-checkout", by: "bruno", reason: "runs on CI", at: "2026-12-14T00:00:00.000Z" }]);
  assert.ok(isProposalApproved(waived), "a waiver is outside the approval hash");
  assert.match(renderProposalReceipt(waived, features), /## Not run on this machine\n\n.*\n\n- ⏸ \*\*P-old.F-checkout\*\* \(F-checkout\): setup: go is not on PATH · not run here, waived by bruno: runs on CI/);
  assert.deepEqual(applyProposal(waived, features).written, ["F-checkout"]);
  // A new run keeps the waiver only while the regression still does not run.
  assert.equal((await proveProposal(waived, features, { subjects: { ok: () => ({ y: true }), go }, models: { toy } })).proposal.waivers?.length, 1);
  assert.equal((await proveProposal(waived, features, { subjects: { ok: () => ({ y: true }), go: () => ({ y: true }) }, models: { toy } })).proposal.waivers, undefined);
});

test("cli: demonstrate hands each intent's demonstrations to the agent, then the feature's global one, and keeps them in .lastro/", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-"));
  const ws = ["--dir", join(dir, ".lastro"), "--llm", "handoff"];
  writeFileSync(join(dir, "prose.md"), `# Shipping\n\n${PROSE_1}\n`);
  await cli(["init", ...ws]);
  let r = await cli(["propose", join(dir, "prose.md"), "--section", "Shipping", "--as", "ana", ...ws]);
  writeFileSync(r.body.answer as string, JSON.stringify(EXTRACT_1));
  await cli(["propose", join(dir, "prose.md"), "--section", "Shipping", "--as", "ana", ...ws]);

  // --llm anthropic is ignored: building evidence is always the calling agent's work.
  r = await cli(["demonstrate", "P-shipping-fee", "--dir", join(dir, ".lastro"), "--llm", "anthropic"]);
  assert.equal(r.code, 3);
  assert.equal(r.body.step, "demonstrate");
  const req = JSON.parse(readFileSync(r.body.request as string, "utf8")) as { user: string };
  const user = JSON.parse(req.user) as { folder: string; targets: { intent: string }[] };
  assert.equal(user.folder, ".lastro/demonstrations/P-shipping-fee");
  assert.deepEqual(user.targets.map((t) => t.intent), ["P-shipping-fee.I-01", "P-shipping-fee.I-02", "P-shipping-fee.I-03"]);

  const demo = (intent: string, status: string, files: string[] = []) => ({
    intent, feature: "F-charge-shipping", kind: "examples", title: "Fee by subtotal", status, before: [], after: files,
    rows: status === "built" ? [{ input: "subtotal 100", before: "15", after: "0", changed: true }] : [],
    tools: ["code"], steps: [{ step: "read the fee rule", ok: status === "built", missing: status === "built" ? "" : "a running app" }],
  });
  writeFileSync(r.body.answer as string, JSON.stringify({ demonstrations: [demo("I-01", "built"), demo("P-shipping-fee.I-02", "built"), demo("P-shipping-fee.I-03", "failed")], tools: [{ id: "code", name: "Reading the code", status: "ready", note: "" }] }));
  r = await cli(["demonstrate", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 1, JSON.stringify(r.body));
  assert.equal(r.body.status, "needs-setup");
  const saved = JSON.parse(readFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.demonstrations.json"), "utf8")) as { demonstrations: { intent: string; status: string }[] };
  assert.deepEqual(saved.demonstrations.map((d) => [d.intent, d.status]), [["P-shipping-fee.I-01", "built"], ["P-shipping-fee.I-02", "built"], ["P-shipping-fee.I-03", "failed"]]);
  assert.deepEqual((JSON.parse(readFileSync(join(dir, ".lastro", "demonstrations", "setup.json"), "utf8")) as { tools: { id: string }[] }).tools.map((t) => t.id), ["code"]);

  // A failed demonstration waits for "Try again": the global one waits for every intent to have one.
  r = await cli(["demonstrate", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 1);
  r = await cli(["demonstrate", "P-shipping-fee", "--intents", "I-03", ...ws]);
  assert.equal(r.code, 3);
  // Files must live under the proposal's folder.
  writeFileSync(r.body.answer as string, JSON.stringify({ demonstrations: [demo("P-shipping-fee.I-03", "built", ["docs/fee.png"])], tools: [] }));
  r = await cli(["demonstrate", "P-shipping-fee", "--intents", "I-03", ...ws]);
  assert.equal(r.code, 2);
  assert.match(String(r.body.error), /docs\/fee\.png is not under \.lastro\/demonstrations\/P-shipping-fee\//);
  const answers = readdirSync(join(dir, ".lastro", "llm")).filter((f) => f.endsWith(".answer.json"));
  writeFileSync(join(dir, ".lastro", "llm", answers.find((f) => readFileSync(join(dir, ".lastro", "llm", f), "utf8").includes("docs/fee.png"))!), JSON.stringify({ demonstrations: [demo("P-shipping-fee.I-03", "built", [".lastro/demonstrations/P-shipping-fee/fee.png"])], tools: [] }));
  r = await cli(["demonstrate", "P-shipping-fee", "--intents", "I-03", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));

  r = await cli(["demonstrate", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 3, "now the global demonstration");
  assert.deepEqual((JSON.parse(JSON.parse(readFileSync(r.body.request as string, "utf8")).user) as { targets: unknown[] }).targets, [{ intent: "", feature: "F-charge-shipping" }]);
  writeFileSync(r.body.answer as string, JSON.stringify({ demonstrations: [{ ...demo("", "built"), kind: "flowchart", after: [".lastro/demonstrations/P-shipping-fee/flow.mmd"], rows: [] }], tools: [] }));
  r = await cli(["demonstrate", "P-shipping-fee", ...ws]);
  assert.equal(r.code, 0);
  assert.equal(r.body.status, "demonstrated");

  // Trying an intent again marks the global one stale, and the next round rebuilds it.
  r = await cli(["demonstrate", "P-shipping-fee", "--intents", "I-01", ...ws]);
  writeFileSync(r.body.answer as string, JSON.stringify({ demonstrations: [demo("P-shipping-fee.I-01", "built")], tools: [] }));
  r = await cli(["demonstrate", "P-shipping-fee", "--intents", "I-01", ...ws]);
  assert.deepEqual((r.body.demonstrations as { intent: string | null; stale?: boolean }[]).find((d) => d.intent === null)?.stale, true);
  // The demonstrations file beside the proposal is not a proposal.
  r = await cli(["status", ...ws]);
  assert.deepEqual((r.body.proposals as { id: string }[]).map((p) => p.id), ["P-shipping-fee"]);
});

test("propose: each intent records its feature's sentence before and after, verbatim, under the proposal's hash (P-024, D5)", async () => {
  const features = await appliedP1();
  const before = features[0]!.description;
  const base = { id: "P-002", prose: "Orders of 150 or more ship free.", submittedBy: "ana", features, policy };
  const after = "Orders of 150 or more and members ship free; every other order pays 15.";
  const intent = { slug: "x", name: "x", description: "x", change: "modify" as const, feature: "charge-shipping", provability: "formal" as const, beyondProofReason: "none", quote: "Orders of 150 or more ship free.", replaces: [] as { proof: string; reason: string }[] };
  const out = (i: object): ProposeOut => ({ name: "n", slug: "n", description: "", intents: [{ ...intent, ...i }], features: [{ slug: "charge-shipping", change: "modify", name: "Charge shipping", after }], decisions: [], notPromised: [] });
  const p = proposalFromExtraction(base, out({ sentenceBefore: before, sentenceAfter: after }));
  assert.deepEqual(p.intents[0]!.sentence, { before, after });
  const older = proposalFromExtraction(base, out({}));
  assert.equal(older.intents[0]!.sentence, undefined, "an answer without sentences reads as before");
  const approved = (x: Proposal) => approveProposal(reviewProposal(x, "ana").approveAll().done(), features).hash;
  assert.notEqual(approved(p), approved(older), "the hash covers the sentences");
  const problems = (i: object) => {
    try {
      proposalFromExtraction(base, out(i));
      return "";
    } catch (e) {
      return (e as ProposalError).problems.join();
    }
  };
  assert.match(problems({ sentenceBefore: "Members pay double.", sentenceAfter: after }), /sentenceBefore is not in F-charge-shipping's description/);
  assert.match(problems({ sentenceBefore: "", sentenceAfter: "Gold ships free." }), /sentenceAfter is not in F-charge-shipping's after/);
  assert.match(problems({ sentenceBefore: "", sentenceAfter: "" }), /both empty/);
});

// P-show-feature-renames-in-review: a modify keeps the feature's name unless it is renamed, and a rename is recorded.
const renameOut = (change: "add" | "modify" | "remove", name: string): ProposeOut => {
  const feature = change === "add" ? "new-checkout" : "checkout";
  return {
    name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
    intents: [{ slug: "the-change", name: "The change", description: "It changes.", change, feature, provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }],
    features: [{ slug: feature, change, name, after: change === "remove" ? "" : "What it does now." }],
  };
};
const checkout: Feature = { id: "F-checkout", slug: "checkout", name: "Check out", description: "What checkout does.", proofs: [], history: [] };
const renameExtract = (change: "add" | "modify" | "remove", name: string) =>
  proposalFromExtraction({ id: "P-001", prose: "Change the checkout.", submittedBy: "ana", features: [checkout], policy: { approvals: 1, submitterCanApprove: true } }, renameOut(change, name));

test("a modify with a different name records the previous one", () => {
  const c = renameExtract("modify", "Pay for the cart").features[0]!;
  assert.equal(c.name, "Pay for the cart");
  assert.equal(c.renamedFrom, "Check out");
  assert.equal(renameExtract("modify", "check out").features[0]!.renamedFrom, "Check out");
});

test("a modify with the same name, or only padded, is no rename and has no renamedFrom key", () => {
  for (const name of ["Check out", " Check out ", ""]) {
    const c = renameExtract("modify", name).features[0]!;
    assert.equal(c.name, "Check out");
    assert.equal("renamedFrom" in c, false);
  }
  assert.equal("renamedFrom" in renameExtract("add", "Pay for the cart").features[0]!, false);
  assert.equal("renamedFrom" in renameExtract("remove", "Pay for the cart").features[0]!, false);
});

test("rewriteAfter with a new name records the original; without a name or back to it, nothing", () => {
  const p = renameExtract("modify", "Check out");
  const renamed = reviewProposal(p, "ana").rewriteAfter("F-checkout", "New.", "Pay for the cart").done().features[0]!;
  assert.deepEqual([renamed.name, renamed.renamedFrom], ["Pay for the cart", "Check out"]);
  const plain = reviewProposal(p, "ana").rewriteAfter("F-checkout", "New.").done().features[0]!;
  assert.deepEqual([plain.name, "renamedFrom" in plain], ["Check out", false]);
  const back = reviewProposal(p, "ana").rewriteAfter("F-checkout", "New.", "Pay for the cart").rewriteAfter("F-checkout", "Newer.", "Check out").done().features[0]!;
  assert.deepEqual([back.name, "renamedFrom" in back], ["Check out", false]);
});
