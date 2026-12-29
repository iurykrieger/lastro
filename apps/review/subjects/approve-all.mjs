// P-approve-everything-at-once as subjects Lastro can prove: which intents one click approves (src/lib/review.ts, loaded
// by Node as it is), the review API's one write for all of them or none, and the Playwright tests that keep the
// buttons and the confirmation true. The models are in docs/models/M-aa_*.json.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createReviewApi } from "../../../sdks/typescript/dist/src/workspace.js";
import { openWorkspace } from "../../../sdks/typescript/dist/src/workspace.js";

// review.ts imports the SDK as "@lastro/sdk", the alias Vite and tsc resolve: Node resolves it to the built SDK.
const SDK = new URL("../../../sdks/typescript/dist/src/index.js", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) { return s === "@lastro/sdk" ? { url: ${JSON.stringify(SDK)}, shortCircuit: true } : next(s, c); }`),
);
const { approvalBatch } = await import("../src/lib/review.ts");

const ME = "rita";
const intent = (n, extra = {}) => ({ id: `P-001.I-0${n}`, slug: `x${n}`, name: "x", description: "x", change: "modify", feature: "F-001", provability: "formal", source: { quote: "x" }, replaces: [], status: "proposed", approvals: [], ...extra });

/** One intent, as the reviewer ME sees it: whether one click approves it, or why it is left out. */
export function batch({ status, mine, others, need, openThread, stale, reviewerIsSubmitter, submitterCanApprove }) {
  const it = intent(1, { status, approvals: [...["ana"].slice(0, others), ...(mine ? [ME] : [])] });
  const p = {
    id: "P-001", status: stale ? "changes-requested" : "open", submittedBy: reviewerIsSubmitter ? ME : "sam", policy: { approvals: need, submitterCanApprove }, decisions: [], intents: [it],
    features: [{ feature: "F-001", intents: [it.id], ...(stale ? { stale: true } : {}) }],
    threads: openThread ? [{ id: "T1", on: it.id, by: "ana", resolved: false, comments: [{ by: "ana", text: "?" }] }] : [],
  };
  const b = approvalBatch(p, ME);
  return { approves: b.approve.length === 1, why: b.leftOut[0]?.why ?? "none" };
}

/** `size` intents sent to the review API in one approval, the last one rejected or unknown when `bad` says so; what the file on disk holds after. */
export async function record({ size, bad }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-approve-"));
  try {
    const ws = openWorkspace(join(root, ".lastro"));
    ws.writeConfig({ models: {}, subjects: {}, review: { approvals: 1, submitterCanApprove: true } });
    const its = Array.from({ length: size }, (_, k) => intent(k + 1, bad === "rejected" && k === size - 1 ? { status: "rejected" } : {}));
    const p = {
      lastro: "proposal/v1", id: "P-001", slug: "x", name: "x", description: "x", status: "open", submittedBy: "sam", prose: "x", baseline: "sha256:0", intents: its,
      features: [{ feature: "F-001", slug: "x", change: "modify", name: "x", before: "x", after: "y", intents: its.map((i) => i.id) }],
      decisions: [{ id: "D1", slug: "d", name: "d", origin: "extraction", question: "?", options: [{ label: "a", consequence: "a" }, { label: "b", consequence: "b" }], recommended: 0, intents: [] }],
      threads: [{ id: "T1", on: "prose", by: "ana", resolved: false, comments: [{ by: "ana", text: "?" }] }],
      notPromised: [], policy: { approvals: 1, submitterCanApprove: true }, proofs: [], supersedes: [],
    };
    mkdirSync(join(root, ".lastro", "proposals"), { recursive: true });
    writeFileSync(ws.proposalPath(p), JSON.stringify(p));
    const api = createReviewApi(ws.dir, { reviewer: { reviewer: ME, source: "env" } });
    let accepted = true;
    try {
      await api.review("P-001", ME, { type: "approve", intents: [...its.map((i) => i.id), ...(bad === "unknown" ? ["P-001.I-09"] : [])] });
    } catch {
      accepted = false;
    }
    const after = ws.proposal("P-001");
    return {
      accepted,
      approved: after.intents.filter((i) => i.approvals.includes(ME)).length,
      decisionsOpen: after.decisions.filter((d) => d.chosen === undefined).length,
      threadsOpen: after.threads.filter((t) => !t.resolved).length,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const SPEC = fileURLToPath(new URL("../e2e/approve-all.spec.ts", import.meta.url));
/** A Playwright test by its title, holding every fragment of its body. */
const TESTS = {
  "buttons-and-counts": ["the side menu approves every waiting intent and a feature's page approves only its own, each with its count", [/"Approve 3 intents"/, /"Approve 2 intents"/, /approvedBy\("dana"\)\)\.toEqual/]],
  "confirm-then-record": ["the confirmation lists the intents, the proofs they replace and what is still missing, and records nothing until confirmed", [/approve-replaces/, /approve-missing/, /expect\(writes\)\.toEqual\(\[\]\)/, /toHaveLength\(1\)/]],
  "left-out-reasons": ["an intent with an open thread stays out of the batch, with the reason, and can be approved on its own", [/approve-left-out/, /it has an open thread/]],
  "no-button": ["with nothing to approve there is no button", [/approve-proposal"\)\)\.toHaveCount\(0\)/, /approve-feature"\)\)\.toHaveCount\(0\)/]],
  "one-primary": ["the proposal's button is the only primary action, and nothing in the side menu is cut off", [/bg-primary.*toHaveCount\(1\)/, /expect\(cut\)\.toBe\(0\)/]],
  "scrolls-only-list": ["the confirmation groups the intents by feature, scrolls only the list, and shows a notice only when it has something to say", [/approve-group/, /scrolls\("approve-list"\)\)\.toBe\(true\)/, /scrolls\("approve-dialog"\)\)\.toBe\(false\)/, /toBeInViewport/]],
};
export function approveAllTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const [title, fragments] = TESTS[test];
  const at = text.indexOf(`test("${title}"`);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) };
}
