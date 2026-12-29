import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { SetupError, type Env } from "../src/index.js";
import { checkProof, ProofError } from "../src/workspace.js";

const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("../../test/app-test.fixture.json", import.meta.url)), "utf8"));
const root = mkdtempSync(join(tmpdir(), "lastro-app-"));
after(() => rmSync(root, { recursive: true, force: true }));
for (const [f, text] of Object.entries<string>(fixture.files)) {
  mkdirSync(dirname(join(root, f)), { recursive: true });
  writeFileSync(join(root, f), text);
}
const state = () => (readdirSync(root, { recursive: true }) as string[]).sort().map((f) => [f, statSync(join(root, f)).isFile() ? readFileSync(join(root, f), "utf8") : ""]);

const code = (kind: string) => (x: Env) => {
  if (kind === "setup") throw new SetupError("no database");
  return { y: 2 * (x.x as number) + (kind === "bug" && x.x === 3 ? 1 : 0) };
};

test("a proof or a feature is checked in a test: it passes only when proved or evidenced, and no file changes", async () => {
  const before = state();
  const seen = [];
  for (const { asks, result, id, code: kind } of fixture.checks) {
    const why = await checkProof(id, code(kind), { dir: join(root, ".lastro") }).then(() => "", (e: Error) => e.message);
    seen.push({ asks, result, passes: why === "", counterexample: why.includes('counterexample: for {"x":3} the code returned {"y":7}'), reason: why !== "", filesChanged: JSON.stringify(state()) !== JSON.stringify(before) });
    assert.equal(why === "", asks !== "unknown" && ["proved", "evidenced"].includes(result), `${id} ${kind}: ${why}`);
  }
  if (process.env.LASTRO_OBSERVE) writeFileSync(process.env.LASTRO_OBSERVE, JSON.stringify(seen));
  await assert.rejects(checkProof("P-nope.F-double", code("right"), { dir: join(root, ".lastro") }), /P-nope\.F-double is not a proof of this workspace/);
  await assert.rejects(checkProof("F-double", code("setup"), { dir: join(root, ".lastro") }), (e) => e instanceof ProofError && /not-run[^]*no database/.test(e.message));
});

test("the cases of the application's own tests are inputs of a proof", async () => {
  const dir = join(root, ".lastro");
  const [r] = await checkProof("P-twice.F-wide", code("right"), { dir, cases: [{ x: 1 }, { x: 2 }], onlyCases: true });
  assert.equal(r!.verdict, "evidenced");
  assert.match(r!.note!, /checked only on the 2 test cases given/);
  await assert.rejects(checkProof("F-wide", code("bug"), { dir, cases: [{ x: 3 }] }), /violated/);
  await assert.rejects(checkProof("F-wide", code("right"), { dir, cases: [{ x: 1 }, { x: -1 }] }), /test case 2 does not fit the model wide: x is outside its domain/);
});
