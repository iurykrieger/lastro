// The notation page's examples, rendered through the real TypeScript SDK (the Go and .NET SDKs render the same text:
// their cross-check tests compare it). Needs the TS SDK built (`npm run build -w lastro`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sdk = join(here, "..", "..", "..", "sdks", "typescript", "dist", "src", "index.js");

test("the notation page shows what renderProof prints", { skip: !existsSync(sdk) && "build the TS SDK first: npm run build -w lastro" }, async () => {
  const { renderProof } = await import(pathToFileURL(sdk).href);
  const N = await import("../src/content/notation.ts");
  assert.equal(renderProof(N.REGIONAL_PROOF, N.LABELED_MODEL).text, N.REGIONAL_TEXT);
  const { because, ...plain } = N.REGIONAL_PROOF;
  assert.equal(because.length, 3);
  assert.equal(renderProof(plain, { ...N.LABELED_MODEL, inputs: { ...N.LABELED_MODEL.inputs, subtotal: { type: "int", min: 0, max: 200 } }, outputs: { fee: { type: "int", min: 0, max: 25 } } }).text, N.REGIONAL_PLAIN);
  for (const q of because) assert.ok(N.REGIONAL_INTENT.includes(q), `"${q}" is quoted from the intent`);
  assert.deepEqual(renderProof(N.REGIONAL_PROOF, N.LABELED_MODEL).lines.map((l) => l.line), [4, 6, 9]);
  assert.equal(renderProof(N.SCENARIO_PROOF).text, N.SCENARIO_TEXT);
  assert.equal(renderProof(N.MACHINE_PROOF).text, N.MACHINE_TEXT);
  assert.equal(renderProof(N.DRIVEN_PROOF).text, N.DRIVEN_TEXT);
  assert.equal(renderProof(N.PROPERTY_PROOF).text, N.PROPERTY_TEXT);
});
