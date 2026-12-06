// Where proofs live and how they come from the established features (P-004, P-018), as subjects Lastro can prove: each
// export takes a model's inputs and runs the real SDK and workspace (dist/, so build it first with
// `npm run build -w lastro`) on a throwaway .lastro/ folder. The models are in .lastro/models/.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Lastro from "../dist/src/index.js";
import { openWorkspace } from "../dist/src/workspace.js";

const TOY = { name: "toy", inputs: { x: { type: "bool" } }, outputs: { y: { type: "bool" } } };
const ensuresY = { op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] };
const proofOf = (id, feature, status = "passed", extra = {}) => ({
  id, slug: id.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: id, description: `${id} holds`, feature,
  model: "toy", subject: "toy", check: { kind: "clause", ensures: ensuresY, assumptions: [] }, status, ...extra,
});
const feature = (id, slug, proofs = []) => ({ id, slug, name: slug, description: `What ${slug} does.`, proofs, history: [] });
const FIELDS = ["id", "slug", "name", "description", "model", "subject", "check", "status"];

function withWorkspace(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-subject-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "features"), { recursive: true });
    writeFileSync(join(dir, "config.json"), JSON.stringify({ models: { toy: TOY }, subjects: {}, review: { approvals: 1, submitterCanApprove: true } }));
    return f(openWorkspace(dir), dir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
// Every proof file under the feature folders, as <feature-folder>/proofs/<file>.
const proofDir = (dir) =>
  readdirSync(join(dir, "features"))
    .filter((d) => existsSync(join(dir, "features", d, "proofs")))
    .flatMap((d) => readdirSync(join(dir, "features", d, "proofs")).filter((f) => f.endsWith(".json")).map((f) => `${d}/proofs/${f}`));
const proofName = (x) => x.split("/").pop();
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

// P-004 I-02, I-05 and P-018 I-01, I-02, I-07: each feature is a folder with feature.json and proofs/; a feature
// file in the old layout (legacy: a flat <id>-<slug>.json carrying its proofs) has no reader any more.
export function proofFiles({ legacy, rewrite }) {
  return withWorkspace((ws, dir) => {
    const proof = proofOf("P-001.PF-01", "F-001", "passed", { intent: "P-001.I-01", verdict: "proved", evidence: "formal" });
    const folder = join(dir, "features", "F-001-checkout");
    const ucFile = legacy ? join(dir, "features", "F-001-checkout.json") : join(folder, "feature.json");
    if (legacy) writeFileSync(ucFile, JSON.stringify({ ...feature("F-001", "checkout"), proofs: [proof] }));
    else {
      // The shared layout, written by hand: any SDK that follows it is read the same way.
      mkdirSync(join(folder, "proofs"), { recursive: true });
      writeFileSync(ucFile, JSON.stringify({ id: "F-001", slug: "checkout", name: "checkout", description: "What checkout does.", history: [] }));
      const { feature: _f, ...stored } = proof;
      writeFileSync(join(folder, "proofs", "P-001.PF-01-p-001-pf-01.json"), JSON.stringify(stored));
    }
    if (rewrite) for (const u of ws.features()) ws.writeFeature(u);
    const read = ws.features().find((u) => u.id === "F-001");
    const loaded = read ? read.proofs.filter((x) => x.id === proof.id && x.feature === "F-001").length : 0;
    const files = proofDir(dir);
    const first = files[0] ? readJson(join(dir, "features", files[0])) : undefined;
    return {
      loaded,
      proofFiles: files.length,
      // Whether the feature file the workspace keeps carries a proofs list: after a write, the feature.json it wrote.
      embedded: rewrite ? existsSync(join(folder, "feature.json")) && "proofs" in readJson(join(folder, "feature.json")) : "proofs" in readJson(ucFile),
      fileComplete: !!first && FIELDS.every((k) => k in first),
    };
  });
}

// P-004 I-04: apply writes the new passing proof's file and deletes the superseded one's, as `lastro apply` does.
export function applyProofFiles({ supersede }) {
  return withWorkspace((ws, dir) => {
    ws.writeFeature(feature("F-001", "checkout", [proofOf("P-000.PF-01", "F-001", "passed", { intent: "P-000.I-01" })]));
    const out = {
      name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
      intents: [{ slug: "the-change", name: "The change", description: "It changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: supersede ? [{ proof: "P-000.PF-01", reason: "changed" }] : [] }],
      features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "The new checkout." }],
    };
    const before = ws.features();
    let p = Lastro.proposalFromExtraction({ id: "P-001", prose: "Change the checkout.", submittedBy: "ana", features: before, policy: { approvals: 1, submitterCanApprove: true } }, out);
    p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), before);
    p.proofs = [{ ...proofOf("P-001.PF-01", "F-001", "passed", { intent: p.intents[0].id }), ...(supersede ? { replaces: ["P-000.PF-01"] } : {}) }];
    p.lastRun = { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
    let applied;
    try {
      applied = Lastro.applyProposal(p, before);
    } catch {
      return { applied: false, newFile: false, oldFile: proofDir(dir).some((f) => proofName(f).startsWith("P-000.PF-01-")) };
    }
    for (const id of applied.written) ws.writeFeature(applied.features.find((u) => u.id === id));
    const files = proofDir(dir);
    return { applied: true, newFile: files.some((f) => f === "F-001-checkout/proofs/P-001.PF-01-p-001-pf-01.json"), oldFile: files.some((f) => proofName(f).startsWith("P-000.PF-01-")) };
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
    number: mine ? Number(mine.id.split(".PF-")[1]) : 0,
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
// P-018: each feature is a folder, `.lastro/features/<id>-<slug>/feature.json` with its proofs in `proofs/`.

const FEATURE_KEYS = ["id", "slug", "name", "description", "history"];
const sameKeys = (o, keys) => !!o && JSON.stringify(Object.keys(o)) === JSON.stringify(keys);

// I-01, I-02, I-03, I-07: a feature folder written by hand (folder), the same folder with a second feature nested in
// it (nested), or the old layout (old-file: a flat <id>-<slug>.json carrying its proofs, and the proof in
// .lastro/proof/), read by the workspace and, with rewrite, written back by it.
export function featureFolder({ layout, rewrite }) {
  return withWorkspace((ws, dir) => {
    const proof = proofOf("P-001.PF-01", "F-001", "passed", { intent: "P-001.I-01", verdict: "proved", evidence: "formal" });
    const { feature: _f, ...stored } = proof;
    const folder = join(dir, "features", "F-001-checkout");
    const fileName = "P-001.PF-01-p-001-pf-01.json";
    if (layout === "old-file") {
      writeFileSync(join(dir, "features", "F-001-checkout.json"), JSON.stringify({ ...feature("F-001", "checkout"), proofs: [proof] }));
      mkdirSync(join(dir, "proof"), { recursive: true });
      writeFileSync(join(dir, "proof", fileName), JSON.stringify(proof));
    } else {
      mkdirSync(join(folder, "proofs"), { recursive: true });
      writeFileSync(join(folder, "feature.json"), JSON.stringify({ id: "F-001", slug: "checkout", name: "checkout", description: "What checkout does.", history: [] }));
      writeFileSync(join(folder, "proofs", fileName), JSON.stringify(stored));
      if (layout === "nested") {
        mkdirSync(join(folder, "F-002-coupons", "proofs"), { recursive: true });
        writeFileSync(join(folder, "F-002-coupons", "feature.json"), JSON.stringify({ id: "F-002", slug: "coupons", name: "coupons", description: "What coupons does.", history: [] }));
      }
    }
    if (rewrite) for (const u of ws.features()) ws.writeFeature(u);
    const read = ws.features();
    const mine = read.find((u) => u.id === "F-001");
    const files = proofDir(dir);
    const file = join(folder, "proofs", fileName);
    const onDisk = existsSync(file) ? readJson(file) : undefined;
    return {
      features: read.length,
      loaded: mine ? mine.proofs.filter((x) => x.id === proof.id && x.feature === "F-001").length : 0,
      featureJson: existsSync(join(folder, "feature.json")) && sameKeys(readJson(join(folder, "feature.json")), FEATURE_KEYS),
      // The one proof file is the feature's, under its proofs/ folder, with every field of a proof but the feature.
      proofInFolder: files.length === 1 && files[0] === `F-001-checkout/proofs/${fileName}` && !!onDisk && onDisk.id === proof.id && FIELDS.every((k) => k in onDisk),
      proofHasFeature: !!onDisk && "feature" in onDisk,
      oldDir: existsSync(join(dir, "proof")),
    };
  });
}

// An approved proposal P-001 with one intent per change and its proof, over the checkout feature F-001 (which has
// the passed proof P-000.PF-01), the way `lastro propose`, `review` and `derive` leave it.
function changeProposal(ws, change, supersede) {
  ws.writeFeature(feature("F-001", "checkout", [proofOf("P-000.PF-01", "F-001", "passed", { intent: "P-000.I-01" })]));
  const slug = change === "add" ? "coupons" : "checkout";
  const out = {
    name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
    intents: [{ slug: "the-change", name: "The change", description: "It changes.", change, feature: slug, provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: supersede ? [{ proof: "P-000.PF-01", reason: "changed" }] : [], views: [] }],
    features: [{ slug, change, name: slug === "coupons" ? "Coupons" : "Checkout", after: change === "remove" ? "" : "The new behavior." }],
  };
  const before = ws.features();
  let p = Lastro.proposalFromExtraction({ id: "P-001", prose: "Change the checkout.", submittedBy: "ana", features: before, policy: { approvals: 1, submitterCanApprove: true } }, out);
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "ana").approveAll().done(), before);
  const target = p.features[0].feature;
  p.proofs = [{ ...proofOf("P-001.PF-01", target, "pending", { intent: p.intents[0].id }), ...(supersede ? { replaces: ["P-000.PF-01"] } : {}) }];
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
const proofFileOf = (dir, id) => proofDir(dir).find((f) => proofName(f).startsWith(`${id}-`));

// I-04: a proposal's proof joins its feature's folder only through apply, and apply only takes a proposal whose last
// run passed; before that the proof stays in the proposal and regress does not run it.
export async function proofJoin({ run, apply }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-subject-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "features"), { recursive: true });
    writeFileSync(join(dir, "config.json"), JSON.stringify({ models: { toy: TOY }, subjects: {}, review: { approvals: 1, submitterCanApprove: true } }));
    const ws = openWorkspace(dir);
    const { p, before } = changeProposal(ws, "modify", false);
    if (run !== "none") {
      p.proofs = p.proofs.map((x) => ({ ...x, status: run }));
      p.lastRun = { ok: run === "passed", outcomes: [{ proof: "P-001.PF-01", role: "proposal", passed: run === "passed" }], regressions: [], replacedStillPass: [], unproved: [] };
    }
    ws.writeProposal(p);
    if (apply) {
      try {
        applyToWorkspace(ws, ws.proposal("P-001"), before);
      } catch {
        // refused: nothing is written
      }
    }
    const regress = await Lastro.regress(ws.features(), { subjects: { toy: ({ x }) => ({ y: x }) }, models: { toy: TOY } });
    const file = proofFileOf(dir, "P-001.PF-01");
    return {
      inFolder: !!file && file.startsWith("F-001-checkout/proofs/"),
      regression: regress.outcomes.some((x) => x.proof === "P-001.PF-01"),
      inProposal: ws.proposal("P-001").proofs.some((x) => x.id === "P-001.PF-01"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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
    const folder = readdirSync(join(dir, "features")).find((d) => d.startsWith(`${target}-`));
    const file = proofFileOf(dir, "P-001.PF-01");
    return {
      applied,
      folder: !!folder && existsSync(join(dir, "features", folder, "feature.json")),
      newFile: !!folder && !!file && file.startsWith(`${folder}/proofs/`),
      oldFile: !!proofFileOf(dir, "P-000.PF-01"),
    };
  });
}

// I-06: `lastro derive --features` writes its proofs into the feature's proofs/ folder as pending (cli.ts), and they
// run as regression tests only once `lastro prove --features` passes them.
export async function deriveIntoFolder({ proved, codeOk }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-subject-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "features"), { recursive: true });
    const ws = openWorkspace(dir);
    ws.writeFeature(feature("F-001", "checkout"));
    const answer = { proofs: [{ feature: "F-001", slug: "it-holds", name: "It holds", description: "It holds.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify(ensuresY), assumptions: [], inputJson: "", expect: "" }], unprovable: [] };
    const d = Lastro.proofsFromFeatures(ws.features(), ["F-001"], { models: { toy: TOY }, subjects: ["toy"] }, answer);
    for (const u of d.features) ws.writeFeature(u);
    const code = ({ x }) => ({ y: codeOk ? x : !x });
    if (proved) {
      const r = await Lastro.proveFeatures(ws.features(), { subjects: { toy: code }, models: { toy: TOY } });
      for (const u of r.features) ws.writeFeature(u);
    }
    const file = proofFileOf(dir, "F-001.PF-01");
    const stored = file ? readJson(join(dir, "features", file)) : undefined;
    const regress = await Lastro.regress(ws.features(), { subjects: { toy: code }, models: { toy: TOY } });
    return {
      inFolder: !!file && file.startsWith("F-001-checkout/proofs/"),
      status: stored?.status ?? "pending",
      regression: regress.outcomes.some((x) => x.proof === "F-001.PF-01"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// I-08: the other readers of the folder layout: the Go and .NET CLIs write the same feature.json and proof files,
// byte for byte, as the TS SDK (their shared-workspace tests), and the review app's API reads the features as the SDK does.
const ROOT = new URL("../../../", import.meta.url).pathname;
const LAYOUT_TESTS = { go: "TestSharedWorkspaceWithTheTSCLI", dotnet: "FullyQualifiedName~OneWorkspaceSharedByTheDotNetAndTypeScriptClis" };
const layoutRuns = new Map();
export async function layoutReaders({ reader }) {
  if (reader === "review-app") {
    const { createReviewApi } = await import("../dist/src/ui/server.js");
    return withWorkspace((ws, dir) => {
      ws.writeFeature(feature("F-001", "checkout", [proofOf("P-001.PF-01", "F-001", "passed", { intent: "P-001.I-01" })]));
      const api = createReviewApi(dir).snapshot();
      return { same: api.features.length === 1 && JSON.stringify(api.features) === JSON.stringify(ws.features()) && api.features[0].proofs[0]?.feature === "F-001" };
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

// I-07: this repository's own workspace, moved once: every entry of .lastro/features/ is a <id>-<slug> folder whose
// feature.json names that id and slug, every proof is a <proof-id>-<slug>.json file in a feature's proofs/ without
// a feature field, and .lastro/proof/ is gone.
export function repoLayout({ part }) {
  const dir = join(ROOT, ".lastro");
  const entries = readdirSync(join(dir, "features"));
  const folders = entries.filter((d) => /^F-\d+-[a-z0-9]+(-[a-z0-9]+)*$/.test(d) && existsSync(join(dir, "features", d, "feature.json")));
  switch (part) {
    case "folders":
      return { holds: folders.length > 0 && folders.every((d) => { const u = readJson(join(dir, "features", d, "feature.json")); return d === `${u.id}-${u.slug}` && sameKeys(Object.fromEntries(Object.entries(u).filter(([k]) => FEATURE_KEYS.includes(k))), FEATURE_KEYS) && !("proofs" in u); }) };
    case "proofs":
      return {
        holds: proofDir(dir).length > 0 && proofDir(dir).every((f) => { const pr = readJson(join(dir, "features", f)); return proofName(f) === `${pr.id}-${pr.slug}.json` && !("feature" in pr); }),
      };
    case "no-old-dir":
      return { holds: !existsSync(join(dir, "proof")) };
    case "no-flat-files":
      return { holds: entries.every((d) => folders.includes(d)) };
  }
}
