#!/usr/bin/env node
// Entry point for the Lastro plugin, in Claude Code and in Codex.
//
//   node lastro-plugin.mjs hook <Event>     a harness hook: event JSON on stdin, hook JSON on stdout
//   node lastro-plugin.mjs board [--line]   print the progress board (or one line, e.g. for a status line)
//   node lastro-plugin.mjs wait             Claude Code's background Stop hook: exits 2 with a notice when a reviewer acts
//   node lastro-plugin.mjs prove            build (if configured), prove, and print the board
//
// Both harnesses send the same hook fields (hook_event_name, cwd, tool_name, tool_input, stop_hook_active)
// and read the same answers (hookSpecificOutput.permissionDecision, additionalContext, decision/reason,
// systemMessage), so one script serves both.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  allowsCodeEdits,
  runCli,
  classify,
  editedPaths,
  evidenceDue,
  isLastroCommand,
  installedVersion,
  agentActions,
  isReviewCommand,
  isSealed,
  loadWorkspace,
  refreshPullRequests,
  olderThan,
  repoPluginVersion,
  nextStep,
  notationOf,
  readProposal,
  readState,
  renderBoard,
  renderLine,
  renderReview,
  shellQuote,
  snapshot,
  writeState,
} from "./lib.mjs";
import { SHELL_TOOLS, answerRule, answeredInChat, citeRule, demonstrationsLine, documentDue, documentLine, markPosted, recordMessage } from "./chat.mjs";
import { endWait, keptNotice, recordOwn, waitForReview } from "./wake.mjs";

/** Codex sets PLUGIN_ROOT for plugin hooks (and CLAUDE_PLUGIN_ROOT for compatibility); Claude Code does not. */
export const harnessOf = (input, env = process.env) => env.LASTRO_HARNESS ?? (env.PLUGIN_ROOT || input.turn_id !== undefined ? "codex" : "claude");

/**
 * One line when the installed plugin is older than the one this repository publishes, else null. Hooks reload only in
 * a new session, so the line says to start one. LASTRO_PLUGIN_ROOT points at another installed copy (tests).
 */
export function staleLine(ws, harness, env = process.env) {
  const installed = installedVersion(env.LASTRO_PLUGIN_ROOT || undefined);
  const repo = repoPluginVersion(ws.root);
  if (!installed || !repo || !olderThan(installed, repo)) return null;
  const update = harness === "codex" ? "Update the lastro plugin in Codex" : "Update it with `claude plugin marketplace update lastro && claude plugin update lastro@lastro`";
  return `Lastro: the installed plugin is ${installed}, older than this repository's ${repo}. ${update}, then start a new session (hooks reload only there).`;
}

const denyTool = (reason) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });
const ask = (reason) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason } });

/**
 * Why a source edit waits, and what the agent does now. This is where intents get extracted in every mode
 * (plan mode, auto mode, an informal plan or none): the first attempt to edit source code is the trigger.
 */
export function gateReason(ws, s, paths) {
  const cli = ws.config.cli;
  const extract = [
    `Before editing ${paths.join(", ")}, Lastro needs the intents of this change, reviewed by the user:`,
    `1. Write the change you are about to make as prose in docs/proposals/<slug>.md: the behavior that must hold after it, from the user's request and your plan (formal or not). No code.`,
    `2. Run \`${cli} propose docs/proposals/<slug>.md\` (exit 3: answer the handoff request with your own model and run it again). It becomes a proposal with that slug and a number (P12), its intents changing the features in docs/features/.`,
    `3. The plugin then opens the proposal in the review UI, where the user answers each decision and approves, requests changes or rejects each intent; tell the user and wait. If the UI cannot start, ask them in the chat instead (lastro \`propose\` skill). Then \`${cli} derive <slug>\`.`,
  ];
  switch (s.phase) {
    case "no-workspace":
      return `Lastro: this repository is not set up yet. ${nextStep(s)}`;
    case "no-proposal":
      return s.features?.length
        ? extract.join("\n")
        : [...extract, `No feature is recorded yet: if this repository already has code, first record what it does today with \`${cli} scan\` and \`${cli} bootstrap\` (lastro \`bootstrap\` skill), so the change's intents are read against it.`].join("\n");
    case "draft":
      return `Lastro: ${s.proposal.slug} is still a draft, so no code yet. ${nextStep(s)}\n\n${renderLine(s)}`;
    case "passed":
      if (!isSealed(s.proposal))
        return [
          `Lastro: every proof of ${s.proposal.slug} passes and its pull requests are not merged, so this edit amends it: no new proposal.`,
          `1. Change its prose in docs/proposals/${s.proposal.slug}.md to say the behavior after this edit too.`,
          `2. Run \`${cli} propose docs/proposals/${s.proposal.slug}.md\` again: it is re-extracted under the same slug and number as its next revision, and the review keeps what did not change.`,
          `3. The user reviews what changed in the review UI; then \`${cli} derive ${s.proposal.slug}\`.`,
        ].join("\n") + `\n\n${renderLine(s)}`;
      return [`Lastro: ${s.proposal.slug} is sealed (its pull requests are merged), so this edit is a new change.`, ...extract.slice(1)].join("\n") + `\n\n${renderLine(s)}`;
    case "review-pending":
      return `Lastro: the review is not done. ${nextStep(s)}\nPending: ${s.pending.join("; ")}.\n\n${renderLine(s)}`;
    default:
      return `Lastro: no code before the proposal's proofs are derived. ${nextStep(s)}\n\n${renderLine(s)}`;
  }
}

/**
 * Saves a plan as the prose of a new proposal, `docs/proposals/<slug>.md`, the slug taken from its first heading.
 * `lastro propose` on that file names the proposal `<slug>`. An earlier proposal is never overwritten: a taken slug
 * gets a number after it, unless it is a draft, which the plan updates.
 */
/** Whether a tool's answer says its command was stopped or exited with an error. */
const failed = (r) => !!r && (!!r.interrupted || (typeof r.exit_code === "number" && r.exit_code !== 0) || (typeof r.exitCode === "number" && r.exitCode !== 0));

/** The pull request a `gh pr create` printed, when it succeeded: its url on stdout. */
export function prCreated(response) {
  if (!response || failed(response)) return undefined;
  const out = typeof response === "string" ? response : [response.stdout, response.output, response.aggregated_output].filter((x) => typeof x === "string").join("\n");
  return out.match(/https:\/\/\S+\/pull\/\d+/)?.[0];
}

export function saveProposal(ws, plan) {
  const title = (plan.match(/^#+\s*(.+)$/m)?.[1] ?? plan.trim().split("\n")[0]).trim();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "") || "plan";
  const dir = ws.doc("proposals");
  mkdirSync(dir, { recursive: true });
  // A draft of the same name is the same plan, iterated: it is updated, never numbered.
  const draftOf = (s) => readProposal(ws, s)?.status === "draft";
  const taken = (s) => !draftOf(s) && (readProposal(ws, s) || [`${s}.md`, `P-${s}.md`].some((f) => existsSync(join(dir, f))));
  let free = slug;
  for (let n = 2; taken(free); n++) free = `${slug}-${n}`;
  const file = join(dir, `${free}.md`);
  writeFileSync(file, plan.trim() + "\n");
  return relative(ws.root, file);
}

/** Builds and proves; records the result in the plugin state. */
/**
 * Builds and proves; records the result in the plugin state. While it runs, `.lastro/plugin/progress.jsonl`
 * holds the live events (`build`, then the CLI's `prove --stream` lines), which the Claude Code mod draws, and
 * `.lastro/plugin/notation.json` each of the proposal's proofs in the readable notation, which the mod shows when a
 * proof is opened.
 */
export function prove(ws, proposal = "") {
  // Without "prove", no extra arguments: the CLI finds the code under proof from the subjects in docs/subjects/.
  const extra = ws.config.prove ? `${ws.config.prove} ` : "";
  const progress = join(ws.dir, "plugin", "progress.jsonl");
  mkdirSync(dirname(progress), { recursive: true });
  const line = (e) => JSON.stringify({ ...e, at: new Date().toISOString() }) + "\n";
  writeFileSync(progress, line({ event: "build", command: ws.config.build ?? null }));
  writeNotation(ws, proposal);
  if (ws.config.build) {
    const b = spawnSync(ws.config.build, { cwd: ws.root, shell: true, encoding: "utf8", timeout: 600_000 });
    if (b.status !== 0) {
      const error = `The build failed (\`${ws.config.build}\`):\n${(b.stderr || b.stdout).trim().slice(-4000)}`;
      appendFileSync(progress, line({ event: "result", ok: false, error }));
      return { ok: false, error };
    }
  }
  // The CLI appends its stream straight to the file, so the events land as they happen.
  const command = `${ws.config.cli} prove ${proposal ? `${proposal} ` : ""}${extra}--stream --dir ${JSON.stringify(ws.dir)} >> ${JSON.stringify(progress)}`;
  const r = spawnSync(command, { cwd: ws.root, shell: true, encoding: "utf8", timeout: 600_000 });
  const lines = readFileSync(progress, "utf8").trim().split("\n");
  let body;
  try {
    body = JSON.parse(lines.at(-1));
  } catch {
    body = {};
  }
  if (body.event !== "result" || body.error || r.status === 2) {
    const error = `\`${ws.config.cli} prove ${proposal ? `${proposal} ` : ""}${extra}--stream\` failed: ${body.error ?? (r.stderr || "no result").trim().slice(-4000)}`;
    if (body.event !== "result") appendFileSync(progress, line({ event: "result", ok: false, error }));
    return { ok: false, error };
  }
  const state = readState(ws);
  writeState(ws, { ...state, dirty: false });
  return { ok: body.ok === true, body };
}

/** `.lastro/plugin/notation.json`: { proposal, proofs: { <proof slug>: <notation> } }, from `lastro show`. */
export function writeNotation(ws, proposal) {
  const p = readProposal(ws, proposal);
  const proofs = {};
  for (const x of p?.proofs ?? []) {
    const text = notationOf({ ws }, x.slug);
    if (text !== undefined) proofs[x.slug] = text;
  }
  writeFileSync(join(ws.dir, "plugin", "notation.json"), JSON.stringify({ proposal: p?.slug ?? null, proofs }, null, 2) + "\n");
}

/** What the agent of this session last got from the plugin (kept in .lastro/plugin/state.json). */
function seen(ws, input) {
  const c = readState(ws).context;
  return c && c.session === (input.session_id ?? "") ? c : {};
}

function remember(ws, input, patch) {
  const state = readState(ws);
  const session = input.session_id ?? "";
  const before = state.context?.session === session ? state.context : {};
  writeState(ws, { ...state, context: { ...before, ...patch, session } });
}

/** The proposal's intents and decisions, without their review state: a new key means a new review to show. */
function proposalKey(s) {
  const p = s.proposal;
  return JSON.stringify([p.slug, (p.intents ?? []).map((i) => [i.id, i.description]), (p.decisions ?? []).map((d) => d.id)]);
}

/** What waits for the reviewer: each open decision and each intent not yet approved or rejected, with its wording. */
export function waitingItems(p) {
  const required = Math.max(1, Number(p?.policy?.approvals ?? 1));
  const approvals = (i) => (i.approvals ?? []).filter((a) => p.policy?.submitterCanApprove !== false || a !== p.submittedBy).length;
  return [
    ...(p?.decisions ?? []).filter((d) => d.chosen === undefined || d.chosen === null).map((d) => `${d.id}|${d.question}`),
    ...(p?.intents ?? []).filter((i) => i.status !== "rejected" && !((i.status === "approved" || i.status === "amended") && approvals(i) >= required)).map((i) => `${i.id}|${i.description}`),
  ];
}

/** `lastro ui <P>`: the review UI's address (a running server is reused), or why it cannot start. */
export function startReviewUi(ws, id) {
  const r = runCli(ws, `ui ${id}`, { timeout: 30_000 });
  if (r.code === 0 && typeof r.body.url === "string") return { url: r.body.url, pid: r.body.pid };
  return { error: r.body.error ?? `\`${r.command}\` exited ${r.code}` };
}

/**
 * Who opens the page: "agent" (the browser built into the agent's app, such as the Claude Desktop app's), "system"
 * (the hook opens the system's default browser) or "none" (the user opens the address). LASTRO_BROWSER or `browser`
 * under `plugin` in .lastro.yaml; by default "agent" in the Claude Desktop app and "system" everywhere else.
 */
export function browserOf(ws, env = process.env) {
  const v = env.LASTRO_BROWSER ?? ws.config.browser;
  if (v === "agent" || v === "system" || v === "none") return v;
  return /desktop/i.test(env.CLAUDE_CODE_ENTRYPOINT ?? "") ? "agent" : "system";
}

/**
 * Opens the address in the system's default browser, or with LASTRO_OPEN, a command that gets the address as its last
 * argument. That command runs through the platform's shell (cmd.exe on Windows, /bin/sh elsewhere), as the CLI does,
 * so it needs no sh on the PATH; the address goes quoted, so # ? & reach it intact.
 */
export function openInBrowser(url, env = process.env) {
  const [cmd, args, shell] = env.LASTRO_OPEN
    ? [`${env.LASTRO_OPEN} ${shellQuote(url)}`, [], true]
    : process.platform === "darwin"
      ? ["open", [url], false]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url], false]
        : ["xdg-open", [url], false];
  try {
    const r = spawnSync(cmd, args, { shell, stdio: "ignore", timeout: 10_000, windowsHide: true });
    return r.status === 0;
  } catch {
    return false;
  }
}

const SOURCES = { env: "LASTRO_REVIEWER", github: "the GitHub CLI's signed-in account", git: "git's user.name" };

/** One line on who will be recorded as the reviewer (`lastro whoami`): the name and where it came from. */
export function reviewerLine(ws) {
  const r = runCli(ws, "whoami", { timeout: 30_000 });
  const who = typeof r.body.reviewer === "string" ? r.body.reviewer : "";
  if (r.code !== 0 || !who) return "No reviewer was found on this machine: the user signs in to the GitHub CLI (`gh auth login`), or sets git's user.name, before reviewing.";
  return `Reviewer: ${who} (from ${SOURCES[r.body.source] ?? r.body.source}); each answer is recorded as theirs.`;
}

/** Prints the review as text, for a chat without images. */
const REVIEW_TEXT = `node "${fileURLToPath(import.meta.url).replace(/\\/g, "/")}" review`;

/** The review in the chat: when the review UI is off (`"ui": false`) or cannot start. */
function chatReview(ws, input, s, line, uiError) {
  const key = proposalKey(s);
  const post = [demonstrationsLine(ws, s.proposal), documentLine(ws, s.proposal, REVIEW_TEXT)].filter(Boolean).join("\n");
  const why = uiError ? `\n\n(The review UI could not start: ${uiError}. The review goes through the chat instead.)` : "";
  if (seen(ws, input).review === key) {
    // The same proposal, one more answer recorded: a one-line update, not the whole review again.
    remember(ws, input, { line });
    return { systemMessage: renderBoard(s), hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: post ? `${line}.\n${post}` : `${line}.` } };
  }
  // A new or re-extracted proposal: the review goes to the user as the plugin renders it, once.
  remember(ws, input, { line, review: key });
  // Shown as text: an answer from now on is about this version. The document still to publish stays so.
  markPosted(ws, input, s.proposal, false);
  return {
    systemMessage: uiError ? `${renderBoard(s)}\n\nThe review UI could not start: ${uiError}` : renderBoard(s),
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: `Show the user this review exactly as written (Markdown), then ask for the open decisions and each intent:\n\n${renderReview(s)}\n\n${reviewerLine(ws)}${why}\n\n${[post, answerRule(ws, s.proposal.slug), citeRule(ws, s.proposal.slug)].filter(Boolean).join("\n")}`,
    },
  };
}

export function handle(event, input, env = process.env) {
  const ws = loadWorkspace(input.cwd ?? process.cwd(), env);
  if (!ws || !ws.config.enabled) return {}; // the repository does not use the plugin, or turned it off
  const harness = harnessOf(input, env);
  // Any event but the stop itself: this conversation works again, or closed, so it no longer waits for the reviewer.
  if (event !== "Stop") endWait(ws, input.session_id);

  switch (event) {
    case "SessionStart": {
      // Once per session (and again after a compaction): the rules and the full board.
      const first = snapshot(ws);
      const s = first.proposal && refreshPullRequests(ws, first.proposal, env) ? snapshot(ws) : first;
      remember(ws, input, { line: renderLine(s), review: null });
      const kept = keptNotice(ws);
      const stale = staleLine(ws, harness, env);
      const context = [
        ...(stale ? [stale, ""] : []),
        "This repository uses Lastro: every change in behavior goes through reviewed intents before any code is written.",
        "Intents are the code review. You are the author: write the proposal, never approve it. The user reviews it like a pull request.",
        "The application is its features (docs/features/); every change is a proposal whose intents add, change or remove them.",
        "Before you edit any source file, in any mode (plan mode, auto mode, a quick fix), write the change as a proposal and start the user's review: lastro `propose` skill.",
        "While the user is still brainstorming, iterate freely with them: no proposal for each idea and no review yet.",
        `At most keep the idea as a draft (\`${ws.config.cli} draft docs/proposals/<slug>.md\`): prose only, which you update as the discussion moves.`,
        "A draft asks for no review and makes nobody wait: never open the review UI or wait for the user on one.",
        `Run \`${ws.config.cli} propose\` only once the plan is formal (the user settled it, or you leave plan mode); while its pull requests are not merged, later changes amend that same proposal.`,
        citeRule(ws),
        "",
        renderBoard(s),
        ...(kept ? ["", kept] : []),
      ].join("\n");
      return { ...(stale ? { systemMessage: stale } : {}), hookSpecificOutput: { hookEventName: event, additionalContext: context } };
    }
    case "UserPromptSubmit": {
      recordMessage(ws, input);
      // Every prompt stays in the conversation, so this adds one short line, and only when the board moved since the
      // agent last saw it in this session.
      const line = renderLine(snapshot(ws));
      const kept = keptNotice(ws);
      const moved = seen(ws, input).line !== line;
      if (!moved && !kept) return {};
      remember(ws, input, { line });
      const reminder = `${line}. Reminder: you author Lastro proposals and never approve them; extract the intents before the first source edit (lastro \`propose\` skill).`;
      const context = [moved && reminder, kept].filter(Boolean).join("\n\n");
      return { hookSpecificOutput: { hookEventName: event, additionalContext: context } };
    }

    case "PreToolUse": {
      const tool = input.tool_name ?? "";
      if (SHELL_TOOLS.includes(tool)) {
        const cmd = String(input.tool_input?.command ?? "");
        const mine = agentActions(cmd);
        if (mine.some((a) => a !== "reply")) return denyTool("An agent cannot review its own proposal: `--as` must name the person who reviewed it. Under its own name an agent only answers a comment (`reply <T> <text>`).");
        if (mine.length === 1 && !/[\n;&|]/.test(cmd.replace(/"[^"]*"|'[^']*'/g, ""))) return {}; // its own answer: no review to confirm
        if (!isReviewCommand(cmd)) return {};
        // The review is the user's: in Claude Code the permission prompt is that click, unless this conversation already
        // received the answer it records. Codex asks per its approval policy.
        if (harness === "claude" && answeredInChat(ws, input, cmd, readProposal)) return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "Lastro: this answer is in a message this conversation received after the current version was posted." } };
        return harness === "claude" ? ask(`Lastro review: this records YOUR review of the intents (like approving a pull request). Allow only if you made this call.\n${cmd}`) : {};
      }
      const paths = editedPaths(input.tool_input);
      if (!paths.length) return {};
      // Every denied edit ends with the stale-plugin line, so a gate an old copy got wrong says why.
      const stale = staleLine(ws, harness, env);
      const deny = (reason) => denyTool(stale ? `${reason}\n\n${stale}` : reason);
      const kinds = paths.map((p) => [p, classify(ws, input.cwd ?? ws.root, p)]);
      const generated = kinds.filter(([, k]) => k === "generated").map(([p]) => p);
      if (generated.length) return deny(`${generated.join(", ")} ${generated.length > 1 ? "are" : "is"} written only by the Lastro CLI. Run the CLI command instead of editing it.`);
      if (kinds.some(([, k]) => k === "config")) return harness === "claude" ? ask("This changes how Lastro gates and proves this repository (.lastro.yaml).") : deny("Only the user changes .lastro.yaml.");
      if (!kinds.some(([, k]) => k === "code")) return {};
      const was = snapshot(ws);
      // Only a passed proposal's seal changes the answer: its pull requests' states are read again then.
      const s = was.phase === "passed" && refreshPullRequests(ws, was.proposal, env) ? snapshot(ws) : was;
      // Code edits belong to an approved proposal whose proofs are not passing yet (under `none`, to an approved one
      // not yet applied). Anything else is a new change.
      if (allowsCodeEdits(s.phase, ws.enforcement)) return {};
      const code = kinds.filter(([, k]) => k === "code").map(([p]) => p);
      return deny(gateReason(ws, s, code));
    }

    case "PostToolUse": {
      const tool = input.tool_name ?? "";
      if (tool === "ExitPlanMode") {
        // Claude Code's plan mode: the approved plan becomes the proposal's draft right away.
        const plan = input.tool_response?.plan ?? input.tool_input?.plan;
        if (typeof plan !== "string" || !plan.trim()) return {};
        const file = saveProposal(ws, plan);
        // The plan is kept as a draft: prose only, nothing to review until the agent proposes it.
        runCli(ws, `draft ${shellQuote(join(ws.root, file))}`);
        return {
          hookSpecificOutput: {
            hookEventName: "PostToolUse",
            additionalContext: `Lastro saved this plan as a draft proposal, ${file}. Before editing any source file, rewrite it there as behavior (what must be true after the change, no code), run \`${ws.config.cli} propose ${file}\`, and start the user's review (lastro \`propose\` skill).`,
          },
          systemMessage: `Lastro: plan saved as the draft ${file}; its intents come next, then your review.`,
        };
      }
      if (tool === "update_plan") {
        // Codex's step list: a reminder that the plan goes through Lastro before the first edit.
        return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `Lastro: before the first source edit of this plan, write the change as prose in docs/proposals/<slug>.md, run \`${ws.config.cli} propose\` on it, and start the user's review (lastro \`propose\` skill).` } };
      }
      if (SHELL_TOOLS.includes(tool)) {
        const command = String(input.tool_input?.command ?? "");
        // D1: a pull request `gh pr create` opened is linked to the current proposal.
        if (/\bgh\s+pr\s+create\b/.test(command)) {
          const url = prCreated(input.tool_response);
          if (!url) return {};
          const s = snapshot(ws);
          if (!s.proposal) return {};
          const r = runCli(ws, `link ${s.proposal.slug} ${shellQuote(url)}`);
          return r.code === 0 ? { systemMessage: `Lastro: linked ${url} to ${s.proposal.slug}.` } : {};
        }
        if (!isLastroCommand(command)) return {};
        recordOwn(ws, command);
        const s = snapshot(ws);
        // The document was just written: what is published from now on is this version.
        const shared = /\bshare\b/.test(command) && !/--(intents|at)\b/.test(command) && !failed(input.tool_response) ? command.match(/\bshare\s+["']?([a-z0-9-]+)/i)?.[1] : undefined;
        if (shared && readProposal(ws, shared)) markPosted(ws, input, readProposal(ws, shared), true);
        // systemMessage is shown to the user only; additionalContext is what costs the agent tokens.
        if (s.phase !== "review-pending") {
          // The evidence review is about intents too: the rule goes with it, once per session.
          const due = s.phase === "passed" ? evidenceDue(s.proposal) : { signoffs: [], unexpected: [], changesRequested: [] };
          const cite = [...due.signoffs, ...due.unexpected, ...due.changesRequested].length > 0 && seen(ws, input).cited !== s.proposal.slug;
          if (cite) remember(ws, input, { cited: s.proposal.slug });
          const context = [cite && nextStep(s), cite && citeRule(ws, s.proposal.slug), s.proposal && documentLine(ws, s.proposal, REVIEW_TEXT)].filter(Boolean).join("\n");
          return { systemMessage: renderBoard(s), ...(context ? { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: context } } : {}) };
        }
        const line = renderLine(s);
        // Something new waits for review (a new proposal, a re-extraction, intents sent back): open it in the review UI.
        const waiting = waitingItems(s.proposal);
        const before = readState(ws).reviewUi;
        const fresh = before?.proposal !== s.proposal.slug || waiting.some((k) => !(before.waiting ?? []).includes(k));
        const keep = (mode) => writeState(ws, { ...readState(ws), reviewUi: { proposal: s.proposal.slug, waiting, mode } });
        if (ws.config.ui === false) {
          keep("chat");
          return chatReview(ws, input, s, line);
        }
        if (!fresh) {
          keep(before.mode);
          if (before.mode !== "ui") return chatReview(ws, input, s, line);
          remember(ws, input, { line });
          return { systemMessage: renderBoard(s), hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: [`${line}. The review is open in the review UI; wait for the user.`, demonstrationsLine(ws, s.proposal), documentLine(ws, s.proposal, REVIEW_TEXT)].filter(Boolean).join("\n") } };
        }
        const ui = startReviewUi(ws, s.proposal.slug);
        keep(ui.error ? "chat" : "ui");
        if (ui.error) return chatReview(ws, input, s, line, ui.error);
        remember(ws, input, { line, review: proposalKey(s) });
        const browser = browserOf(ws, env);
        const opened = browser === "system" && openInBrowser(ui.url, env);
        const where =
          browser === "agent"
            ? `Open ${ui.url} in the browser built into your app (the Claude Desktop app's browser, for example) so the user sees it.`
            : opened
              ? `Lastro opened ${ui.url} in the user's default browser.`
              : `Ask the user to open ${ui.url} in a browser.`;
        const reviewer = reviewerLine(ws);
        return {
          systemMessage: `${renderBoard(s)}\n\nReview ${s.proposal.slug} in the review UI: ${ui.url}\n${reviewer}`,
          hookSpecificOutput: {
            hookEventName: "PostToolUse",
            additionalContext: [
              `Lastro started the review UI for ${s.proposal.slug}: ${ui.url}`,
              reviewer,
              where,
              demonstrationsLine(ws, s.proposal),
              `Then tell the user in one line that the review of ${s.proposal.slug} is open in the review UI, with the address, and wait; name the reviewer above in the same line. The user answers the decisions and the intents in the UI, which records each one as theirs.`,
              documentLine(ws, s.proposal, REVIEW_TEXT),
              answerRule(ws, s.proposal.slug),
              citeRule(ws, s.proposal.slug),
              harness === "claude"
                ? "End your turn then: each thing the user does in the review wakes you with a notice of what they did and the next step, so never ask them to say they are done. Until the proofs are derived source edits stay blocked."
                : `When they say they are done, run \`${ws.config.cli} status ${s.proposal.slug}\`: once it is approved, derive the proofs. Until then source edits stay blocked.`,
            ].filter(Boolean).join("\n"),
          },
        };
      }
      const paths = editedPaths(input.tool_input);
      if (paths.some((p) => classify(ws, input.cwd ?? ws.root, p) === "code")) writeState(ws, { ...readState(ws), dirty: true });
      return {};
    }

    case "Stop": {
      let s = snapshot(ws);
      // Under enforcement `none` the proofs are not run when the agent stops.
      if (ws.enforcement === "none" || !["implementing", "failed", "passed"].includes(s.phase)) return { systemMessage: renderBoard(s) };
      const state = readState(ws);
      const proposalHash = s.proposal.hash;
      const attempts = state.proposalHash === proposalHash ? state.attempts : 0;
      if (s.phase === "passed" && !state.dirty) {
        writeState(ws, { ...state, proposalHash, attempts: 0 });
        return { systemMessage: renderBoard(s) };
      }
      const r = prove(ws, s.proposal.slug);
      s = snapshot(ws, s.proposal.slug); // the run just proved: once it passes, the next edit looks at the others again
      if (r.ok) {
        writeState(ws, { ...readState(ws), proposalHash, attempts: 0 });
        // The run changed what the published document shows: the agent updates it before it stops, asked once.
        const version = s.proposal?.document && documentDue(ws, s.proposal);
        if (version && readState(ws).documentAsked !== version) {
          writeState(ws, { ...readState(ws), documentAsked: version });
          return { decision: "block", reason: `Lastro: the proofs passed. ${documentLine(ws, s.proposal, REVIEW_TEXT)}`, systemMessage: renderBoard(s) };
        }
        return { systemMessage: renderBoard(s) };
      }
      // A bootstrap's proofs describe the code as it is: a failure goes to the user's review, never back to the code.
      if (s.proposal.origin?.kind === "bootstrap") {
        writeState(ws, { ...readState(ws), proposalHash, attempts: 0 });
        return { systemMessage: `${renderBoard(s)}\n\n${nextStep(s)}` };
      }
      // Under `warn` the failures are shown, and the agent is not sent back.
      if (ws.enforcement === "warn") {
        writeState(ws, { ...readState(ws), proposalHash, attempts: 0 });
        return { systemMessage: `${renderBoard(s)}\n\nLastro (enforcement warn): proofs failed; the change can still be applied.\n${r.error ?? r.body.feedback ?? ""}`.trimEnd() };
      }
      const max = Number(ws.config.maxIterations);
      if (attempts >= max) {
        writeState(ws, { ...readState(ws), proposalHash, attempts });
        return { systemMessage: `${renderBoard(s)}\n\nThe proofs still fail after ${max} attempts: over to you.` };
      }
      writeState(ws, { ...readState(ws), proposalHash, attempts: attempts + 1 });
      const feedback = r.error ?? r.body.feedback;
      const file = relative(ws.root, ws.file(join("proposals", `${s.proposal.slug}.json`)));
      return {
        decision: "block",
        reason: `Lastro proofs failed (attempt ${attempts + 1} of ${max}). Read the approved intents and the resulting features in ${file} and fix the code; do not change the proposal or the features. A failing feature proof is a regression: behavior this change must keep.\n\n${feedback}`,
        systemMessage: renderBoard(s),
      };
    }
  }
  return {};
}

/**
 * The background Stop hook of Claude Code (`asyncRewake`): exit code 2 resumes the idle conversation with the notice.
 * Codex has no such hook, so there the notice is kept for the next message; so it is for `claude -p` and the Agent SDK
 * (CLAUDE_CODE_ENTRYPOINT "sdk-..."), where the process would not end before this wait does.
 */
export async function wait(input, env = process.env, opts = {}) {
  const ws = loadWorkspace(input.cwd ?? process.cwd(), env);
  if (!ws || !ws.config.enabled || harnessOf(input, env) !== "claude" || /^sdk-/.test(env.CLAUDE_CODE_ENTRYPOINT ?? "")) return "";
  return waitForReview(ws, input.session_id, opts);
}

async function main(argv) {
  const [cmd, arg] = argv;
  if (cmd === "hook" || cmd === "wait") {
    let input = {};
    try {
      input = JSON.parse(readFileSync(0, "utf8") || "{}");
    } catch {
      /* no input */
    }
    if (cmd === "wait") {
      const parent = process.ppid;
      // A session killed without its SessionEnd leaves this process behind: its stderr is closed (an empty write fails
      // on Windows) or its parent is another one. ponytail: under a shell that outlives the session, only the notice finds out.
      const listening = () => {
        try {
          writeSync(2, "");
          return process.ppid === parent;
        } catch {
          return false;
        }
      };
      return (await wait(input, process.env, { tell: (text) => writeSync(2, text + "\n"), listening })) ? 2 : 0;
    }
    let out;
    try {
      out = handle(arg ?? input.hook_event_name, input);
    } catch (e) {
      out = { systemMessage: `Lastro plugin error: ${e.message}` }; // never break the session
    }
    process.stdout.write(JSON.stringify(out) + "\n");
    return 0;
  }
  const ws = loadWorkspace(process.cwd());
  if (!ws) {
    process.stderr.write("No .lastro.yaml in this repository or above it.\n");
    return 2;
  }
  if (cmd === "board") {
    const s = snapshot(ws);
    process.stdout.write((argv.includes("--line") ? renderLine(s) : renderBoard(s)) + "\n");
    return s.phase === "passed" ? 0 : 1;
  }
  if (cmd === "review") {
    process.stdout.write(renderReview(snapshot(ws)) + "\n");
    return 0;
  }
  if (cmd === "prove") {
    const r = prove(ws, snapshot(ws).proposal?.slug);
    if (r.error) process.stderr.write(r.error + "\n");
    process.stdout.write(renderBoard(snapshot(ws)) + "\n");
    return r.ok ? 0 : 1;
  }
  process.stderr.write("usage: lastro-plugin.mjs hook <Event> | wait | board [--line] | review | prove\n");
  return 2;
}

const invoked = (() => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invoked) process.exitCode = await main(process.argv.slice(2));
