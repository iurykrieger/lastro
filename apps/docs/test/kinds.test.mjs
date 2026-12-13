// Runs apps/docs/examples/shipping/kinds.ts through the real SDK, so the intent kinds the docs show stay true.
// Needs the TypeScript SDK built (`npm run build -w lastro`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const example = join(here, "..", "examples", "shipping");
const cli = join(here, "..", "..", "..", "sdks", "typescript", "dist", "src", "cli.js");

test("the intent kinds example requires and hands over what the docs show", { skip: !existsSync(cli) && "build the TS SDK first: npm run build -w lastro" }, async () => {
  const { KINDS } = await import("../src/content/kinds.ts");
  const { requiredFor, guidesFor } = await import("../examples/shipping/kinds.ts");
  const { DEFAULT_POLICY, proposalFromExtraction, reviewProposal } = await import("lastro");
  assert.deepEqual(requiredFor(["ui", "logic", "tests", "command"]), KINDS.required);
  const answer = JSON.parse(readFileSync(join(example, "answers", "propose.json"), "utf8"));
  answer.intents[0].kinds = ["logic"];
  answer.intents[3].kinds = ["ui"];
  const prose = readFileSync(join(example, "prose.md"), "utf8");
  const p = reviewProposal(proposalFromExtraction({ id: "P-001", prose, submittedBy: "ana", features: [], policy: DEFAULT_POLICY }, answer), "ana").answer("D1", 1).approveAll().done();
  const guides = { "docs/demonstrations/D-examples.md": "# Examples\nA table of inputs and fees." };
  assert.deepEqual(guidesFor(p, (path) => guides[path]), KINDS.guides);
});
