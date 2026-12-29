// P-mudancas-em-feed's plugin side as subjects Lastro can prove: the hook lets an agent only reply under its own name,
// and the notice of a comment says whether to answer a question or to change the intent. The models are in docs/models/M-cf_*.json.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle } from "../scripts/lastro-plugin.mjs";
import { loadWorkspace, yamlOf } from "../scripts/lib.mjs";
import { keptNotice } from "../scripts/wake.mjs";

const P = "P-change";
const ENV = { LASTRO_HARNESS: "claude" };
const ON = `${P}.I-01`;

function withRepo(p, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-feed-"));
  try {
    mkdirSync(join(root, ".lastro", "proposals"), { recursive: true });
    writeFileSync(join(root, ".lastro.yaml"), yamlOf({ enabled: true, cli: "lastro" }, { review: { approvals: 1, submitterCanApprove: true } }));
    const save = () => writeFileSync(join(root, ".lastro", "proposals", `${P}.json`), JSON.stringify(p));
    save();
    return f({ root, ws: loadWorkspace(root, ENV), save });
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  }
}
const proposal = (threads) => ({
  lastro: "proposal/v1", id: P, slug: "change", name: "Change", description: "x", status: "open", submittedBy: "sam", prose: "x", baseline: "sha256:0", decisions: [], proofs: [], notPromised: [], supersedes: [], threads,
  intents: [{ id: ON, slug: "x", name: "First", description: "x", change: "modify", feature: "F-x", provability: "formal", source: { quote: "x" }, replaces: [], status: "proposed", approvals: [] }],
  features: [{ feature: "F-x", slug: "x", change: "modify", name: "x", before: "x", after: "y", intents: [ON] }], policy: { approvals: 1, submitterCanApprove: true },
});

const ARGS = { reply: 'T1 "Because of the fee."', comment: 'I-01 "Another thing"', approve: "I-01", amend: 'I-01 "Other text."', reject: 'I-01 "No."', resolve: "T1" };
export function gate({ by, action }) {
  return withRepo(proposal([]), ({ root }) => {
    const out = handle("PreToolUse", { cwd: root, session_id: "a", tool_name: "Bash", tool_input: { command: `lastro review ${P} --as ${by} ${action} ${ARGS[action]}` } }, ENV);
    return { denied: out.hookSpecificOutput?.permissionDecision === "deny" };
  });
}

export function notice({ by, type, reply }) {
  const who = by === "agent" ? "claude" : "rita";
  const comment = { by: who, text: "What about returns?" };
  const first = { id: "T1", on: ON, by: "rita", resolved: false, ...(type === "none" ? {} : { type }), comments: [{ by: "rita", text: "?" }] };
  const p = proposal(reply ? [first] : []);
  return withRepo(p, ({ ws, save }) => {
    keptNotice(ws); // what the agent knows before the comment
    if (reply) first.comments.push(comment);
    else p.threads.push({ ...first, by: who, comments: [comment] });
    save();
    const text = keptNotice(ws);
    return {
      woke: text !== "",
      saysQuestion: text.includes("(T1, a question)"),
      saysChange: text.includes("(T1, a change request)"),
      onlyAnswer: text.includes("Only answer each question above"),
      changesOnlyThat: text.includes("change only the intents cited there"),
      answersInThread: text.includes(`review ${P} --as claude reply <T>`),
    };
  });
}
