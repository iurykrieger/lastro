// Where proofs live and how they come from the established features (P-004, P-018), as subjects Lastro can prove: each
// export takes a model's inputs and runs the real SDK and workspace (dist/, so build it first with
// `npm run build -w lastro`) on a throwaway repository with its .lastro/ and docs/ folders (P-026). The models are in docs/models/.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { openWorkspace } from "../dist/src/workspace.js";

const TOY = { name: "toy", inputs: { x: { type: "bool" } }, outputs: { y: { type: "bool" } } };
const ensuresY = { op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] };
const proofOf = (id, feature, status = "passed", extra = {}) => ({
  id, slug: id.includes(".F-") ? id.slice(2, id.indexOf(".F-")) : id.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: id, description: `${id} holds`, feature,
  model: "toy", subject: "toy", check: { kind: "clause", ensures: ensuresY, assumptions: [] }, status, ...extra,
});
const feature = (id, slug, proofs = []) => ({ id, slug, name: slug, description: `What ${slug} does.`, proofs, history: [] });
const FIELDS = ["id", "slug", "name", "description", "model", "subject", "check", "status"];

// Runs f on a throwaway workspace and deletes it once f is done (f may be async).
function withWorkspace(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-subject-"));
  const clean = () => rmSync(root, { recursive: true, force: true });
  let out;
  try {
    const dir = join(root, ".lastro");
    mkdirSync(dir, { recursive: true });
    const ws = openWorkspace(dir);
    ws.writeConfig({ models: { toy: TOY }, subjects: {}, review: { approvals: 1, submitterCanApprove: true } });
    mkdirSync(ws.doc("features"), { recursive: true });
    out = f(ws, dir);
  } catch (e) {
    clean();
    throw e;
  }
  if (out && typeof out.then === "function") return out.finally(clean);
  clean();
  return out;
}
// The versioned features folder of a workspace: docs/features/ next to .lastro/.
const featuresOf = (dir) => join(dir, "..", "docs", "features");
// Every proof file under the feature folders, as <feature-folder>/proofs/<file>.
const proofDir = (dir) =>
  readdirSync(featuresOf(dir))
    .filter((d) => existsSync(join(featuresOf(dir), d, "proofs")))
    .flatMap((d) => readdirSync(join(featuresOf(dir), d, "proofs")).filter((f) => f.endsWith(".json")).map((f) => `${d}/proofs/${f}`));
const proofName = (x) => x.split("/").pop();
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

// P-004 I-02, I-05, P-018 I-01, I-02, I-07 and P-026 I-02, I-11: each feature is a folder docs/features/<slug>/ with
// F-<slug>.json and proofs/; a feature file in the old layout (legacy: a flat .lastro/features/<id>-<slug>.json carrying
// its proofs) has no reader any more.
export function proofFiles({ legacy, rewrite }) {
  return withWorkspace((ws, dir) => {
    const proof = proofOf("P-free.F-checkout", "F-checkout", "passed", { intent: "P-change.I-01", verdict: "proved", evidence: "formal" });
    const folder = join(featuresOf(dir), "checkout");
    const ucFile = legacy ? join(dir, "features", "F-001-checkout.json") : join(folder, "F-checkout.json");
    if (legacy) {
      mkdirSync(join(dir, "features"), { recursive: true });
      writeFileSync(ucFile, JSON.stringify({ ...feature("F-checkout", "checkout"), proofs: [proof] }));
    } else {
      // The shared layout, written by hand: any SDK that follows it is read the same way.
      mkdirSync(join(folder, "proofs"), { recursive: true });
      writeFileSync(ucFile, JSON.stringify({ id: "F-checkout", slug: "checkout", name: "checkout", description: "What checkout does.", history: [] }));
      const { feature: _f, ...stored } = proof;
      writeFileSync(join(folder, "proofs", `${proof.id}.json`), JSON.stringify(stored));
    }
    if (rewrite) for (const u of ws.features()) ws.writeFeature(u);
    const read = ws.features().find((u) => u.id === "F-checkout");
    const loaded = read ? read.proofs.filter((x) => x.id === proof.id && x.feature === "F-checkout").length : 0;
    const files = proofDir(dir);
    const first = files[0] ? readJson(join(featuresOf(dir), files[0])) : undefined;
    return {
      loaded,
      proofFiles: files.length,
      // Whether the feature file the workspace keeps carries a proofs list: after a write, the F-<slug>.json it wrote.
      embedded: rewrite ? existsSync(join(folder, "F-checkout.json")) && "proofs" in readJson(join(folder, "F-checkout.json")) : "proofs" in readJson(ucFile),
      fileComplete: !!first && FIELDS.every((k) => k in first),
    };
  });
}

// P-004 I-04: apply writes the new passing proof's file and deletes the superseded one's, as `lastro apply` does.
export function applyProofFiles({ supersede }) {
  return withWorkspace((ws, dir) => {
    ws.writeFeature(feature("F-checkout", "checkout", [proofOf("P-old.F-checkout", "F-checkout", "passed", { intent: "P-before.I-01" })]));
    const out = {
      name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
      intents: [{ slug: "the-change", name: "The change", description: "It changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: supersede ? [{ proof: "P-old.F-checkout", reason: "changed" }] : [] }],
      features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "The new checkout." }],
    };
    const before = ws.features();
    let p = Lastro.proposalFromExtraction({ prose: "Change the checkout.", submittedBy: "ana", features: before, policy: { approvals: 1, submitterCanApprove: true } }, out);
    p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), before);
    p.proofs = [{ ...proofOf("P-new.F-checkout", "F-checkout", "passed", { intent: p.intents[0].id }), ...(supersede ? { replaces: ["P-old.F-checkout"] } : {}) }];
    p.lastRun = { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
    let applied;
    try {
      applied = Lastro.applyProposal(p, before);
    } catch {
      return { applied: false, newFile: false, oldFile: proofDir(dir).some((f) => proofName(f) === "P-old.F-checkout.json") };
    }
    for (const id of applied.written) ws.writeFeature(applied.features.find((u) => u.id === id));
    const files = proofDir(dir);
    return { applied: true, newFile: files.some((f) => f === "checkout/proofs/P-new.F-checkout.json"), oldFile: files.some((f) => proofName(f) === "P-old.F-checkout.json") };
  });
}

// P-004 I-06..I-09: which features derive --features works on, how their proofs are numbered, and what it refuses.
export function featureDerive({ hasPassed, hasPending, explicit, listed, expressible }) {
  const proofs = [...(hasPassed ? [proofOf("P-000.PF-01", "F-001")] : []), ...(hasPending ? [proofOf("F-001.PF-01", "F-001", "pending")] : [])];
  const cases = [feature("F-001", "checkout", proofs), feature("F-002", "coupons")];
  const ids = explicit ? (listed ? ["F-001"] : ["F-002"]) : undefined;
  let targets;
  try {
    targets = Lastro.featureTargets(cases, ids);
  } catch {
    return { refused: true, derived: false, unprovable: false, number: 0, needsProposal: false };
  }
  // The derive step's answer, as an LLM would give it: a proof per target, or (for F-001) unprovable.
  const answer = {
    proofs: targets.filter((u) => u.id !== "F-001" || expressible).map((u) => ({ feature: u.id, slug: "it-holds", name: "It holds", description: "It holds.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify(ensuresY), assumptions: [], inputJson: "", expect: "" })),
    unprovable: targets.filter((u) => u.id === "F-001" && !expressible).map((u) => ({ feature: u.id, reason: "no model expresses it" })),
  };
  const d = Lastro.proofsFromFeatures(cases, targets.map((u) => u.id), { models: { toy: TOY }, subjects: ["toy"] }, answer);
  const mine = d.derived.find((x) => x.feature === "F-001");
  return {
    refused: false,
    derived: !!mine,
    unprovable: d.unprovable.some((x) => x.feature === "F-001"),
    // Derived proofs are no longer numbered (P-026 I-13): their id is the proof's slug and the feature's.
    number: 0,
    // Proofs derived from features carry no intent and need no proposal.
    needsProposal: !!mine?.intent,
  };
}

// P-004 I-10, I-11: proving a feature's proof against code that does (codeOk) or does not do what it states.
export async function featureProve({ status, codeOk }) {
  const cases = [feature("F-001", "checkout", [proofOf("F-001.PF-01", "F-001", status)])];
  const code = ({ x }) => ({ y: codeOk ? x : !x });
  const run1 = await Lastro.proveFeatures(cases, { subjects: { toy: code }, models: { toy: TOY } });
  const after = cases.map((u) => run1.features.find((c) => c.id === u.id) ?? u);
  const proof = after[0].proofs[0];
  const regress = await Lastro.regress(after, { subjects: { toy: code }, models: { toy: TOY } });
  return {
    status: proof.status,
    regression: regress.outcomes.some((x) => x.proof === proof.id),
    feedback: "feedback" in run1.run,
    note: !!run1.run.note,
    ok: run1.run.ok,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// P-018 and P-026: each feature is a folder, `docs/features/<slug>/F-<slug>.json` with its proofs in `proofs/`.

const FEATURE_KEYS = ["id", "slug", "name", "description", "history"];
const sameKeys = (o, keys) => !!o && JSON.stringify(Object.keys(o)) === JSON.stringify(keys);

// I-01, I-02, I-03, I-07: a feature folder written by hand (folder), the same folder with a second feature nested in
// it (nested), or the old layout (old-file: a flat .lastro/features/<id>-<slug>.json carrying its proofs, and the proof
// in .lastro/proof/), read by the workspace and, with rewrite, written back by it.
export function featureFolder({ layout, rewrite }) {
  return withWorkspace((ws, dir) => {
    const proof = proofOf("P-free.F-checkout", "F-checkout", "passed", { intent: "P-change.I-01", verdict: "proved", evidence: "formal" });
    const { feature: _f, ...stored } = proof;
    const folder = join(featuresOf(dir), "checkout");
    const fileName = `${proof.id}.json`;
    if (layout === "old-file") {
      mkdirSync(join(dir, "features"), { recursive: true });
      writeFileSync(join(dir, "features", "F-001-checkout.json"), JSON.stringify({ ...feature("F-001", "checkout"), proofs: [proof] }));
      mkdirSync(join(dir, "proof"), { recursive: true });
      writeFileSync(join(dir, "proof", fileName), JSON.stringify(proof));
    } else {
      mkdirSync(join(folder, "proofs"), { recursive: true });
      writeFileSync(join(folder, "F-checkout.json"), JSON.stringify({ id: "F-checkout", slug: "checkout", name: "checkout", description: "What checkout does.", history: [] }));
      writeFileSync(join(folder, "proofs", fileName), JSON.stringify(stored));
      if (layout === "nested") {
        mkdirSync(join(folder, "coupons", "proofs"), { recursive: true });
        writeFileSync(join(folder, "coupons", "F-coupons.json"), JSON.stringify({ id: "F-coupons", slug: "coupons", name: "coupons", description: "What coupons does.", history: [] }));
      }
    }
    if (rewrite) for (const u of ws.features()) ws.writeFeature(u);
    const read = ws.features();
    const mine = read.find((u) => u.id === "F-checkout");
    const files = proofDir(dir);
    const file = join(folder, "proofs", fileName);
    const onDisk = existsSync(file) ? readJson(file) : undefined;
    return {
      features: read.length,
      loaded: mine ? mine.proofs.filter((x) => x.id === proof.id && x.feature === "F-checkout").length : 0,
      featureJson: existsSync(join(folder, "F-checkout.json")) && sameKeys(readJson(join(folder, "F-checkout.json")), FEATURE_KEYS),
      // The one proof file is the feature's, under its proofs/ folder, with every field of a proof but the feature.
      proofInFolder: files.length === 1 && files[0] === `checkout/proofs/${fileName}` && !!onDisk && onDisk.id === proof.id && FIELDS.every((k) => k in onDisk),
      proofHasFeature: !!onDisk && "feature" in onDisk,
      oldDir: existsSync(join(dir, "proof")),
    };
  });
}

// An approved proposal P-change with one intent per change and its proof, over the checkout feature F-checkout (which
// has the passed proof P-old.F-checkout), the way `lastro propose`, `review` and `derive` leave it.
function changeProposal(ws, change, supersede) {
  ws.writeFeature(feature("F-checkout", "checkout", [proofOf("P-old.F-checkout", "F-checkout", "passed", { intent: "P-before.I-01" })]));
  const slug = change === "add" ? "coupons" : "checkout";
  const out = {
    name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
    intents: [{ slug: "the-change", name: "The change", description: "It changes.", change, feature: slug, provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: supersede ? [{ proof: "P-old.F-checkout", reason: "changed" }] : [], views: [] }],
    features: [{ slug, change, name: slug === "coupons" ? "Coupons" : "Checkout", after: change === "remove" ? "" : "The new behavior." }],
  };
  const before = ws.features();
  let p = Lastro.proposalFromExtraction({ prose: "Change the checkout.", submittedBy: "ana", features: before, policy: { approvals: 1, submitterCanApprove: true } }, out);
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), before);
  const target = p.features[0].feature;
  p.proofs = [{ ...proofOf(`P-new.${target}`, target, "pending", { intent: p.intents[0].id }), ...(supersede ? { replaces: ["P-old.F-checkout"] } : {}) }];
  return { p, before, target };
}
// What `lastro apply` does with the workspace (cli.ts): delete the removed features' folders, write the changed ones.
function applyToWorkspace(ws, p, before) {
  const applied = Lastro.applyProposal(p, before);
  for (const id of applied.removed) {
    const u = before.find((x) => x.id === id);
    if (u) ws.removeFeature(u);
  }
  for (const id of applied.written) ws.writeFeature(applied.features.find((u) => u.id === id));
  ws.writeProposal(applied.proposal);
  return applied;
}
const proofFileOf = (dir, id) => proofDir(dir).find((f) => proofName(f) === `${id}.json`);

// I-04: a proposal's proof joins its feature's folder only through apply, and apply only takes a proposal whose last
// run passed; before that the proof stays in the proposal and regress does not run it.
export async function proofJoin({ run, apply }) {
  return withWorkspace(async (ws, dir) => {
    const { p, before } = changeProposal(ws, "modify", false);
    const id = p.proofs[0].id;
    if (run !== "none") {
      p.proofs = p.proofs.map((x) => ({ ...x, status: run }));
      p.lastRun = { ok: run === "passed", outcomes: [{ proof: id, role: "proposal", passed: run === "passed" }], regressions: [], replacedStillPass: [], unproved: [] };
    }
    ws.writeProposal(p);
    if (apply) {
      try {
        applyToWorkspace(ws, ws.proposal(p.id), before);
      } catch {
        // refused: nothing is written
      }
    }
    const regress = await Lastro.regress(ws.features(), { subjects: { toy: ({ x }) => ({ y: x }) }, models: { toy: TOY } });
    const file = proofFileOf(dir, id);
    return {
      inFolder: !!file && file.startsWith("checkout/proofs/"),
      regression: regress.outcomes.some((x) => x.proof === id),
      inProposal: ws.proposal(p.id).proofs.some((x) => x.id === id),
    };
  });
}

// I-05: apply writes the new proof into its feature's proofs/ folder, deletes the superseded proof's file, creates the
// folder of an added feature and deletes the folder of a removed one.
export function applyFolders({ change, supersede }) {
  return withWorkspace((ws, dir) => {
    const { p, before, target } = changeProposal(ws, change, supersede && change === "modify");
    p.proofs = p.proofs.map((x) => ({ ...x, status: "passed" }));
    p.lastRun = { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
    let applied = false;
    try {
      applyToWorkspace(ws, p, before);
      applied = true;
    } catch {
      applied = false;
    }
    const slug = target.slice(2);
    const folder = readdirSync(featuresOf(dir)).find((d) => d === slug);
    const file = proofFileOf(dir, p.proofs[0].id);
    return {
      applied,
      folder: !!folder && existsSync(join(featuresOf(dir), folder, `F-${folder}.json`)),
      newFile: !!folder && !!file && file.startsWith(`${folder}/proofs/`),
      oldFile: !!proofFileOf(dir, "P-old.F-checkout"),
    };
  });
}

// I-06: `lastro derive --features` writes its proofs into the feature's proofs/ folder as pending (cli.ts), and they
// run as regression tests only once `lastro prove --features` passes them.
export async function deriveIntoFolder({ proved, codeOk }) {
  return withWorkspace(async (ws, dir) => {
    ws.writeFeature(feature("F-checkout", "checkout"));
    const answer = { proofs: [{ feature: "F-checkout", slug: "it-holds", name: "It holds", description: "It holds.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify(ensuresY), assumptions: [], inputJson: "", expect: "" }], unprovable: [] };
    const d = Lastro.proofsFromFeatures(ws.features(), ["F-checkout"], { models: { toy: TOY }, subjects: ["toy"] }, answer);
    for (const u of d.features) ws.writeFeature(u);
    const code = ({ x }) => ({ y: codeOk ? x : !x });
    if (proved) {
      const r = await Lastro.proveFeatures(ws.features(), { subjects: { toy: code }, models: { toy: TOY } });
      for (const u of r.features) ws.writeFeature(u);
    }
    const id = "P-it-holds.F-checkout";
    const file = proofFileOf(dir, id);
    const stored = file ? readJson(join(featuresOf(dir), file)) : undefined;
    const regress = await Lastro.regress(ws.features(), { subjects: { toy: code }, models: { toy: TOY } });
    return {
      inFolder: !!file && file.startsWith("checkout/proofs/"),
      status: stored?.status ?? "pending",
      regression: regress.outcomes.some((x) => x.proof === id),
    };
  });
}

// I-08: the other readers of the folder layout: the Go and .NET CLIs write the same feature.json and proof files,
// byte for byte, as the TS SDK (their shared-workspace tests), and the review app's API reads the features as the SDK does.
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const LAYOUT_TESTS = { go: "TestSharedWorkspaceWithTheTSCLI", dotnet: "FullyQualifiedName~OneWorkspaceSharedByTheDotNetAndTypeScriptClis" };
const layoutRuns = new Map();
export async function layoutReaders({ reader }) {
  if (reader === "review-app") {
    const { createReviewApi } = await import("../dist/src/ui/server.js");
    return withWorkspace((ws, dir) => {
      ws.writeFeature(feature("F-checkout", "checkout", [proofOf("P-free.F-checkout", "F-checkout", "passed", { intent: "P-change.I-01" })]));
      const api = createReviewApi(dir).snapshot();
      return { same: api.features.length === 1 && JSON.stringify(api.features) === JSON.stringify(ws.features()) && api.features[0].proofs[0]?.feature === "F-checkout" };
    });
  }
  if (!layoutRuns.has(reader)) {
    let ok;
    try {
      if (reader === "go") execFileSync("go", ["test", "-count=1", "-run", LAYOUT_TESTS.go, "./..."], { cwd: join(ROOT, "sdks", "go"), stdio: "ignore" });
      else execFileSync("dotnet", ["test", join(ROOT, "sdks", "dotnet"), "--filter", LAYOUT_TESTS.dotnet], { stdio: "ignore", env: { ...process.env, LASTRO_REQUIRE_CROSSCHECK: "1" } });
      ok = true;
    } catch {
      ok = false;
    }
    layoutRuns.set(reader, ok);
  }
  return { same: layoutRuns.get(reader) };
}

// I-07 and P-026 I-10: this repository's own workspace, moved once to docs/: every entry of docs/features/ but the map
// is a <slug> folder whose F-<slug>.json names F-<slug> and that slug, every proof is a P-<proof-slug>.F-<slug>.json file
// in a feature's proofs/ without a feature field, and neither .lastro/proof/ nor .lastro/features/ is left.
export function repoLayout({ part }) {
  const dir = join(ROOT, ".lastro");
  const features = featuresOf(dir);
  const entries = readdirSync(features).filter((d) => d !== "index.json");
  const folders = entries.filter((d) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(d) && existsSync(join(features, d, `F-${d}.json`)));
  switch (part) {
    case "folders":
      return { holds: folders.length > 0 && folders.every((d) => { const u = readJson(join(features, d, `F-${d}.json`)); return u.id === `F-${d}` && u.slug === d && sameKeys(u, FEATURE_KEYS); }) };
    case "proofs":
      return {
        holds: proofDir(dir).length > 0 && proofDir(dir).every((f) => { const pr = readJson(join(features, f)); return proofName(f) === `${pr.id}.json` && pr.id === `P-${pr.slug}.F-${f.split("/")[0]}` && !("feature" in pr); }),
      };
    case "no-old-dir":
      return { holds: !existsSync(join(dir, "proof")) && !existsSync(join(dir, "features")) };
    case "no-flat-files":
      return { holds: entries.every((d) => folders.includes(d)) };
  }
}
