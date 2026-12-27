// What Lastro versions and where (P-026): docs/ at the root holds the features (a folder each, with the map
// index.json), the proposals' text, the models and the demonstration guides; .lastro/ keeps only config.json in git
// and each machine's work in progress out of it. Each export takes a model's inputs (docs/models/M-docs_*.json and
// M-repo_docs.json) and runs the real CLI or workspace (dist/, so build it first with `npm run build -w lastro`) on a
// throwaway repository, or reads this repository's own docs/.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { GENERATED_MARK } from "../dist/src/proposal-doc.js";
import { knownFeatureFields } from "../dist/test/feature-file.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const CLI = join(ROOT, "sdks", "typescript", "dist", "src", "cli.js");
const TOY = { name: "toy", inputs: { x: { type: "bool" } }, outputs: { y: { type: "bool" } } };
const ensuresY = { op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] };
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const KINDS = ["ui", "flow", "data", "logic", "lifecycle", "integration", "api", "command", "tests"];

// Runs f(root) on a throwaway git repository and deletes it once f is done (f may be async).
function withRepo(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-docs-"));
  const clean = () => rmSync(root, { recursive: true, force: true });
  let out;
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    out = f(root);
  } catch (e) {
    clean();
    throw e;
  }
  if (out && typeof out.then === "function") return out.finally(clean);
  clean();
  return out;
}
const cli = (root, ...args) => JSON.parse(execFileSync(process.execPath, [CLI, ...args, "--dir", join(root, ".lastro")], { cwd: root, encoding: "utf8" }));
// Whether git keeps a path out of the repository (`git check-ignore` exits 0 for an ignored path).
const ignored = (root, path) => {
  try {
    execFileSync("git", ["check-ignore", "-q", "--no-index", path], { cwd: root });
    return true;
  } catch {
    return false;
  }
};

// P-026 I-01, I-09, I-15: `lastro init` creates docs/ (an empty feature map, proposals/, models/, demonstrations/) and
// adds to .gitignore everything in .lastro/ but config.json, keeping the lines a .gitignore already had and adding its
// own only once, however many times it runs.
export function docsInit({ gitignore }) {
  return withRepo((root) => {
    if (gitignore !== "none") writeFileSync(join(root, ".gitignore"), "node_modules/\n");
    cli(root, "init");
    if (gitignore === "twice") cli(root, "init");
    const text = readFileSync(join(root, ".gitignore"), "utf8");
    const lines = text.split(/\r?\n/);
    const docs = join(root, "docs");
    return {
      docs: existsSync(join(docs, "features", "index.json")) && ["proposals", "models", "demonstrations"].every((d) => existsSync(join(docs, d))),
      configTracked: existsSync(join(root, ".lastro", "config.json")) && !ignored(root, ".lastro/config.json"),
      workIgnored: [".lastro/proposals/P-x.json", ".lastro/proposals/P-x.runs.jsonl", ".lastro/docs/P-x/F-y/I-01/after/ui.png", ".lastro/llm/extract-1.answer.json"].every((p) => ignored(root, p)),
      docsTracked: !ignored(root, "docs/features/index.json") && !ignored(root, "docs/proposals/P-x.md"),
      keptLines: gitignore === "none" || lines.includes("node_modules/"),
      once: lines.filter((l) => l === ".lastro/*").length === 1 && lines.filter((l) => l === "!.lastro/config.json").length === 1,
    };
  });
}

// P-026 I-06: the models are one file each, docs/models/M-<name>.json, and config.json keeps none: writing the
// config with models writes their files, and the workspace reads them back from there.
export function docsModels({ models }) {
  return withRepo((root) => {
    const ws = openWorkspace(join(root, ".lastro"));
    const named = Object.fromEntries(["alpha", "beta"].slice(0, models).map((n) => [n, { ...TOY, name: n }]));
    ws.writeConfig({ models: named, subjects: {}, review: { approvals: 1, submitterCanApprove: true } });
    const dir = join(root, "docs", "models");
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^M-.+\.json$/.test(f)) : [];
    return {
      files: files.length,
      named: files.every((f) => readJson(join(dir, f)).name === f.slice(2, -5)),
      inConfig: "models" in readJson(join(root, ".lastro", "config.json")),
      read: Object.keys(ws.models()).length,
    };
  });
}

// P-026 I-07: docs/demonstrations/D-<kind>.md holds one guide per kind, saying how this repository demonstrates it;
// the workspace reads a guide by its kind, and a file not named D-<kind>.md is not a guide.
export function docsGuides({ kind, named }) {
  return withRepo((root) => {
    const ws = openWorkspace(join(root, ".lastro"));
    cli(root, "init");
    writeFileSync(join(root, "docs", "demonstrations", named ? `D-${kind}.md` : `${kind}.md`), `How we demonstrate ${kind}.\n`);
    const guides = ws.guides();
    return { found: guides[kind] === `How we demonstrate ${kind}.\n`, count: Object.keys(guides).length };
  });
}

// An approved, proved proposal P-change (one intent that adds coupons or modifies checkout, with the proof
// P-new.F-<slug> passed and, with demonstrations, an after demonstration of the feature on disk), the way `lastro
// propose`, `review`, `derive`, `demonstrate` and `prove` leave it in .lastro/proposals/.
function provedProposal(ws, change, demonstrations) {
  ws.writeFeature({ id: "F-checkout", slug: "checkout", name: "Checkout", description: "The checkout.", proofs: [], history: [] });
  const slug = change === "add" ? "coupons" : "checkout";
  const out = {
    name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
    intents: [{ slug: "the-change", name: "The change", description: "It changes.", change, feature: slug, provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [], views: [] }],
    features: [{ slug, change, name: slug === "coupons" ? "Coupons" : "Checkout", after: "AFTER-TEXT of the feature." }],
  };
  const before = ws.features();
  let p = Lastro.proposalFromExtraction({ prose: "Change the checkout.", submittedBy: "ana", features: before, policy: { approvals: 1, submitterCanApprove: true } }, out);
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), before);
  const target = p.features[0].feature;
  p.proofs = [{ id: `P-new.${target}`, slug: "new", name: "New", description: "It holds.", feature: target, intent: p.intents[0].id, model: "toy", subject: "toy", check: { kind: "clause", ensures: ensuresY, assumptions: [] }, status: "passed" }];
  p.lastRun = { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
  if (demonstrations) {
    const path = `docs/${p.id}/${target}/I-01/after/examples-toy.json`;
    mkdirSync(join(ws.dir, path, ".."), { recursive: true });
    writeFileSync(join(ws.dir, path), "[]\n");
    p.snapshots = [{ intent: p.intents[0].id, feature: target, kind: "examples", side: "after", path, sha256: "0" }];
  }
  ws.writeProposal(p);
  return { p, target };
}

// P-026 I-02, I-03, I-04, I-05, I-08, I-09, I-11, I-12: `lastro apply` writes the feature as
// docs/features/<slug>/F-<slug>.json, lists it in the map index.json with its surfaces and dependencies, writes the
// proof as proofs/P-<proof-slug>.F-<slug>.json, copies the after demonstrations into the feature's demonstrations/,
// and writes into docs/proposals/P-<slug>.md the ids of what it changed and produced, never the feature's text; the
// proposal's record stays in .lastro/proposals/, out of docs/.
export function docsApply({ change, demonstrations }) {
  return withRepo((root) => {
    cli(root, "init");
    const ws = openWorkspace(join(root, ".lastro"));
    ws.writeConfig({ models: { toy: TOY }, subjects: {}, review: { approvals: 1, submitterCanApprove: true } });
    const { p, target } = provedProposal(ws, change, demonstrations);
    cli(root, "apply", p.id);
    const slug = target.slice(2);
    const folder = join(root, "docs", "features", slug);
    const feature = existsSync(join(folder, `F-${slug}.json`)) ? readJson(join(folder, `F-${slug}.json`)) : undefined;
    const entry = readJson(join(root, "docs", "features", "index.json")).features?.find((x) => x.id === target);
    const md = existsSync(join(root, "docs", "proposals", `${p.id}.md`)) ? readFileSync(join(root, "docs", "proposals", `${p.id}.md`), "utf8") : "";
    const applied = md.slice(md.indexOf("## Applied"));
    const demos = join(folder, "demonstrations");
    const jsonInDocs = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).length : 0);
    return {
      featureFile: !!feature && feature.id === target && feature.slug === slug && feature.description === "AFTER-TEXT of the feature.",
      indexed: !!entry && entry.slug === slug && Array.isArray(entry.surfaces) && Array.isArray(entry.dependsOn),
      proofFile: existsSync(join(folder, "proofs", `P-new.${target}.json`)),
      mdIds: md.includes("## Applied") && applied.includes(`\`${target}\``) && applied.includes(`\`P-new.${target}\``),
      mdCopiesFeature: md.includes("AFTER-TEXT"),
      recordOutOfDocs: existsSync(join(root, ".lastro", "proposals", `${p.id}.json`)) && jsonInDocs(join(root, "docs", "proposals")) === 0,
      demonstrations: existsSync(demos) ? readdirSync(demos).length : 0,
    };
  });
}

// P-026 I-08, I-13: `lastro derive --features` takes a feature by its slug (or id) and names each derived proof by
// its slug and the feature's, P-<proof-slug>.F-<feature-slug>, in the feature's proofs/ folder: no number.
export function docsDerive({ by, proofSlug }) {
  return withRepo((root) => {
    const ws = openWorkspace(join(root, ".lastro"));
    ws.writeConfig({ models: { toy: TOY }, subjects: {}, review: { approvals: 1, submitterCanApprove: true } });
    ws.writeFeature({ id: "F-checkout", slug: "checkout", name: "Checkout", description: "The checkout.", proofs: [], history: [] });
    const targets = Lastro.featureTargets(ws.features(), [by === "slug" ? "checkout" : "F-checkout"]);
    const answer = { proofs: [{ feature: "F-checkout", slug: proofSlug, name: "It holds", description: "It holds.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify(ensuresY), assumptions: [], inputJson: "", expect: "" }], unprovable: [] };
    const d = Lastro.proofsFromFeatures(ws.features(), targets.map((u) => u.id), { models: { toy: TOY }, subjects: ["toy"] }, answer);
    for (const u of d.features) ws.writeFeature(u);
    const dir = join(root, "docs", "features", "checkout", "proofs");
    const files = existsSync(dir) ? readdirSync(dir) : [];
    return { named: files.length === 1 && files[0] === `P-${proofSlug}.F-checkout.json`, numbered: files.some((f) => /PF-\d|F-\d{3}/.test(f)) };
  });
}

// P-aceitar-idioma-nas-features-do-repositorio I-01: the rule the test of this repository's docs/ applies to each F-<slug>.json.
export function featureFileFields({ file }) {
  const feature = { id: "F-x", slug: "x", name: "X", description: "X.", history: [] };
  if (file === "with-language") feature.language = "pt-BR";
  if (file === "unknown-field") feature.surfaces = [];
  if (file === "missing-field") delete feature.description;
  return { accepted: knownFeatureFields(feature) };
}

// P-026 I-01, I-04, I-05, I-06, I-08, I-10: this repository's own docs/, migrated once. tracked: of the framework's
// files, git keeps only docs/ and, in .lastro/, config.json (and the plugin's switch plugin.json); index: the map has
// exactly one entry per feature folder, with surfaces and dependsOn naming existing features; proposals: docs/proposals
// holds Markdown only, and each one Lastro wrote is P-<slug>.md; models: one M-<name>.json per model and none in
// config.json; ids: no feature, proof or proposal id in docs/ is a number any more.
export function repoDocs({ part }) {
  const docs = join(ROOT, "docs");
  const features = join(docs, "features");
  const folders = readdirSync(features).filter((d) => d !== "index.json");
  switch (part) {
    case "tracked": {
      const files = execFileSync("git", ["ls-files", ".lastro"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
      return { holds: files.length > 0 && files.every((f) => f === ".lastro/config.json" || f === ".lastro/plugin.json") };
    }
    case "index": {
      const map = readJson(join(features, "index.json")).features ?? [];
      const ids = new Set(map.map((x) => x.id));
      return {
        holds:
          map.length === folders.length &&
          folders.every((d) => map.some((x) => x.id === `F-${d}` && x.slug === d)) &&
          map.every((x) => Array.isArray(x.surfaces) && Array.isArray(x.dependsOn) && x.dependsOn.every((id) => ids.has(id))),
      };
    }
    case "proposals": {
      const dir = join(docs, "proposals");
      const files = readdirSync(dir);
      const written = files.filter((f) => readFileSync(join(dir, f), "utf8").includes(GENERATED_MARK));
      return { holds: files.every((f) => f.endsWith(".md")) && written.length > 0 && written.every((f) => /^P-[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(f)) };
    }
    case "models": {
      const dir = join(docs, "models");
      const files = readdirSync(dir);
      return { holds: files.length > 0 && files.every((f) => /^M-.+\.json$/.test(f) && readJson(join(dir, f)).name === f.slice(2, -5)) && !("models" in readJson(join(ROOT, ".lastro", "config.json"))) };
    }
    case "ids": {
      // Every string in the map, the features and their proofs, but the history of what a proof replaced: those few
      // pointers name proofs replaced before the move, which exist in no file and so have no slug to be named by.
      const numbered = /^(F-\d{3}|P-\d{3}(\.[A-Z]+-\d+)?|[A-Z]-\d{3}\.PF-\d+)$/;
      const bad = (v, key) =>
        key === "replaces" ? false : typeof v === "string" ? numbered.test(v) : Array.isArray(v) ? v.some((x) => bad(x, key)) : v && typeof v === "object" ? Object.entries(v).some(([k, x]) => bad(x, k)) : false;
      const files = [join(features, "index.json")];
      for (const d of folders) {
        files.push(join(features, d, `F-${d}.json`));
        const pdir = join(features, d, "proofs");
        if (existsSync(pdir)) for (const f of readdirSync(pdir)) files.push(join(pdir, f));
      }
      return { holds: files.every((f) => !bad(readJson(f))) };
    }
  }
}

