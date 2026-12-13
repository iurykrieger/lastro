// Runs the TypeScript SDK on the login example and prints what the .NET SDK must reproduce exactly:
// artifact and plan hashes, verdicts for every planted bug, receipts and LLM handoff ids.
// Usage: node crosscheck.mjs <repo-root>   (needs `npx tsc -p sdks/typescript` first)
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const root = process.argv[2];
const sdk = await import(pathToFileURL(join(root, "sdks/typescript/dist/src/index.js")).href);
const login = await import(pathToFileURL(join(root, "sdks/typescript/dist/examples/login/login.js")).href);
const { review, approve, verify, renderReceipt, sha256Hex, EXTRACT_SYSTEM, EXTRACT_SCHEMA, DERIVE_SYSTEM, DERIVE_SCHEMA, extractUserPrompt, deriveUserPrompt, checkConsistency } = {
  ...sdk,
  sha256Hex: (await import(pathToFileURL(join(root, "sdks/typescript/dist/src/sha256.js")).href)).sha256Hex,
};

const handoffId = (req) => `${req.step}-${sha256Hex(JSON.stringify(req)).slice(0, 12)}`;

function reviewed({ d1 = 0, fixI5 = true } = {}) {
  let r = review(login.extractLogin()).approveAll().answer("D1", d1).answer("D2", 0);
  if (fixI5) r = r.amend("I5", login.FIXED_I5);
  return approve(r.done());
}

const out = { cases: {} };
for (const [name, opts] of Object.entries({ reference: {}, oneWay: { d1: 1 }, misread: { fixI5: false } })) {
  const artifact = reviewed(opts);
  const plan = login.deriveLoginPlan(artifact);
  const bugs = {};
  for (const bug of [undefined, ...login.BUGS.map((b) => b.id)]) {
    const report = await verify(artifact, plan, { subject: login.makeLogin(bug) });
    bugs[bug ?? "none"] = {
      ok: report.ok,
      clauses: Object.fromEntries(report.clauses.map((c) => [c.clauseId, c.verdict])),
      intents: Object.fromEntries(report.intents.map((i) => [i.intentId, i.verdict])),
      summary: report.summary,
      receipt: renderReceipt(report, plan),
    };
  }
  out.cases[name] = { artifact, artifactHash: artifact.hash, planHash: sdk.hashOf(plan), bugs };
}

const approved = reviewed();
out.extractId = handoffId({ step: "extract", system: EXTRACT_SYSTEM, user: extractUserPrompt(login.PROSE), schema: EXTRACT_SCHEMA });
out.deriveId = handoffId({ step: "derive", system: DERIVE_SYSTEM, user: deriveUserPrompt(approved, login.MODEL), schema: DERIVE_SCHEMA });

// Sampling must be bit-identical too: same seed, same samples, same counts.
const big = approve(review(sdk.createArtifact("x doubles", [{ statement: "y = 2x", kind: "behavior", provability: "formal", quote: "x doubles" }])).approveAll().done());
const bigPlan = {
  lastro: "proof-plan/v0",
  artifactHash: big.hash,
  model: { name: "double", inputs: { x: sdk.D.int(0, 1_000_000), s: sdk.D.string("a", "b") }, outputs: { y: sdk.D.int(-1000, 10_000_000) } },
  clauses: [{ id: "C1", intentIds: ["I1"], description: "y = 2x", requires: sdk.L.gt(sdk.L.in("x"), 500_000), ensures: sdk.L.eq(sdk.L.out("y"), { op: "mul", args: [sdk.L.c(2), sdk.L.in("x")] }) }],
  assumptions: [],
  scenarios: [],
  beyondProof: [],
};
const sampled = await verify(big, bigPlan, { subject: (i) => ({ y: 2 * i.x }), samples: 500 });
out.sampling = { checked: sampled.clauses[0].checked, bound: sampled.clauses[0].failureRateUpperBound95, planHash: sdk.hashOf(bigPlan), artifactHash: big.hash };

const contradictionPlan = { ...bigPlan, model: { name: "c", inputs: { x: sdk.D.int(0, 9) }, outputs: { y: sdk.D.int(0, 5) } }, clauses: [
  { id: "C1", intentIds: ["I1"], description: "y is 1 when x=3", requires: sdk.L.eq(sdk.L.in("x"), 3), ensures: sdk.L.eq(sdk.L.out("y"), 1) },
  { id: "C2", intentIds: ["I1"], description: "y is 2 when x=3", requires: sdk.L.eq(sdk.L.in("x"), 3), ensures: sdk.L.eq(sdk.L.out("y"), 2) },
] };
out.contradictions = checkConsistency(contradictionPlan);

// The readable notation (P-010): every proof of this repository, plus labeled and quoted cases, and the quotes prompt.
const { existsSync, readFileSync, readdirSync } = await import("node:fs");
const docsDir = join(root, "docs");
const models = Object.fromEntries(readdirSync(join(docsDir, "models")).map((f) => JSON.parse(readFileSync(join(docsDir, "models", f), "utf8"))).map((m) => [m.name, m]));
const labeled = { name: "shipping", inputs: { subtotal: { type: "int", min: 0, max: 200, label: 'order "subtotal"' }, member: { type: "bool" }, tier: { type: "enum", values: ["gold", "basic"] } }, outputs: { fee: { type: "int", min: 0, max: 50, label: "fee" } } };
const extra = [
  { id: "X-1", slug: "x", name: "", description: "", model: "shipping", subject: "s", feature: "F-1", status: "passed", check: { kind: "clause", requires: { op: "and", args: [{ op: "not", args: [{ var: "in.member" }] }, { op: "lt", args: [{ var: "in.subtotal" }, { const: 100.5 }] }] }, ensures: { op: "eq", args: [{ var: "out.fee" }, { op: "sub", args: [{ op: "sub", args: [{ var: "in.subtotal" }, { const: 1 }] }, { op: "mul", args: [{ const: 2 }, { op: "add", args: [{ const: 1 }, { const: 2 }] }] }] }] }, assumptions: [] }, because: ["not  a member", "under 100", "the fee is computed"] },
  { id: "X-2", slug: "y", name: "", description: "", model: "shipping", subject: "s", feature: "F-1", status: "passed", check: { kind: "scenario", input: { tier: "gold", subtotal: 120, member: false }, expect: { op: "in", args: [{ var: "in.tier" }, { const: "gold" }, { const: "basic" }] } }, because: ["gold ships"] },
  { id: "X-3", slug: "z", name: "", description: "", model: "shipping", subject: "s", feature: "F-1", status: "passed", check: { kind: "clause", requires: { op: "and", args: [{ op: "or", args: [{ var: "in.member" }, { op: "ge", args: [{ var: "in.subtotal" }, { const: 100 }] }] }, { op: "implies", args: [{ var: "in.member" }, { op: "lt", args: [{ var: "in.subtotal" }, { const: 5 }] }] }] }, ensures: { op: "and", args: [{ op: "ge", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "eq", args: [{ var: "out.fee" }, { op: "ite", args: [{ var: "in.member" }, { const: 0 }, { const: 15 }] }] }] }, assumptions: [] } },
  { id: "X-4", slug: "w", name: "", description: "", model: "shipping", subject: "s", feature: "F-1", status: "passed", check: { kind: "machine", clause: "step", requires: { op: "eq", args: [{ var: "in.event" }, { const: "pay" }] }, ensures: { op: "and", args: [{ op: "ge", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "or", args: [{ var: "in.member" }, { var: "out.paid" }] }] } }, because: ["paying", "never negative", "members or paid"] },
  { id: "X-5", slug: "w", name: "", description: "", model: "shipping", subject: "s", feature: "F-1", status: "passed", check: { kind: "driven", surface: { kind: "screen", locator: "/cart \"main\"" }, steps: [{ input: { click: "pay", qty: 2 }, expect: { total: 2.5, banner: null, items: [1, "a"] } }, { input: {}, expect: { done: true } }], tolerance: 0.25 }, because: ["pays", "done"] },
  { id: "X-6", slug: "w", name: "", description: "", model: "shipping", subject: "s", feature: "F-1", status: "passed", check: { kind: "property", surface: { kind: "api", locator: "POST /cart" }, actions: [{ type: "add", qty: 1 }, { b: 2, a: { z: 1, y: [true] } }], invariant: { op: "and", args: [{ op: "ge", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "le", args: [{ var: "out.fee" }, { const: 50 }] }] } } },
];
const repoProofs = readdirSync(join(docsDir, "features")).filter((d) => d !== "index.json").flatMap((d) => {
  const dir = join(docsDir, "features", d, "proofs");
  if (!existsSync(dir)) return [];
  const feature = `F-${d}`;
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ ...JSON.parse(readFileSync(join(dir, f), "utf8")), feature }));
});
out.notation = {
  labeled,
  proofs: [...repoProofs.map((p) => ({ proof: p, model: models[p.model], text: sdk.renderProof(p, models[p.model]).text, lines: sdk.renderProof(p, models[p.model]).lines })),
           ...extra.map((p) => ({ proof: p, labeled: true, text: sdk.renderProof(p, labeled).text, lines: sdk.renderProof(p, labeled).lines }))],
  quotes: sdk.quoteProofsUserPrompt(sdk.quoteTargets([{ id: "F-1", slug: "x", name: "x", description: "Gold members never pay.", proofs: extra.map(({ because, ...p }) => p), history: [] }], []), { shipping: labeled }),
};

// P-024: an intent's sentence of its feature is under the proposal's hash (D5), and the demonstrate handoff (D1).
{
  const after = "Orders of 150 or more and members ship free; every other order pays 15.";
  const features = [{ id: "F-001", slug: "charge-shipping", name: "Charge shipping", description: "Orders of 100 or more and members ship free; every other order pays 15.", proofs: [], history: ["P-001"] }];
  const answer = {
    name: "Raise the threshold", slug: "raise-threshold", description: "",
    intents: [
      { slug: "free-over-150", name: "Free over 150", description: "Orders of 150 or more ship free.", change: "modify", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Orders of 150 or more ship free.", sentenceBefore: features[0].description, sentenceAfter: after, replaces: [] },
      { slug: "members", name: "Members", description: "Members ship free.", change: "modify", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Members ship free.", replaces: [] },
    ],
    features: [{ slug: "charge-shipping", change: "modify", name: "Charge shipping", after }],
    decisions: [], notPromised: [],
  };
  const input = { id: "P-002", prose: "Orders of 150 or more ship free. Members ship free.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: true } };
  const approved = sdk.approveProposal(sdk.reviewProposal(sdk.proposalFromExtraction(input, answer), "ana").approveAll().done(), features);
  const empty = { proposal: "P-002", demonstrations: [] };
  const built = { proposal: "P-002", demonstrations: approved.intents.map((i) => ({ intent: i.id, feature: i.feature, kind: "examples", title: "t", status: "built", before: [], after: [], rows: [{ input: "a", before: "b", after: "c", changed: true }], tools: [], steps: [] })) };
  const setup = { tools: [{ id: "code", name: "Reading the code", status: "ready", note: "" }] };
  const request = (set, s, task) => {
    const req = { step: "demonstrate", system: sdk.DEMONSTRATE_SYSTEM, user: sdk.demonstrateUserPrompt(approved, sdk.demonstrateTargets(approved, set), s, task), schema: sdk.DEMONSTRATE_SCHEMA };
    return { set, setup: s, task, user: req.user, id: handoffId(req) };
  };
  out.p024 = {
    input, answer, approved,
    reextract: sdk.proposeUserPrompt(input.prose, features, approved),
    demonstrate: [request(empty, { tools: [] }, "build"), request(built, setup, "setup")],
  };
}

// P-025: intent kinds are under the hash, Amend edits them, and demonstrate hands over kinds, required types and guides.
{
  const after = "Orders of 150 or more and members ship free; every other order pays 15.";
  const features = [{ id: "F-001", slug: "charge-shipping", name: "Charge shipping", description: "Orders of 100 or more and members ship free; every other order pays 15.", proofs: [], history: ["P-001"] }];
  const answer = {
    name: "Raise the threshold", slug: "raise-threshold", description: "",
    intents: [
      { slug: "free-over-150", name: "Free over 150", description: "Orders of 150 or more ship free.", change: "modify", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Orders of 150 or more ship free.", kinds: ["logic", "ui"], replaces: [] },
      { slug: "members", name: "Members", description: "Members ship free.", change: "modify", feature: "charge-shipping", provability: "formal", beyondProofReason: "none", quote: "Members ship free.", kinds: ["tests", "command", "data"], replaces: [] },
    ],
    features: [{ slug: "charge-shipping", change: "modify", name: "Charge shipping", after }],
    decisions: [], notPromised: [],
  };
  const input = { id: "P-003", prose: "Orders of 150 or more ship free. Members ship free.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: true } };
  const extracted = sdk.proposalFromExtraction(input, answer);
  const approved = sdk.approveProposal(sdk.reviewProposal(extracted, "ana").approveAll().done(), features);
  const amended = sdk.reviewProposal(approved, "bia").amend("I-01", "Orders of 150 or more ship free.", { kinds: ["flow", "logic"] }).done();
  const refusals = [];
  for (const bad of [[], ["ui", "pixels"]]) {
    try { sdk.proposalFromExtraction(input, { ...answer, intents: [{ ...answer.intents[0], kinds: bad }, answer.intents[1]] }); } catch (e) { refusals.push(e.message); }
  }
  const guides = { "docs/demonstrations/screenshot.md": "# Screenshot\nPlaywright.", "docs/demonstrations/data.md": "# Data\nJSON." };
  const read = (path) => guides[path];
  const shot = (i, kind, status = "built") => ({ intent: i, feature: "F-001", kind, title: "t", status, before: [], after: [], rows: [{ input: "a", before: "b", after: "c", changed: true }], tools: [], steps: status === "failed" ? [{ step: "s", ok: false }] : [] });
  const empty = { proposal: "P-003", demonstrations: [] };
  const partial = { proposal: "P-003", demonstrations: [shot("P-003.I-01", "examples"), shot("P-003.I-02", "data"), shot("P-003.I-02", "terminal")] };
  const full = { proposal: "P-003", demonstrations: [...partial.demonstrations, shot("P-003.I-01", "screenshot")] };
  const request = (set, task) => {
    const targets = sdk.demonstrateTargets(approved, set);
    const g = sdk.demonstrationGuides(targets, "docs/demonstrations/", read);
    const req = { step: "demonstrate", system: sdk.DEMONSTRATE_SYSTEM, user: sdk.demonstrateUserPrompt(approved, targets, { tools: [] }, task, g), schema: sdk.DEMONSTRATE_SCHEMA };
    return { set, task, targets: targets.length, user: req.user, id: handoffId(req) };
  };
  let refused = "";
  try { sdk.checkDemonstrations(approved, sdk.demonstrateTargets(approved, empty), { demonstrations: [shot("I-01", "examples"), shot("I-02", "data"), shot("I-02", "terminal", "failed")], tools: [] }); } catch (e) { refused = e.message; }
  out.p025 = {
    input, answer, approved, amended, refusals, refused, guides,
    reextract: sdk.proposeUserPrompt(input.prose, features, approved),
    demonstrate: [request(empty, "build"), request(empty, "setup"), request(partial, "build"), request(full, "build")],
  };
}

process.stdout.write(JSON.stringify(out));
