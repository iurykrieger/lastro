// P-review-from-the-chat: the review as cards, and a review answered in the chat. Every case the proofs cover runs in
// sdks/typescript/subjects/share.mjs; here, the phrases as people write them, and the edges.
import { test } from "node:test";
import assert from "node:assert/strict";
import { approvesEverything, carryProposalReview, citesItem, proposalFromExtraction, reviewProposal, recordChatAnswer, type ProposeOut } from "../src/index.js";
import { shareBase } from "../src/share.js";
import { findBrowser } from "../src/ui/capture.js";

const intent = (slug: string, name: string) => ({ slug, name, description: `${name}.`, change: "add" as const, feature: "charge", provability: "formal" as const, beyondProofReason: "none" as const, quote: "Shipping.", replaces: [] });
const extraction = (names: [string, string][]): ProposeOut => ({
  name: "Shipping", slug: "shipping", description: "Shipping.",
  intents: names.map(([s, n]) => intent(s, n)),
  features: [{ slug: "charge", change: "add", name: "Charge", after: "It ships." }],
  decisions: [], notPromised: [],
});
const propose = (names: [string, string][]) => proposalFromExtraction({ id: "P-shipping", prose: "Shipping.", submittedBy: "ana", features: [], policy: { approvals: 1, submitterCanApprove: true } }, extraction(names));
const A: [string, string] = ["free-over-100", "Free over 100"];
const B: [string, string] = ["members-free", "Members ship free"];

test("chat: a phrase approves everything only when it says so, with no reservation and naming no id", () => {
  for (const yes of ["intents aprovados", "Aprovo tudo", "tudo aprovado!", "todas as intents aprovadas", "aprovo os intents", "approve all", "I approve everything", "All approved"]) assert.ok(approvesEverything(yes), yes);
  for (const no of ["ok", "ficou ótimo", "aprovado", "tudo certo", "não aprovo tudo", "aprovo tudo menos a I-02", "approve everything except I-02", "aprovo tudo, mas muda o nome", "aprovo a I-01", "don't approve everything", ""]) assert.ok(!approvesEverything(no), no);
});

test("chat: a phrase cites an intent by its id, in any common form, or by its whole name", () => {
  const p = propose([A, B]);
  for (const yes of ["aprovo a I-01", "i1 ok", "I-1", "intent 1", "a intent 01 está boa", "aprovo Free over 100"]) assert.ok(citesItem(p, yes, "I-01"), yes);
  for (const no of ["aprovo a I-02", "I-10", "aprovo 1", "free", "ok"]) assert.ok(!citesItem(p, no, "I-01"), no);
});

test("chat: the phrase stays with the action, outside the hash, and every cited intent is needed", () => {
  const p = propose([A, B]);
  const by = { by: "ana", at: "2026-01-01T00:00:00Z" };
  assert.throws(() => recordChatAnswer(p, { ...by, action: "approve", targets: ["I-01", "I-02"], phrase: "aprovo a I-01" }), /does not cite P-shipping\.I-02/);
  const q = recordChatAnswer(reviewProposal(p, "ana").approve("I-01").done(), { ...by, action: "approve", targets: ["I-01"], phrase: "aprovo a I-01" });
  assert.deepEqual(q.chatAnswers, [{ by: "ana", action: "approve", on: ["P-shipping.I-01"], phrase: "aprovo a I-01", at: by.at }]);
});

test("chat: an extraction keeps the phrase of an intent that kept its review, under its new id", () => {
  const p = recordChatAnswer(reviewProposal(propose([A, B]), "ana").approve("I-01").done(), { by: "ana", at: "", action: "approve", targets: ["I-01"], phrase: "aprovo a I-01" });
  assert.deepEqual(carryProposalReview(p, propose([B, A])).chatAnswers?.map((a) => a.on), [["P-shipping.I-02"]]);
  assert.equal(carryProposalReview(p, propose([B])).chatAnswers, undefined);
});

test("share: the outside address replaces the server's origin, and must be an http(s) address", () => {
  const local = "http://127.0.0.1:5170/w/main/";
  assert.deepEqual(shareBase(local, ""), { url: local, onlyThisComputer: true });
  assert.deepEqual(shareBase(local, "https://pc.example.test/lastro/"), { url: "https://pc.example.test/lastro/w/main/", onlyThisComputer: false });
  assert.throws(() => shareBase(local, "pc"), /not an address/);
  assert.throws(() => shareBase(local, "javascript:alert(1)"), /not an http/);
});

test("share: LASTRO_CHROME names the browser, or none", () => {
  assert.equal(findBrowser({ LASTRO_CHROME: "none" }), undefined);
  assert.equal(findBrowser({ LASTRO_CHROME: process.execPath }), process.execPath);
  assert.equal(findBrowser({ LASTRO_CHROME: "/no/such/browser" }), undefined);
  assert.equal(findBrowser({ PATH: "/no/such/folder" }, "linux"), undefined);
});
