// Carrying a proposal between machines (P-carry-proposal-between-machines) as subjects Lastro can prove: each export
// takes a model's inputs (docs/models/M-bundle_*.json), builds a workspace in a temporary folder and runs the real
// `lastro export` and `lastro import` through the CLI's main (dist/, so build it first with `npm run build -w lastro`).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { sha256Hex } from "../dist/src/sha256.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ID = "P-ship";
const SNAP = `docs/${ID}/F-fee/I-01/before/examples-fee.json`;

/** An approved proposal (or an open one) with a snapshot, a last run, its logs and receipt, in `<repo>/.lastro`. */
async function source(approval = "approved", snapshot = "ok") {
  const repo = mkdtempSync(join(tmpdir(), "lastro-bundle-"));
  const dir = join(repo, ".lastro");
  await main(["init", "--dir", dir]);
  const out = {
    name: "Ship", slug: "ship", description: "Free shipping.", decisions: [], notPromised: [],
    intents: [{ slug: "free", name: "Free", description: "Orders over 100 ship free.", change: "add", feature: "fee", provability: "formal", beyondProofReason: "none", quote: "Orders over 100 ship free.", replaces: [] }],
    features: [{ slug: "fee", change: "add", name: "Fee", after: "Orders over 100 ship free." }],
  };
  let p = Lastro.proposalFromExtraction({ id: ID, prose: "Orders over 100 ship free.", submittedBy: "ana", features: [], policy: { approvals: 1, submitterCanApprove: true } }, out);
  if (approval !== "open") p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), []);
  if (approval === "forged") p = { ...p, hash: "sha256:" + "0".repeat(64) };
  const bytes = Buffer.from('{\r\n  "fee": 0\r\n}\r\n');
  p = { ...p, snapshots: [{ side: "before", kind: "examples", feature: "F-fee", intent: `${ID}.I-01`, path: SNAP, sha256: sha256Hex(bytes) }], lastRun: { ok: false, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] } };
  const put = (rel, content) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  put(`proposals/${ID}.json`, JSON.stringify(p, null, 2) + "\n");
  put(`proposals/${ID}.runs.jsonl`, JSON.stringify({ run: 1, at: "2026-12-13T00:00:00.000Z", ok: false }) + "\n");
  put(`proposals/${ID}.stages.jsonl`, JSON.stringify({ stage: "proposed", at: "2026-12-13T00:00:00.000Z" }) + "\n");
  put(`proposals/${ID}.receipt.md`, "# Receipt\n");
  if (snapshot === "ok") put(SNAP, bytes);
  if (snapshot === "altered") put(SNAP, Buffer.from("{}"));
  return { repo, dir, p };
}

/** Every file under a folder, path → bytes as text, to compare before and after. */
function tree(root) {
  const out = {};
  const walk = (rel) => {
    for (const name of readdirSync(join(root, rel))) {
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(join(root, r)).isDirectory()) walk(r);
      else out[r] = readFileSync(join(root, r)).toString("base64");
    }
  };
  walk("");
  return JSON.stringify(out, Object.keys(out).sort());
}

const cleanup = (...dirs) => dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));

export async function bundleExport({ snapshot, stray }) {
  const { repo, dir, p } = await source("approved", snapshot);
  const target = mkdtempSync(join(tmpdir(), "lastro-bundle-to-"));
  try {
    if (stray === "llm") {
      mkdirSync(join(dir, "llm"), { recursive: true });
      writeFileSync(join(dir, "llm", "extract-1.request.json"), "{}");
    }
    if (stray === "docs") {
      mkdirSync(join(dir, "docs", "P-other"), { recursive: true });
      writeFileSync(join(dir, "docs", "P-other", "x.json"), "{}");
      mkdirSync(join(repo, "docs", "features", "fee"), { recursive: true });
      writeFileSync(join(repo, "docs", "proposals", "P-other.md"), "# Other\n");
    }
    const out1 = join(repo, "a.lastro-bundle.json");
    const r = await main(["export", ID, "--dir", dir, "--out", out1]);
    if (r.code !== 0) {
      const names = (r.body.problems ?? []).some((x) => x.includes(SNAP));
      return { refused: true, namesFile: names, hasRecord: false, hasRuns: false, hasStages: false, hasReceipt: false, hasSnapshots: false, leaks: false, lastRunKept: false, deterministic: false };
    }
    const text = readFileSync(out1, "utf8");
    const b = JSON.parse(text);
    const has = (path) => b.files.some((f) => f.path === path);
    const leaks = b.files.some((f) => !Lastro.proposalFileOf(ID, f.path) || f.path.startsWith("llm/") || f.path === "config.json");
    // Exported again, and bundled from the files in reverse order: the same bytes.
    const out2 = join(repo, "b.lastro-bundle.json");
    await main(["export", ID, "--dir", dir, "--out", out2]);
    const files = b.files.map((f) => ({ path: f.path, bytes: Lastro.fromBase64(f.base64) })).reverse();
    const deterministic = readFileSync(out2, "utf8") === text && Lastro.bundleText(Lastro.buildBundle(p, files)) === text;
    // Imported on a fresh machine: the last run and the run log are the same.
    const to = join(target, ".lastro");
    await main(["init", "--dir", to]);
    const imported = await main(["import", out1, "--dir", to]);
    const back = imported.code === 0 ? JSON.parse(readFileSync(join(to, "proposals", `${ID}.json`), "utf8")) : undefined;
    const lastRunKept = !!back && JSON.stringify(back.lastRun) === JSON.stringify(p.lastRun) && readFileSync(join(to, "proposals", `${ID}.runs.jsonl`), "utf8") === readFileSync(join(dir, "proposals", `${ID}.runs.jsonl`), "utf8");
    return {
      refused: false, namesFile: false, hasRecord: has(`proposals/${ID}.json`), hasRuns: has(`proposals/${ID}.runs.jsonl`), hasStages: has(`proposals/${ID}.stages.jsonl`),
      hasReceipt: has(`proposals/${ID}.receipt.md`), hasSnapshots: has(SNAP), leaks, lastRunKept, deterministic,
    };
  } finally {
    cleanup(repo, target);
  }
}

const BAD_PATH = { dotdot: `docs/${ID}/../../escape.json`, absolute: "/tmp/escape.json", backslash: `docs\\${ID}\\x.json` };

export async function bundleImport({ tamper, path, approval, baseline, local, force }) {
  const src = await source(approval);
  const target = mkdtempSync(join(tmpdir(), "lastro-bundle-to-"));
  try {
    const clean = Lastro.buildBundle(src.p, readBundleFiles(src.dir));
    let b = structuredClone(clean);
    const snap = b.files.find((f) => f.path === SNAP);
    if (tamper === "file") snap.base64 = Lastro.toBase64(Buffer.from("[]"));
    if (path !== "safe") snap.path = BAD_PATH[path];
    if (tamper === "file" || path !== "safe") b.sha256 = Lastro.bundleHash(b);
    if (tamper === "bundle") b.sha256 = "0".repeat(64);
    const to = join(target, ".lastro");
    await main(["init", "--dir", to]);
    if (baseline === "changed") {
      mkdirSync(join(target, "docs", "features", "fee"), { recursive: true });
      writeFileSync(join(target, "docs", "features", "fee", "F-fee.json"), JSON.stringify({ id: "F-fee", slug: "fee", name: "Fee", description: "Shipping costs 10.", history: [] }));
    }
    const write = (name, bundle) => {
      const f = join(target, name);
      writeFileSync(f, Lastro.bundleText(bundle));
      return f;
    };
    if (local !== "none") {
      // The proposal is already here: the same, or with other content.
      const files = readBundleFiles(src.dir);
      for (const f of files) {
        mkdirSync(dirname(join(to, f.path)), { recursive: true });
        writeFileSync(join(to, f.path), f.bytes);
      }
      if (local === "different") writeFileSync(join(to, "proposals", `${ID}.json`), JSON.stringify({ ...src.p, name: "Ship (edited here)" }, null, 2) + "\n");
    }
    const file = write("in.lastro-bundle.json", b);
    const before = tree(target);
    const argv = ["import", file, "--dir", to, ...(force ? ["--force"] : [])];
    const r = await main(argv);
    const refused = r.code !== 0;
    const after = tree(target);
    let sameStage = false;
    let idempotent = false;
    if (!refused) {
      const back = JSON.parse(readFileSync(join(to, "proposals", `${ID}.json`), "utf8"));
      sameStage = back.status === src.p.status && JSON.stringify(Lastro.proposalStage(back)) === JSON.stringify(Lastro.proposalStage(src.p));
      const again = await main(argv);
      idempotent = again.code === 0 && tree(target) === after;
    }
    return { refused, problems: Math.min(9, (r.body.problems ?? []).length), untouched: !refused || after === before, sameStage, idempotent };
  } finally {
    cleanup(src.repo, target);
  }
}

function readBundleFiles(dir) {
  const out = [];
  for (const ext of [".json", ".runs.jsonl", ".stages.jsonl", ".receipt.md"]) {
    const f = join(dir, "proposals", `${ID}${ext}`);
    if (existsSync(f)) out.push({ path: `proposals/${ID}${ext}`, bytes: readFileSync(f) });
  }
  if (existsSync(join(dir, SNAP))) out.push({ path: SNAP, bytes: readFileSync(join(dir, SNAP)) });
  return out;
}

// The .NET interop tests and the Go cross-check export the same bundle as the TS SDK and import its bundle.
const parityRuns = new Map();
export function bundleParity({ sdk }) {
  if (!parityRuns.has(sdk)) {
    try {
      if (sdk === "go") execFileSync("go", ["test", "-count=1", "-run", "Bundle", "./..."], { cwd: join(ROOT, "sdks", "go"), stdio: "ignore" });
      else execFileSync("dotnet", ["test", join(ROOT, "sdks", "dotnet"), "--filter", "FullyQualifiedName~Bundle"], { stdio: "ignore", env: { ...process.env, LASTRO_REQUIRE_CROSSCHECK: "1" } });
      parityRuns.set(sdk, true);
    } catch {
      parityRuns.set(sdk, false);
    }
  }
  return { same: parityRuns.get(sdk) };
}

const CLI_SOURCE = { dotnet: join(ROOT, "sdks", "dotnet", "src", "Lastro.Cli", "Cli.cs"), go: join(ROOT, "sdks", "go", "cmd", "lastro-go", "main.go") };
export async function bundleCommands({ cli, command }) {
  if (cli === "typescript") {
    const r = await main([command, "--dir", join(tmpdir(), "lastro-no-workspace")]);
    return { known: !/unknown command/.test(String(r.body.error ?? "")) };
  }
  const text = existsSync(CLI_SOURCE[cli]) ? readFileSync(CLI_SOURCE[cli], "utf8") : "";
  return { known: text.includes(`case "${command}"`) };
}

const DOCS = {
  "cli-section": [join(ROOT, "apps", "docs", "src", "pages", "cli.tsx"), /<H2>Carry a proposal to another machine<\/H2>[\s\S]*lastro export[\s\S]*lastro import/],
  e2e: [join(ROOT, "apps", "docs", "e2e", "docs.spec.ts"), /test\("the CLI page explains carrying a proposal to another machine"/],
};
export function bundleDocs({ part }) {
  const [file, re] = DOCS[part];
  return { present: existsSync(file) && re.test(readFileSync(file, "utf8")) };
}
