// P-review-from-the-chat: the proposal as a document, and a review answered in the chat. Every case the proofs cover runs in
// sdks/typescript/subjects/share.mjs; here, the phrases as people write them, and the edges.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approveProposal, approvesEverything, isProposalApproved, carryProposalReview, citesItem, proposalFromExtraction, reviewProposal, recordChatAnswer, type ProofEntry, type ProposeOut } from "../src/index.js";
import { findBrowser, openWorkspace, recordDocument, shareBase, shareDocument } from "../src/workspace.js";

// Read by the Go and .NET tests too.
const phrases = JSON.parse(readFileSync(new URL("../../test/phrases.fixture.json", import.meta.url), "utf8")) as Record<"everything" | "notEverything" | "citesI01" | "doesNotCiteI01", string[]>;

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
  for (const yes of phrases.everything) assert.ok(approvesEverything(yes), yes);
  for (const no of phrases.notEverything) assert.ok(!approvesEverything(no), no);
});

test("chat: a phrase cites an intent by its id, in any common form, or by its whole name", () => {
  const p = propose([A, B]);
  for (const yes of phrases.citesI01) assert.ok(citesItem(p, yes, "I-01"), yes);
  for (const no of phrases.doesNotCiteI01) assert.ok(!citesItem(p, no, "I-01"), no);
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

test("share: the document's address is kept outside the reviewed core, and must be an http(s) address", () => {
  const p = propose([A]);
  const q = recordDocument(p, "https://docs.example.test/d/1");
  assert.deepEqual(q.document, { url: "https://docs.example.test/d/1" });
  const hash = approveProposal(reviewProposal(p, "ana").approve("I-01").done(), []).hash;
  assert.ok(isProposalApproved({ ...q, intents: reviewProposal(p, "ana").approve("I-01").done().intents, hash }));
  assert.throws(() => recordDocument(p, "d/1"), /not an http/);
  assert.throws(() => recordDocument(p, "file:///c:/x"), /not an http/);
});

test("share: a <P> in the proposal's text stays text in the document, and each proof has the mark of its result", async () => {
  const root = mkdtempSync(join(tmpdir(), "lastro-share-"));
  try {
    const ws = openWorkspace(join(root, ".lastro"));
    const p = propose([["share", "Run share <P> or `share <P>`"]]);
    const proof = (name: string, status: ProofEntry["status"], verdict?: ProofEntry["verdict"]) => ({ id: name, slug: name, name, description: "", intent: p.intents[0]!.id, feature: "F-charge", model: "m", subject: "m", check: {}, status, ...(verdict ? { verdict } : {}) }) as unknown as ProofEntry;
    p.proofs = [proof("a", "passed", "proved"), proof("b", "failed", "violated"), proof("c", "failed", "not-run"), proof("d", "pending")];
    const { document, note } = shareDocument(ws, p, shareBase("http://127.0.0.1:5170/", ""), "no <display>");
    const text = readFileSync(join(root, document), "utf8");
    assert.match(text, /^### \[I-01 · Run share &lt;P> or `share <P>`\]\(/m);
    assert.ok(text.includes("- ✅ a\n- ❌ b\n- ⚠️ c (did not run on this machine)\n- ⚠️ d (waiting for a run)\n"));
    assert.match(text, /^> Images missing: no &lt;display>$/m);
    assert.equal(note, "Images missing: no <display>");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("share: LASTRO_CHROME names the browser, or none", () => {
  const saved = process.env.LASTRO_CHROME;
  const named = (path: string) => ((process.env.LASTRO_CHROME = path), findBrowser());
  try {
    assert.equal(named("none"), undefined);
    assert.equal(named(process.execPath), process.execPath);
    assert.equal(named("/no/such/browser"), undefined);
  } finally {
    if (saved === undefined) delete process.env.LASTRO_CHROME;
    else process.env.LASTRO_CHROME = saved;
  }
});
