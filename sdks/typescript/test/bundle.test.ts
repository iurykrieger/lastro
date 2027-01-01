import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as cli } from "../src/cli.js";
import { isProposalApproved, ProposalError, type Proposal } from "../src/proposal.js";
import { sha256Hex } from "../src/sha256.js";
import { buildBundle, bundleHash, bundleText, checkBundle, fromBase64, toBase64, type ProposalBundle } from "../src/bundle.js";

// The fixture every SDK checks: a proposal's files and the bundle the TS SDK makes of them (test/bundle.fixture.json).
const FIXTURE = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "test", "bundle.fixture.json"), "utf8")) as { files: { path: string; base64: string }[]; bundle: string; old: string };
const files = () => FIXTURE.files.map((f) => ({ path: f.path, bytes: Buffer.from(f.base64, "base64") }));
const record = (): Proposal => JSON.parse(Buffer.from(FIXTURE.files[0]!.base64, "base64").toString("utf8")) as Proposal;
const refusal = (f: () => unknown): string[] => {
  try {
    f();
  } catch (e) {
    if (e instanceof ProposalError) return e.problems;
    throw e;
  }
  return [];
};

test("base64 round-trips every byte, CRLF included", () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"));
  assert.deepEqual([...fromBase64(toBase64(bytes))], [...bytes]);
  assert.deepEqual([...fromBase64(toBase64(Buffer.from("a\r\nb")))], [...Buffer.from("a\r\nb")]);
});

test("a bundle is the fixture's bytes, whatever order the files come in", () => {
  assert.equal(bundleText(buildBundle(record(), files())), FIXTURE.bundle);
  assert.equal(bundleText(buildBundle(record(), files().reverse())), FIXTURE.bundle);
});

test("export refuses a missing or altered snapshot, naming it", () => {
  const snap = files()[2]!.path;
  assert.match(refusal(() => buildBundle(record(), files().filter((f) => f.path !== snap))).join(), new RegExp(snap));
  assert.match(refusal(() => buildBundle(record(), files().map((f) => (f.path === snap ? { ...f, bytes: Buffer.from("{}") } : f)))).join(), /does not match/);
});

test("import checks every problem at once and accepts the fixture", () => {
  const b = JSON.parse(FIXTURE.bundle) as ProposalBundle;
  assert.equal(checkBundle(b, []).files.length, 3);
  const bad = structuredClone(b);
  const at = (x: ProposalBundle, end: string) => x.files.find((f) => f.path.endsWith(end))!;
  at(bad, "examples-fee.json").path = "docs/../x.json";
  at(bad, ".runs.jsonl").base64 = toBase64(Buffer.from("tampered"));
  bad.sha256 = bundleHash(bad);
  const feature = { slug: "fee", name: "Fee", description: "Shipping costs 10.", proofs: [], history: [] };
  const problems = refusal(() => checkBundle(bad, [feature], { ...record(), name: "other" }));
  assert.equal(problems.length, 4, problems.join("\n"));
  assert.equal(refusal(() => checkBundle({ ...b, sha256: "0".repeat(64) }, [])).length, 1);
  const forged = structuredClone(b);
  const rec = { ...record(), hash: "sha256:" + "0".repeat(64) };
  const bytes = Buffer.from(JSON.stringify(rec));
  Object.assign(at(forged, "ship.json"), { sha256: sha256Hex(bytes), base64: toBase64(bytes) });
  forged.sha256 = bundleHash(forged);
  assert.match(refusal(() => checkBundle(forged, [])).join(), /approval/);
  assert.equal(checkBundle(b, [], { ...record(), name: "other" }, true).proposal.name, record().name);
});

test("lastro export and import carry a proposal to another workspace", async () => {
  const from = join(mkdtempSync(join(tmpdir(), "lastro-bundle-")), ".lastro");
  const to = join(mkdtempSync(join(tmpdir(), "lastro-bundle-")), ".lastro");
  await cli(["init", "--dir", from]);
  await cli(["init", "--dir", to]);
  for (const f of files()) {
    mkdirSync(join(from, f.path, ".."), { recursive: true });
    writeFileSync(join(from, f.path), f.bytes);
  }
  const out = join(from, "..", "ship.lastro-bundle.json");
  const exported = await cli(["export", "ship", "--dir", from, "--out", out]);
  assert.equal(exported.code, 0, JSON.stringify(exported.body));
  assert.equal(readFileSync(out, "utf8"), FIXTURE.bundle);
  const imported = await cli(["import", out, "--dir", to]);
  assert.equal(imported.code, 0, JSON.stringify(imported.body));
  for (const f of files()) assert.deepEqual(readFileSync(join(to, f.path)), f.bytes);
  assert.ok(existsSync(join(to, "..", "docs", "proposals", "ship.md")));
  assert.equal((await cli(["status", "ship", "--dir", to])).body.proposal && true, true);
  assert.equal((await cli(["import", join(to, "nope.json"), "--dir", to])).code, 2);
});

test("a bundle exported before ids had numbers imports as it is written now, still approved and without its receipt", () => {
  const b = JSON.parse(FIXTURE.old) as ProposalBundle;
  const receipt = Buffer.from("# Receipt");
  b.files.push({ path: `proposals/${b.proposal}.receipt.md`, sha256: sha256Hex(receipt), base64: toBase64(receipt) });
  b.sha256 = bundleHash(b);
  const { proposal, files: read } = checkBundle(b, []);
  assert.deepEqual(read.map((f) => f.path).sort(), ["docs/P-ship/F-fee/I-01/before/examples-fee.json", "proposals/ship.json", "proposals/ship.runs.jsonl"]);
  assert.ok(isProposalApproved(proposal));
  assert.deepEqual([proposal.id, proposal.slug, proposal.hash], [undefined, "ship", record().hash]);
});
