// mudancas-em-feed's SDK side as subjects Lastro can prove: a demonstration needs one sentence for each side it has,
// a thread keeps its type and blocks approval until it is resolved, and an agent only replies, showing what it changed.
// The models are in docs/models/M-cf_*.json.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_POLICY, checkDemonstrations, pendingProposal, proposalFromExtraction, reviewProposal } from "../dist/src/index.js";

const SHIPPING = fileURLToPath(new URL("../../../apps/docs/examples/shipping/", import.meta.url));
const extracted = () =>
  proposalFromExtraction({ slug: "p-001", prose: readFileSync(SHIPPING + "prose.md", "utf8"), submittedBy: "sam", features: [], policy: DEFAULT_POLICY }, JSON.parse(readFileSync(SHIPPING + "answers/propose.json", "utf8")));
const ON = "p-001.I1";

/** Whether `lastro demonstrate` takes an answer with one demonstration. */
export function captions({ kind, status, hasBefore, hasAfter, saysBefore, saysAfter }) {
  const file = (side) => [`.lastro/demonstrations/p-001/${side}.png`];
  const built = status === "built";
  const d = {
    intent: ON, feature: "free-shipping", kind, title: "t", status, tools: [],
    captions: { before: saysBefore ? "The fee is 15." : "", after: saysAfter ? "The fee is 0." : " " },
    before: built && kind === "screenshot" && hasBefore ? file("before") : [],
    after: built && kind === "screenshot" && hasAfter ? file("after") : [],
    rows: built && kind === "examples" ? [{ input: "100", before: "15", after: "0", changed: true }] : [],
    steps: [{ step: "s", ok: built, missing: built ? "" : "a browser" }],
  };
  const p = { slug: "p-001", intents: [{ id: ON, feature: "free-shipping", status: "proposed", change: "modify" }], features: [{ feature: "free-shipping", change: "modify", intents: [ON] }] };
  try {
    checkDemonstrations(p, [{ intent: ON, feature: "free-shipping" }], { demonstrations: [d], tools: [] });
    return { accepted: true };
  } catch {
    return { accepted: false };
  }
}

/** Everything approved but one thread of this type: how the record reads it, and whether the proposal is ready. */
export function thread({ type, resolved }) {
  let r = reviewProposal(extracted(), "bruno").approveAll();
  for (const d of r.done().decisions) r = r.answer(d.id, d.recommended);
  let p = r.comment(ON, "Why 150?", type === "none" ? undefined : type).done();
  if (resolved) p = reviewProposal(p, "bruno").resolve("T1").done();
  const t = p.threads[0];
  return { counts: t.type ?? "change", named: t.by === "bruno" && t.comments[0].by === "bruno", ready: pendingProposal(p).length === 0 };
}

const ACT = {
  reply: (r) => r.reply("T1", "Because the current threshold loses money."),
  comment: (r) => r.comment(ON, "Another thing"),
  approve: (r) => r.approve(ON),
  amend: (r) => r.amend(ON, "Other text."),
  reject: (r) => r.reject(ON, "No."),
  resolve: (r) => r.resolve("T1"),
};
/** One action by an agent or a person on an intent with an open question. `ana` started the thread. */
export function agent({ by, action }) {
  const p = reviewProposal(extracted(), "ana").comment(ON, "Why 150?", "question").done();
  let after = p;
  let accepted = true;
  try {
    after = ACT[action](reviewProposal(p, by)).done();
  } catch {
    accepted = false;
  }
  const it = after.intents.find((i) => i.id === ON);
  return { accepted, named: after.threads.some((t) => t.comments.slice(t === after.threads[0] ? 1 : 0).some((c) => c.by === by)), approvals: it.approvals.length, resolved: after.threads[0].resolved };
}

/** The agent's reply after a new extraction kept or changed the intent's text. */
export function change({ rewritten }) {
  const p = reviewProposal(extracted(), "ana").comment(ON, "Say it is before discounts.", "change").done();
  const was = p.intents[0].description;
  if (rewritten) p.intents[0].description = `${was} The threshold is before discounts.`;
  const c = reviewProposal(p, "claude").reply("T1", "Done.").done().threads[0].comments.at(-1);
  return { shown: !!c.change, oldText: !!c.change?.some((x) => x.before === was), newText: !!c.change?.some((x) => x.after === p.intents[0].description) };
}
