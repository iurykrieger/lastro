// Where proofs live and how they come from the established features (P-004), as subjects Lastro can prove: each
// export takes a model's inputs and runs the real SDK and workspace (dist/, so build it first with
// `npm run build -w lastro`) on a throwaway .lastro/ folder. The models are in .lastro/models/.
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
const FIELDS = ["id", "slug", "name", "description", "feature", "model", "subject", "check", "status"];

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
const proofDir = (dir) => (existsSync(join(dir, "proof")) ? readdirSync(join(dir, "proof")).filter((f) => f.endsWith(".json")) : []);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

// P-004 I-01, I-02, I-03, I-05: one file per proof; feature files without proofs; old files move their proofs on write.
export function proofFiles({ legacy, rewrite }) {
  return withWorkspace((ws, dir) => {
    const proof = proofOf("P-001.PF-01", "F-001", "passed", { intent: "P-001.I-01", verdict: "proved", evidence: "formal" });
    const ucFile = join(dir, "features", "F-001-checkout.json");
    if (legacy) writeFileSync(ucFile, JSON.stringify({ ...feature("F-001", "checkout"), proofs: [proof] }));
    else {
      // The shared layout, written by hand: any SDK that follows it is read the same way.
      writeFileSync(ucFile, JSON.stringify({ id: "F-001", slug: "checkout", name: "checkout", description: "What checkout does.", history: [] }));
      mkdirSync(join(dir, "proof"), { recursive: true });
      writeFileSync(join(dir, "proof", "P-001.PF-01-p-001-pf-01.json"), JSON.stringify(proof));
    }
    if (rewrite) ws.writeFeature(ws.features()[0]);
    const loaded = ws.features()[0].proofs.filter((x) => x.id === proof.id).length;
    const files = proofDir(dir);
    const first = files[0] ? readJson(join(dir, "proof", files[0])) : undefined;
    return {
      loaded,
      proofFiles: files.length,
      embedded: "proofs" in readJson(ucFile),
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
      return { applied: false, newFile: false, oldFile: proofDir(dir).some((f) => f.startsWith("P-000.PF-01-")) };
    }
    for (const id of applied.written) ws.writeFeature(applied.features.find((u) => u.id === id));
    const files = proofDir(dir);
    return { applied: true, newFile: files.some((f) => f.startsWith("P-001.PF-01-")), oldFile: files.some((f) => f.startsWith("P-000.PF-01-")) };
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
