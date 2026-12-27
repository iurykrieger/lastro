// The plugin's side of P-iterate-on-drafts-and-amend-until-merged as subjects Lastro can prove: the real handle() from
// scripts/, on a throwaway repository whose `lastro` CLI is a stub. The stub lists one proposal (P-001, as the fixture
// below has it), records every command it gets, and starts the review UI when asked. The models are docs/models/M-dm_*.json.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle, waitingItems } from "../scripts/lastro-plugin.mjs";

const STUB = `const fs = require("fs");
const a = process.argv.slice(2);
fs.appendFileSync(process.env.LASTRO_STUB_LOG, a.filter((x, i) => a[i - 1] !== "--dir" && x !== "--dir").join(" ") + "\\n");
const p = fs.existsSync(process.env.LASTRO_STUB_P) ? JSON.parse(fs.readFileSync(process.env.LASTRO_STUB_P, "utf8")) : null;
if (a[0] === "status" && a[1] && !a[1].startsWith("--")) console.log(JSON.stringify({ status: "status", pending: p && !p.hash && p.status !== "draft" ? ["P-001.I-01"] : [] }));
else if (a[0] === "status") console.log(JSON.stringify({ status: "status", proposals: p ? [{ id: p.id, status: p.status }] : [] }));
else if (a[0] === "ui") console.log(JSON.stringify({ status: "ui", url: "http://127.0.0.1:5175/#/proposals/P-001", pid: 4242, port: 5175 }));
else console.log(JSON.stringify({ status: a[0] }));
`;
const GH = `console.log(JSON.stringify({ state: "OPEN" }));`;

const intent = { id: "P-001.I-01", description: "y is x", feature: "F-001", status: "proposed", approvals: [], provability: "formal", source: { quote: "y is x" }, replaces: [] };
const base = {
  id: "P-001", slug: "change", name: "Change", status: "open", policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana",
  intents: [intent], decisions: [], threads: [], proofs: [], notPromised: [],
  features: [{ feature: "F-001", slug: "rule", change: "add", name: "Rule", intents: [intent.id] }],
};

/** Runs f(env, commands) on a repository holding `proposal` (none: no proposal); commands() lists what the CLI was asked. */
function withRepo(proposal, plugin, state, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-drafts-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "proposals"), { recursive: true });
    mkdirSync(join(dir, "plugin"), { recursive: true });
    writeFileSync(join(root, "stub.cjs"), STUB);
    writeFileSync(join(root, "gh.cjs"), GH);
    writeFileSync(join(dir, "plugin.json"), JSON.stringify({ enabled: true, browser: "none", cli: `"${process.execPath}" "${join(root, "stub.cjs")}"`, ...plugin }));
    writeFileSync(join(dir, "config.json"), JSON.stringify({ models: {}, subjects: {}, review: { approvals: 1, submitterCanApprove: true } }));
    const file = join(dir, "proposals", "P-001.json");
    if (proposal) writeFileSync(file, JSON.stringify(proposal));
    if (state) writeFileSync(join(dir, "plugin", "state.json"), JSON.stringify(state));
    const log = join(root, "cli.log");
    process.env.LASTRO_STUB_LOG = log;
    process.env.LASTRO_STUB_P = file;
    const env = { LASTRO_HARNESS: "claude", LASTRO_BROWSER: "none", LASTRO_GH: `"${process.execPath}" "${join(root, "gh.cjs")}"` };
    const commands = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);
    return f({ root, env, commands });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// dm_hook: after a lastro command, the review UI starts only for a proposal out of draft, with something new waiting, the UI on.
export function hook({ draft, fresh, off }) {
  const proposal = { ...base, status: draft ? "draft" : "open", ...(draft ? { intents: [], features: [] } : {}) };
  const state = fresh ? undefined : { attempts: 0, dirty: false, proposalHash: null, reviewUi: { proposal: "P-001", waiting: waitingItems(proposal), mode: "ui" } };
  return withRepo(proposal, off ? { ui: false } : {}, state, ({ root, env, commands }) => {
    const out = handle("PostToolUse", { cwd: root, session_id: "s1", tool_name: "Bash", tool_input: { command: "lastro status" } }, env);
    const context = out.hookSpecificOutput?.additionalContext ?? "";
    return {
      started: commands().some((c) => c.startsWith("ui P-001")),
      waits: /wait for the user|, and wait|ask for the open decisions/.test(context),
    };
  });
}

const RULES = {
  "iterate-freely": "While the user is still brainstorming, iterate freely with them: no proposal for each idea and no review yet.",
  "at-most-a-draft": "At most keep the idea as a draft (",
  "no-review-no-wait": "A draft asks for no review and makes nobody wait: never open the review UI or wait for the user on one.",
  "propose-when-formal": "only once the plan is formal (the user settled it, or you leave plan mode); while its pull requests are not merged, later changes amend that same proposal.",
};

// dm_session_rules: the SessionStart context carries each rule for brainstorming.
export function sessionRules({ rule }) {
  return withRepo(undefined, {}, undefined, ({ root, env }) => {
    const context = handle("SessionStart", { cwd: root }, env).hookSpecificOutput?.additionalContext ?? "";
    return { present: context.includes(RULES[rule]) };
  });
}

// dm_gate: a source edit with the current proposal in `state`, its pull request merged (sealed) or open.
export function gate({ state, sealed }) {
  const run = { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] };
  const proposal =
    state === "none"
      ? undefined
      : {
          ...base,
          status: state === "draft" ? "draft" : "open",
          ...(state === "draft" ? { intents: [], features: [] } : {}),
          ...(state === "implementing" || state === "passed" ? { hash: "sha256:approved", proofs: [{ id: "P-001.PF-01", intent: intent.id, description: "y is x" }] } : {}),
          ...(state === "passed" ? { lastRun: run } : {}),
          pullRequests: [{ url: "https://example.com/pr/1", state: sealed ? "merged" : "open" }],
        };
  const st = state === "passed" ? { attempts: 0, dirty: false, proposalHash: "sha256:approved" } : undefined;
  return withRepo(proposal, {}, st, ({ root, env }) => {
    writeFileSync(join(root, "fee.js"), "");
    const out = handle("PreToolUse", { cwd: root, tool_name: "Write", tool_input: { file_path: join(root, "fee.js"), content: "x" } }, env);
    const reason = out.hookSpecificOutput?.permissionDecisionReason ?? "";
    const allowEdit = out.hookSpecificOutput?.permissionDecision !== "deny";
    const says = allowEdit
      ? "none"
      : /so this edit amends it/.test(reason)
        ? "amend"
        : /is still a draft|the review is not done/.test(reason)
          ? "review"
          : /proofs are derived/.test(reason)
            ? "derive"
            : /Lastro needs the intents of this change|so this edit is a new change/.test(reason)
              ? "new"
              : "none";
    return { allowEdit, says };
  });
}

// dm_plan: leaving plan mode keeps the plan as a draft and reminds the agent to propose it; other tools draft nothing.
export function plan({ tool }) {
  return withRepo(undefined, {}, undefined, ({ root, env, commands }) => {
    const input = tool === "ExitPlanMode" ? { tool_input: {}, tool_response: { plan: "# Members ship free\n\nMembers never pay shipping." } } : tool === "update_plan" ? { tool_input: { plan: [{ step: "edit fee", status: "pending" }] } } : { tool_input: { file_path: "x" } };
    const out = handle("PostToolUse", { cwd: root, tool_name: tool, ...input }, env);
    const context = out.hookSpecificOutput?.additionalContext ?? "";
    return {
      draft: commands().some((c) => c.startsWith("draft ")) && existsSync(join(root, "docs", "proposals", "P-members-ship-free.md")),
      reminder: / propose /.test(context),
    };
  });
}

// dm_autolink: gh pr create that succeeded (its url on stdout), one that failed, or another command.
export function autoLink({ cmd }) {
  return withRepo({ ...base }, {}, undefined, ({ root, env, commands }) => {
    const input =
      cmd === "other"
        ? { tool_input: { command: "git push -u origin topic" }, tool_response: { stdout: "https://github.com/acme/app/pull/12\n" } }
        : { tool_input: { command: "gh pr create --draft --title x" }, tool_response: cmd === "gh-pr-create-ok" ? { stdout: "https://github.com/acme/app/pull/12\n", stderr: "" } : { stdout: "", stderr: "GraphQL: error", exit_code: 1 } };
    handle("PostToolUse", { cwd: root, tool_name: "Bash", ...input }, env);
    return { linked: commands().some((c) => c.startsWith("link P-001 ") && c.includes("https://github.com/acme/app/pull/12")) };
  });
}
