// P-one-intent-per-decision: every input of the decision models, through the subjects, and what a reviewer takes off the list.
import assert from "node:assert/strict";
import { test } from "node:test";
import { affectsOf } from "../src/index.js";

const url = new URL("../../subjects/decisions.mjs", import.meta.url).href;
const s = await import(url);

test("an intent written before the list keeps its one feature and its hash", () => {
  for (const shape of ["old-answer", "old-proposal"]) assert.deepEqual(s.legacy({ shape }), { features: 1, sameHash: true });
});

test("an intent lists each feature once, and two intents never change the same sentence", () => {
  assert.deepEqual(s.extract({ features: 3, repeatsFeature: false, second: "none" }), { accepted: true, intents: 1, listed: 3, complete: true });
  assert.equal(s.extract({ features: 2, repeatsFeature: true, second: "none" }).accepted, false);
  assert.equal(s.extract({ features: 2, repeatsFeature: false, second: "same-sentence" }).accepted, false);
  assert.equal(s.extract({ features: 2, repeatsFeature: false, second: "other-sentence" }).accepted, true);
});

test("a feature taken off the list stays off when the same prose is extracted again", () => {
  const c = s.parityCase();
  assert.deepEqual(affectsOf(c.dropped.intents[0]).map((a) => a.feature), ["F-cart", "F-checkout"]);
  assert.deepEqual(c.dropped.features.map((f: { feature: string }) => f.feature), ["F-cart", "F-checkout"]);
  assert.equal(c.carried.intents[0].status, "amended");
  assert.deepEqual(affectsOf(c.carried.intents[0]).map((a) => a.feature), ["F-cart", "F-checkout"]);
  assert.deepEqual(c.carried.features.map((f: { feature: string }) => f.feature), ["F-cart", "F-checkout"]);
});

test("a changed list sends the intent back and keeps the one the reviewer approved", () => {
  const { more } = s.parityCase();
  assert.equal(more.intents[0].status, "proposed");
  assert.deepEqual(more.intents[0].previous.features, ["cart", "checkout"]);
});
