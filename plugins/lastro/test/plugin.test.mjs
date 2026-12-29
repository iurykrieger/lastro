// The plugin's hooks and board, driven through the real `lastro` CLI on the docs' shipping example.
// Needs the TypeScript SDK built (`npm run build -w lastro`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { browserOf, handle, openInBrowser, reviewerLine } from "../scripts/lastro-plugin.mjs";
import { classify, editedPaths, yamlOf, globToRegExp, isReviewCommand, loadWorkspace, readProposal, renderBoard, renderLine, currentOf, renderReview, runCli, shellQuote, snapshot, tally, wordDiff, wrap } from "../scripts/lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const example = join(repo, "apps", "docs", "examples", "shipping");
const cliJs = join(repo, "sdks", "typescript", "dist", "src", "cli.js");
const plugin = join(here, "..", "scripts", "lastro-plugin.mjs");
const skip = !existsSync(cliJs) && "build the TS SDK first: npm run build -w lastro";

delete process.env.ANTHROPIC_API_KEY; // the LLM steps go through the handoff, answered from the example
// No built review app by default, so `lastro ui` cannot start and the review falls back to the chat; the review UI's
// own tests point LASTRO_REVIEW_APP at a stand-in app.
process.env.LASTRO_REVIEW_APP = join(tmpdir(), "lastro-no-review-app");
const CLI = `node ${cliJs}`;
const claude = { LASTRO_HARNESS: "claude" };
const codex = { LASTRO_HARNESS: "codex" };

function lastro(dir, ...args) {
  const r = spawnSync(process.execPath, [cliJs, ...args], { cwd: dir, encoding: "utf8" });
  return { code: r.status, body: JSON.parse(r.stdout) };
}

function repoWith(config = {}, prefix = "lastro-plugin-", top = {}) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  for (const f of ["model.json", "shipping.mjs", "shipping-buggy.mjs"]) copyFileSync(join(example, f), join(dir, f));
  mkdirSync(join(dir, ".lastro"), { recursive: true });
  mkdirSync(join(dir, "docs", "proposals"), { recursive: true });
  copyFileSync(join(example, "prose.md"), join(dir, "docs", "proposals", "P-shipping-fee.md"));
  writeFileSync(join(dir, ".lastro.yaml"), yamlOf({ cli: CLI, prove: "./shipping-buggy.mjs", maxIterations: 2, allow: ["docs/**"], ...config }, top));
  return dir;
}

/** init → propose (with the extraction answered) → review pending. */
function planned(config, approvals = 1, prefix = undefined, top = {}) {
  const dir = repoWith(config, prefix, top);
  assert.equal(lastro(dir, "init", "--model", "model.json", "--approvals", String(approvals)).code, 0);
  const r = lastro(dir, "propose", "docs/proposals/P-shipping-fee.md", "--as", "ana");
  assert.equal(r.code, 3);
  copyFileSync(join(example, "answers", "propose.json"), r.body.answer);
  assert.equal(lastro(dir, "propose", "docs/proposals/P-shipping-fee.md", "--as", "ana").code, 1);
  return dir;
}

/** Marks the demonstrations of these intents (every one by default), so the plugin has none to ask for. */
function demonstrated(dir, only, status = "skipped") {
  const p = JSON.parse(readFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.json"), "utf8"));
  const demonstrations = p.intents.filter((i) => !only || only.includes(i.id.split(".").at(-1))).map((i) => ({ intent: i.id, feature: i.feature, kind: "examples", title: i.name, status, before: [], after: [], rows: [], tools: [], steps: [{ step: "tried", ok: false, missing: "a tool" }] }));
  writeFileSync(join(dir, ".lastro", "proposals", "P-shipping-fee.demonstrations.json"), JSON.stringify({ proposal: p.id, demonstrations }));
}

/** ... → the user's review → proofs derived. */
function specified(config, prefix = undefined, top = {}) {
  const dir = planned(config, 1, prefix, top);
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all");
  const r = lastro(dir, "derive", "P-shipping-fee");
  copyFileSync(join(example, "answers", "proofs.json"), r.body.answer);
  assert.equal(lastro(dir, "derive", "P-shipping-fee").code, 0);
  return dir;
}

const edit = (dir, file_path, env = claude) => handle("PreToolUse", { cwd: dir, tool_name: "Write", tool_input: { file_path, content: "x" } }, env);
const decision = (out) => out.hookSpecificOutput?.permissionDecision ?? "allow";

test("without .lastro.yaml the hooks do nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-plugin-none-"));
  assert.deepEqual(edit(dir, "src/a.js"), {});
  assert.deepEqual(handle("Stop", { cwd: dir }, claude), {});
});

test("the plugin acts only where .lastro.yaml has a plugin key without enabled: false; old files are not read", { skip }, () => {
  for (const off of ["enabled-false", "no-plugin-key"]) {
    const dir = planned({ enabled: false });
    if (off === "no-plugin-key") {
      writeFileSync(join(dir, ".lastro.yaml"), readFileSync(join(dir, ".lastro.yaml"), "utf8").replace(/^plugin:\n(?: {2}.*\n)*/m, ""));
      writeFileSync(join(dir, ".lastro", "plugin.json"), JSON.stringify({ enabled: true, cli: CLI }));
    }
    assert.equal(loadWorkspace(dir).config.enabled, false, off);
    assert.deepEqual(edit(dir, "src/fee.js"), {});
    assert.deepEqual(handle("Stop", { cwd: dir }, claude), {});
    assert.deepEqual(handle("SessionStart", { cwd: dir }, claude), {});
  }
  const on = planned({});
  assert.equal(loadWorkspace(on).config.enabled, true);
  assert.equal(loadWorkspace(on).config.maxIterations, 2);
  assert.equal(decision(edit(on, "src/fee.js")), "deny");
});

test("init without --model starts an empty workspace that the gate accepts", { skip }, () => {
  const dir = repoWith({ enabled: true });
  const r = lastro(dir, "init");
  assert.equal(r.code, 0);
  assert.deepEqual(r.body.models, []);
  assert.equal(lastro(dir, "init", "--subject", "./shipping.mjs").code, 2);
  assert.equal(snapshot(loadWorkspace(dir)).phase, "no-proposal");
  assert.equal(decision(edit(dir, "src/fee.js")), "deny");
});

test("paths: Claude Code edits and Codex patches", () => {
  assert.deepEqual(editedPaths({ file_path: "/r/src/a.ts" }), ["/r/src/a.ts"]);
  const patch = "*** Begin Patch\n*** Update File: src/fee.js\n@@\n-a\n+b\n*** Add File: src/new.js\n+x\n*** Update File: src/old.js\n*** Move to: src/moved.js\n*** End Patch";
  assert.deepEqual(editedPaths({ command: ["apply_patch", patch] }).sort(), ["src/fee.js", "src/moved.js", "src/new.js", "src/old.js"]);
  assert.ok(globToRegExp("docs/**").test("docs/a/b.md"));
  assert.ok(globToRegExp("**/*.md").test("README.md"));
  assert.ok(!globToRegExp("src/*.js").test("src/a/b.js"));
  assert.ok(isReviewCommand("npx lastro review P-shipping-fee --as ana approve I-01"));
  assert.ok(isReviewCommand("lastro-go review P-shipping-fee --as ana answer D1 0"));
  assert.ok(isReviewCommand("lastro review 1 --as ana resolve T1"));
  assert.ok(!isReviewCommand("lastro status"));
});

test("before any review, code edits wait; proposals and allowed paths do not", { skip }, () => {
  const dir = repoWith();
  lastro(dir, "init", "--model", "model.json");
  const ws = loadWorkspace(dir);
  assert.equal(snapshot(ws).phase, "no-proposal");
  const out = edit(dir, "src/fee.js");
  assert.equal(decision(out), "deny");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, / propose docs\/proposals\/P-<slug>\.md/);
  assert.equal(decision(edit(dir, "docs/proposals/P-next.md")), "allow");
  assert.equal(decision(edit(dir, "docs/notes.md")), "allow");
  assert.equal(classify(ws, dir, join(dir, ".lastro", "llm", "x.answer.json")), "free");
  assert.equal(classify(ws, dir, join(dir, "docs", "features", "x", "F-x.json")), "generated");
  assert.equal(classify(ws, dir, join(dir, "docs", "features", "x", "proofs", "P-y.F-x.json")), "generated");
  assert.equal(classify(ws, dir, join(dir, "docs", "features", "index.json")), "generated");
  assert.equal(classify(ws, dir, join(dir, "docs", "models", "M-shipping.json")), "generated");
  assert.equal(classify(ws, dir, join(dir, "docs", "proposals", "P-x.md")), "free");
  assert.equal(classify(ws, dir, join(dir, "docs", "demonstrations", "D-ui.md")), "free");
  assert.equal(classify(ws, dir, join(dir, ".lastro", "proposals", "P-x.json")), "generated");
  assert.equal(classify(ws, dir, join(dir, ".lastro", "proposals", "P-x.stages.jsonl")), "generated");
  assert.equal(classify(ws, dir, join(dir, ".lastro", "proposals", "P-x.md")), "free");
});

test("review pending: the board lists decisions and intents, edits are denied, the CLI files are protected", { skip }, () => {
  const dir = planned();
  const s = snapshot(loadWorkspace(dir));
  assert.equal(s.phase, "review-pending");
  assert.deepEqual(tally(s), { intents: 4, approved: 0, rejected: 0, decisions: 1, answered: 0, proofs: 0, passed: 0, failed: 0, regressions: 0, notRun: 0 });
  const board = renderBoard(s);
  assert.match(board, /^Lastro · P-shipping-fee Shipping fee at checkout · waiting for the user's review/);
  // P-017: the stages as a line of text, the current one marked.
  assert.match(board, /^Stage: ● Proposed › ○ In review › ○ Implementing › ○ Testing › ○ Done$/m);
  assert.match(board, /\? D1 Is the 100 threshold measured before or after discounts\?/);
  assert.match(board, /1\. After discounts \(recommended\)/);
  assert.match(board, /F-charge-shipping Charge shipping at checkout \(new\)/);
  assert.match(board, /○ I-01 An order with a subtotal of 100 or more pays no shipping\./);
  assert.equal(renderLine(s), "Lastro P-shipping-fee · review 0/4 intents approved · 0/1 decisions answered");

  const out = edit(dir, "src/fee.js");
  assert.equal(decision(out), "deny");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /D1 unanswered/);
  assert.equal(decision(edit(dir, ".lastro/proposals/P-shipping-fee.json")), "deny");
  assert.equal(decision(edit(dir, "docs/features/charge-shipping/F-charge-shipping.json", codex)), "deny");
  assert.equal(decision(edit(dir, ".lastro.yaml")), "ask");
  assert.equal(decision(edit(dir, ".lastro.yaml", codex)), "deny");
  assert.equal(decision(edit(dir, "docs/subjects/S-shipping.json")), "deny");
  assert.equal(decision(edit(dir, "docs/subjects/S-shipping.json", codex)), "deny");

  // The SessionStart context tells the agent it is the author and shows the board.
  const ctx = handle("SessionStart", { cwd: dir, session_id: "s1" }, claude).hookSpecificOutput.additionalContext;
  assert.match(ctx, /You are the author/);
  assert.match(ctx, /Decisions    0\/1 answered/);
});

test("the board, the status line and the review are in the project's language; an unshipped one stays in English (P-013)", { skip }, () => {
  const dir = planned();
  assert.equal(lastro(dir, "config", "language", "pt-BR").code, 0);
  const s = snapshot(loadWorkspace(dir));
  const board = renderBoard(s);
  assert.match(board, /^Lastro · P-shipping-fee Shipping fee at checkout · esperando a revisão do usuário/);
  assert.match(board, /Decisões     0\/1 respondidas/);
  assert.match(board, /1\. After discounts \(recomendada\)/);
  assert.match(board, /F-charge-shipping Charge shipping at checkout \(novo\)/);
  assert.match(board, /Próximo passo:/);
  assert.equal(renderLine(s), "Lastro P-shipping-fee · revisão 0/4 intents aprovados · 0/1 decisões respondidas");
  const review = renderReview(s);
  assert.match(review, /^\*\*P-shipping-fee Shipping fee at checkout, para revisão:\*\* 4 intents em 1 feature, 0 aprovados · 1 de 1 decisões abertas/);
  assert.match(review, /\*\*Decisões\*\*/);
  assert.match(review, /_\(recomendada\)_/);

  lastro(dir, "config", "language", "es-ES");
  const es = snapshot(loadWorkspace(dir));
  assert.match(renderBoard(es), /waiting for the user's review/);
  assert.equal(renderLine(es), "Lastro P-shipping-fee · review 0/4 intents approved · 0/1 decisions answered");
});

test("context costs tokens: prompts get one short line, and only when the board moved", { skip }, () => {
  const dir = planned();
  const prompt = (session_id) => handle("UserPromptSubmit", { cwd: dir, session_id, prompt: "go" }, claude).hookSpecificOutput?.additionalContext;
  handle("SessionStart", { cwd: dir, session_id: "s1" }, claude);
  assert.equal(prompt("s1"), undefined); // the agent already has this board
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  const [line, ...notice] = prompt("s1").split("\n\n");
  assert.match(notice.join(), /- Answered D1/); // no conversation waited when ana answered: told once, here
  assert.match(line, /^Lastro P-shipping-fee · review 0\/4 intents approved · 1\/1 decisions answered\. Reminder: you author/);
  assert.ok(line.length < 300);
  assert.equal(prompt("s1"), undefined);
  assert.match(prompt("s2"), /^Lastro P-shipping-fee · review/); // another session has not seen it
});

test("the full review reaches the agent once per proposal; later answers add one line", { skip }, () => {
  const dir = planned();
  demonstrated(dir);
  const bash = (command) => handle("PostToolUse", { cwd: dir, session_id: "s1", tool_name: "Bash", tool_input: { command } }, claude);
  const first = bash("lastro status");
  assert.match(first.hookSpecificOutput.additionalContext, /^Show the user this review exactly as written/);
  assert.match(first.systemMessage, /^Lastro · P-shipping-fee Shipping fee at checkout/);
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-01");
  assert.equal(bash("lastro review P-shipping-fee --as ana approve I-01").hookSpecificOutput.additionalContext, "Lastro P-shipping-fee · review 1/4 intents approved · 0/1 decisions answered.");
  // Re-extracting with a changed statement is a new proposal to review: shown in full again.
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "amend", "I-02", "A member never pays shipping.");
  assert.match(bash("lastro review P-shipping-fee --as ana amend I-02 x").hookSpecificOutput.additionalContext, /^Show the user this review/);
});

/** A stand-in for the built review app, so `lastro ui` can serve it. */
function withReviewApp(f) {
  const app = mkdtempSync(join(tmpdir(), "lastro-app-"));
  writeFileSync(join(app, "index.html"), "<!doctype html><title>Lastro review</title>");
  const saved = process.env.LASTRO_REVIEW_APP;
  process.env.LASTRO_REVIEW_APP = app;
  process.env.LASTRO_UI_IDLE_MS = "60000";
  const pids = new Set();
  try {
    return f(pids);
  } finally {
    process.env.LASTRO_REVIEW_APP = saved;
    delete process.env.LASTRO_UI_IDLE_MS;
    for (const pid of pids) {
      try {
        process.kill(pid);
      } catch {
        /* already stopped */
      }
    }
  }
}

const uiOf = (dir) => JSON.parse(readFileSync(join(dir, ".lastro", "plugin", "ui.json"), "utf8"));

test("a new proposal opens in the review UI once; another command does not open it again, a re-extraction does", { skip }, () =>
  withReviewApp((pids) => {
    const dir = planned();
    demonstrated(dir);
    const env = { ...claude, LASTRO_BROWSER: "agent" };
    const bash = (command, session = "s1") => handle("PostToolUse", { cwd: dir, session_id: session, tool_name: "Bash", tool_input: { command } }, env);
    const first = bash("lastro status");
    const ui = uiOf(dir);
    pids.add(ui.pid);
    const url = `http://127.0.0.1:${ui.port}/#/proposals/P-shipping-fee`;
    assert.match(first.hookSpecificOutput.additionalContext, new RegExp(`^Lastro started the review UI for P-shipping-fee: ${url.replace(/[.?*+^$()[\]{}|/\\]/g, "\\$&")}`));
    assert.match(first.hookSpecificOutput.additionalContext, /browser built into your app/);
    assert.match(first.hookSpecificOutput.additionalContext, /The user answers the decisions and the intents in the UI/);
    assert.doesNotMatch(first.hookSpecificOutput.additionalContext, /Show the user this review/);
    assert.match(first.systemMessage, /Review P-shipping-fee in the review UI: http:\/\/127\.0\.0\.1:/);
    // One line on who will be recorded as the reviewer, in the user's message and the agent's.
    assert.match(first.systemMessage, /\n(Reviewer: .+ \(from .+\); each answer is recorded as theirs\.|No reviewer was found on this machine: .*`gh auth login`.*)$/);
    assert.match(first.hookSpecificOutput.additionalContext, /^(Reviewer: |No reviewer was found on this machine)/m);
    // The same proposal, nothing new: one line, no second server, in this session or another.
    assert.equal(bash("lastro status P-shipping-fee").hookSpecificOutput.additionalContext, "Lastro P-shipping-fee · review 0/4 intents approved · 0/1 decisions answered. The review is open in the review UI; wait for the user.");
    assert.match(bash("lastro status", "s2").hookSpecificOutput.additionalContext, /open in the review UI; wait/);
    lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-01");
    assert.match(bash("lastro status").hookSpecificOutput.additionalContext, /^Lastro P-shipping-fee · review 1\/4 intents approved .* wait for the user\.$/);
    assert.equal(uiOf(dir).pid, ui.pid);
    // The reviewer's own amend is not something new to review.
    lastro(dir, "review", "P-shipping-fee", "--as", "ana", "amend", "I-02", "A member never pays shipping.");
    assert.match(bash("lastro status").hookSpecificOutput.additionalContext, /open in the review UI; wait for the user\.$/);
    // A re-extraction (new wording waiting for review) opens it again, on the running server.
    const file = join(dir, ".lastro", "proposals", "P-shipping-fee.json");
    const p = JSON.parse(readFileSync(file, "utf8"));
    p.intents[2].description = "A non-member order under 100 pays a shipping fee of exactly 12.";
    writeFileSync(file, JSON.stringify(p, null, 2));
    const again = bash("lastro status");
    assert.match(again.hookSpecificOutput.additionalContext, /^Lastro started the review UI for P-shipping-fee/);
    assert.equal(uiOf(dir).pid, ui.pid);
  }),
);

test("without a browser of the agent's own, the hook opens the page in the system's browser", { skip }, () =>
  withReviewApp((pids) => {
    const dir = planned();
    const record = join(dir, "opened.txt");
    const env = { ...claude, LASTRO_BROWSER: "system", LASTRO_OPEN: `node -e "require('fs').appendFileSync(process.argv[1], process.argv[2] + '\\n')" ${JSON.stringify(record)}` };
    const out = handle("PostToolUse", { cwd: dir, session_id: "s1", tool_name: "Bash", tool_input: { command: "lastro status" } }, env);
    const ui = uiOf(dir);
    pids.add(ui.pid);
    assert.equal(readFileSync(record, "utf8"), `http://127.0.0.1:${ui.port}/#/proposals/P-shipping-fee\n`);
    assert.match(out.hookSpecificOutput.additionalContext, /Lastro opened http:\S+ in the user's default browser/);
  }),
);

test("LASTRO_OPEN gets the address as one argument on every platform, with no sh on the PATH", () => {
  const record = join(mkdtempSync(join(tmpdir(), "lastro-open-")), "opened.txt");
  const url = "http://127.0.0.1:5175/#/proposals/P-001?a=1&b=2";
  const LASTRO_OPEN = `"${process.execPath}" -e "require('fs').writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2)))" "${record}"`;
  const path = process.env.PATH;
  process.env.PATH = dirname(process.execPath); // only node's folder: no sh, on any OS
  try {
    assert.equal(openInBrowser(url, { LASTRO_OPEN }), true);
  } finally {
    process.env.PATH = path;
  }
  assert.deepEqual(JSON.parse(readFileSync(record, "utf8")), [url]);
});

test("the review UI is in the Claude Desktop app's browser there, and the system's elsewhere", () => {
  const ws = { config: {} };
  assert.equal(browserOf(ws, { CLAUDE_CODE_ENTRYPOINT: "claude-desktop" }), "agent");
  assert.equal(browserOf(ws, { CLAUDE_CODE_ENTRYPOINT: "cli" }), "system");
  assert.equal(browserOf(ws, {}), "system");
  assert.equal(browserOf({ config: { browser: "none" } }, {}), "none");
  assert.equal(browserOf({ config: { browser: "none" } }, { LASTRO_BROWSER: "agent" }), "agent");
});

test("the agent is asked to build the demonstrations each intent to review lacks, before it asks for the review", { skip }, () =>
  withReviewApp((pids) => {
    const dir = planned();
    const env = { ...claude, LASTRO_BROWSER: "agent" };
    const context = (command = "lastro status") => handle("PostToolUse", { cwd: dir, session_id: "s1", tool_name: "Bash", tool_input: { command } }, env).hookSpecificOutput.additionalContext;
    const asked = (text) => text.match(/^Before asking the user to review, build the demonstrations of (.*?): run `.* demonstrate P-shipping-fee`.*the after as planned\.$/m)?.[1];
    const first = context();
    pids.add(uiOf(dir).pid);
    assert.match(first, /^Lastro started the review UI/); // the page does not wait for them
    assert.equal(asked(first), "I-01, I-02, I-03, I-04");
    assert.ok(first.indexOf("Before asking the user") < first.indexOf("Then tell the user in one line"));
    // By intent: only the ones that have none, and never one already approved. One that failed was tried.
    demonstrated(dir, ["I-01", "I-03"], "failed");
    assert.equal(asked(context()), "I-02, I-04");
    lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-02");
    assert.equal(asked(context()), "I-04");
    demonstrated(dir);
    assert.equal(asked(context()), undefined);
    // The review in the chat asks too.
    const chat = planned({ ui: false });
    const text = handle("PostToolUse", { cwd: chat, session_id: "s1", tool_name: "Bash", tool_input: { command: "lastro status" } }, claude).hookSpecificOutput.additionalContext;
    assert.equal(asked(text), "I-01, I-02, I-03, I-04");
  }),
);

test("when the review UI cannot start, the review falls back to the chat; \"ui\": false always reviews in the chat", { skip }, () => {
  const dir = planned();
  const out = handle("PostToolUse", { cwd: dir, session_id: "s1", tool_name: "Bash", tool_input: { command: "lastro status" } }, claude);
  assert.match(out.hookSpecificOutput.additionalContext, /^Show the user this review exactly as written/);
  assert.match(out.hookSpecificOutput.additionalContext, /The review UI could not start: .*review app is not built.*The review goes through the chat instead/s);
  assert.match(out.systemMessage, /The review UI could not start/);
  assert.equal(existsSync(join(dir, ".lastro", "plugin", "ui.json")), false);
  const off = planned({ ui: false });
  const chat = handle("PostToolUse", { cwd: off, session_id: "s1", tool_name: "Bash", tool_input: { command: "lastro status" } }, claude);
  assert.match(chat.hookSpecificOutput.additionalContext, /^Show the user this review exactly as written/);
  assert.doesNotMatch(chat.hookSpecificOutput.additionalContext, /could not start/);
});

test("with two required approvals, the board shows each intent's approvals, like a pull request", { skip }, () => {
  const dir = planned({}, 2);
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all");
  const s = snapshot(loadWorkspace(dir));
  assert.equal(s.phase, "review-pending", "one reviewer is not enough");
  assert.match(renderBoard(s), /○ I-01 \(1\/2 approvals\) An order/);
  assert.equal(decision(edit(dir, "src/fee.js")), "deny");
  lastro(dir, "review", "P-shipping-fee", "--as", "bruno", "approve-all");
  assert.equal(snapshot(loadWorkspace(dir)).phase, "needs-proofs");
});

test("the review is the user's: Claude Code asks, an agent name is refused", { skip }, () => {
  const dir = planned();
  const bash = (command, env = claude) => handle("PreToolUse", { cwd: dir, tool_name: "Bash", tool_input: { command } }, env);
  assert.equal(decision(bash(`${CLI} review P-shipping-fee --as ana approve I-01`)), "ask");
  assert.equal(decision(bash("lastro review P-shipping-fee --as claude approve-all")), "deny");
  assert.equal(decision(bash("lastro review P-shipping-fee --as codex approve I-01", codex)), "deny");
  assert.equal(decision(bash("lastro review P-shipping-fee --as ana approve I-01", codex)), "allow");
  assert.equal(decision(bash("lastro status")), "allow");
  // After a lastro command the board is shown to the user.
  assert.match(handle("PostToolUse", { cwd: dir, tool_name: "Bash", tool_input: { command: "lastro status" } }, claude).systemMessage, /^Lastro · P-shipping-fee Shipping fee at checkout/);
});

test("approved but no proofs: still gated; after derive, edits go through and the proofs are pending", { skip }, () => {
  const dir = planned();
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all");
  assert.equal(snapshot(loadWorkspace(dir)).phase, "needs-proofs");
  assert.match(edit(dir, "src/fee.js").hookSpecificOutput.permissionDecisionReason, / derive P-shipping-fee`/);

  const r = lastro(dir, "derive", "P-shipping-fee");
  copyFileSync(join(example, "answers", "proofs.json"), r.body.answer);
  lastro(dir, "derive", "P-shipping-fee");
  const s = snapshot(loadWorkspace(dir));
  assert.equal(s.phase, "implementing");
  assert.equal(decision(edit(dir, "src/fee.js")), "allow");
  const board = renderBoard(s);
  assert.match(board, /○ P-free-from-100.F-charge-shipping pending/);
  assert.match(board, /– I-04 beyond proof \(termination-timing\)/);
  assert.equal(renderLine(s), "Lastro P-shipping-fee · 4 proofs pending · ○ 4");
});

test("on Windows, --dir goes between double quotes, which cmd.exe drops", () => {
  assert.equal(shellQuote("C:\\Meus projetos\\lastro\\.lastro", "win32"), '"C:\\Meus projetos\\lastro\\.lastro"');
  assert.equal(shellQuote("C:\\repo\\.lastro", "win32"), '"C:\\repo\\.lastro"');
});

test("elsewhere, --dir goes bare when simple and between single quotes otherwise", () => {
  for (const platform of ["linux", "darwin"]) {
    assert.equal(shellQuote("/home/u/repo/.lastro", platform), "/home/u/repo/.lastro");
    assert.equal(shellQuote("/home/u/my repo/.lastro", platform), "'/home/u/my repo/.lastro'");
    assert.equal(shellQuote("/home/u/o'neil/.lastro", platform), "'/home/u/o'\\''neil/.lastro'");
  }
  if (process.platform !== "win32") {
    const r = spawnSync(`printf %s ${shellQuote("/tmp/o'neil and co/.lastro")}`, { shell: true, encoding: "utf8" });
    assert.equal(r.stdout, "/tmp/o'neil and co/.lastro");
  }
});

test("in a folder with a space, the gate finds the approved proposal and lets the edit through", { skip }, () => {
  const dir = specified(undefined, "lastro plugin ");
  assert.match(dir, / /);
  const ws = loadWorkspace(dir);
  assert.match(runCli(ws, "status").command, process.platform === "win32" ? /--dir "[^"]* [^"]*"$/ : /--dir '[^']* [^']*'$/);
  assert.equal(snapshot(ws).phase, "implementing");
  assert.equal(decision(edit(dir, "src/fee.js")), "allow");
});

test("Stop proves: failures go back to the agent until the attempts run out", { skip }, () => {
  const dir = specified();
  handle("PostToolUse", { cwd: dir, tool_name: "Write", tool_input: { file_path: join(dir, "shipping-buggy.mjs") } }, claude);
  let out = handle("Stop", { cwd: dir, stop_hook_active: false }, claude);
  assert.equal(out.decision, "block");
  assert.match(out.reason, /attempt 1 of 2/);
  assert.match(out.reason, /P-free-from-100.F-charge-shipping \(P-shipping-fee.I-01\)/);
  assert.match(out.reason, /\.lastro\/proposals\/P-shipping-fee\.json/);
  assert.match(out.reason, /counterexample: \{"member":false,"subtotal":100\} returned \{"fee":15\}/);
  assert.match(out.systemMessage, /proofs FAILED/);
  assert.match(out.systemMessage, /✗ P-free-from-100.F-charge-shipping violated/);
  assert.match(out.systemMessage, /✓ P-members-free.F-charge-shipping proved/);
  assert.match(out.systemMessage, /Verification 3\/4 passed, 1 failed/);
  assert.equal(renderLine(snapshot(loadWorkspace(dir))), "Lastro P-shipping-fee · proofs 3/4 passed · ✗ 1 failed · FAILED");

  out = handle("Stop", { cwd: dir, stop_hook_active: true }, claude);
  assert.equal(out.decision, "block");
  assert.match(out.reason, /attempt 2 of 2/);
  out = handle("Stop", { cwd: dir, stop_hook_active: true }, claude);
  assert.equal(out.decision, undefined, "after maxIterations the user takes over");
  assert.match(out.systemMessage, /over to you/);
});

test("Stop proves the fixed code: passed, and no block", { skip }, () => {
  const dir = specified({ prove: "./shipping.mjs" });
  const out = handle("Stop", { cwd: dir }, codex);
  assert.equal(out.decision, undefined);
  assert.match(out.systemMessage, /all proofs PASSED/);
  assert.match(out.systemMessage, /✓ P-free-from-100.F-charge-shipping proved/);
  assert.match(out.systemMessage, /apply P-shipping-fee/);
  assert.equal(renderLine(snapshot(loadWorkspace(dir))), "Lastro P-shipping-fee · proofs 4/4 passed · PASSED");
  // An edit after the proof makes it stale: pending again until the next Stop.
  handle("PostToolUse", { cwd: dir, tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Update File: shipping.mjs\n*** End Patch" } }, codex);
  assert.equal(snapshot(loadWorkspace(dir)).phase, "implementing");
  assert.match(handle("Stop", { cwd: dir }, codex).systemMessage, /all proofs PASSED/);
});

test("Stop asks once to update the published document when the passing proofs changed it", { skip }, () => {
  const dir = specified({ prove: "./shipping.mjs" });
  const url = "https://docs.example.test/d/1";
  lastro(dir, "share", "P-shipping-fee", "--at", url);
  const out = handle("Stop", { cwd: dir }, claude);
  assert.equal(out.decision, "block");
  assert.match(out.reason, /the proofs passed\. .*update the same document, at https:\/\/docs\.example\.test\/d\/1,/);
  assert.equal(handle("Stop", { cwd: dir }, claude).decision, undefined, "asked once");
});

test("updating the document keeps the time an intent was posted, so an earlier answer still counts", { skip }, async () => {
  const { markPosted } = await import("../scripts/chat.mjs");
  const { readState } = await import("../scripts/lib.mjs");
  const dir = specified({});
  const ws = loadWorkspace(dir);
  const i = (n, description) => ({ id: `P-x.I-0${n}`, name: "n", description, status: "proposed", approvals: [] });
  const post = (second) => markPosted(ws, { session_id: "s" }, { id: "P-x", intents: [i(1, "same"), i(2, second)] }, true);
  post("a");
  const was = readState(ws).posted;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  post("b");
  const now = readState(ws).posted;
  assert.equal(now["P-x.I-01"].at, was["P-x.I-01"].at);
  assert.ok(now["P-x.I-02"].at > was["P-x.I-02"].at);
});

test("an amended intent withdraws the approval and gates the code again", { skip }, () => {
  const dir = specified({ prove: "./shipping.mjs" });
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "amend", "I-03", "A non-member order under 100 pays a shipping fee of exactly 20.");
  // The amendment withdraws the approval and the proofs: the feature's description must be rewritten and reviewed again.
  const s = snapshot(loadWorkspace(dir));
  assert.equal(s.phase, "review-pending");
  assert.match(renderReview(s), /\(new, description stale\)/);
  assert.equal(decision(edit(dir, "shipping.mjs")), "deny");
});

test("an intent back in review shows what changed since its approval, or that it only moved", () => {
  assert.deepEqual(wordDiff("Every other order pays 15.", "Every other order pays 15 at checkout."), [
    { op: "same", text: "Every other order pays" },
    { op: "del", text: "15." },
    { op: "add", text: "15 at checkout." },
  ]);
  const intent = (description, previous) => ({ id: "P-shipping-fee.I-01", description, feature: "F-002", status: "proposed", approvals: [], source: { quote: "q" }, previous });
  const s = (i) => ({ proposal: { id: "P-shipping-fee", name: "Shipping", status: "open", policy: { approvals: 1 }, decisions: [], threads: [], intents: [i], features: [{ feature: "F-002", slug: "charge-shipping", change: "add", name: "Charge shipping", intents: [i.id] }] }, features: [] });
  const changed = renderReview(s(intent("Every other order pays 15 at checkout.", { description: "Every other order pays 15.", feature: "charge-shipping", approvals: ["ana"] })));
  assert.match(changed, /↺ came back because its text changed since ana approved it: Every other order pays ~~15\.~~ \*\*15 at checkout\.\*\*/);
  const moved = renderReview(s(intent("Every other order pays 15.", { description: "Every other order pays 15.", feature: "charge-fees", approvals: ["ana"] })));
  assert.match(moved, /↺ came back only because it moved from feature `charge-fees` to `charge-shipping`/);
});

test("the script runs as a hook and as a board command", { skip }, () => {
  const dir = specified({ prove: "./shipping.mjs" });
  const hook = spawnSync(process.execPath, [plugin, "hook", "PreToolUse"], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_name: "Write", tool_input: { file_path: "a.js" } }), encoding: "utf8" });
  assert.equal(hook.status, 0);
  assert.deepEqual(JSON.parse(hook.stdout), {});
  const prove = spawnSync(process.execPath, [plugin, "prove"], { cwd: dir, encoding: "utf8" });
  assert.equal(prove.status, 0, prove.stderr);
  assert.match(prove.stdout, /all proofs PASSED/);
  const line = spawnSync(process.execPath, [plugin, "board", "--line"], { cwd: dir, encoding: "utf8" });
  assert.equal(line.stdout.trim(), "Lastro P-shipping-fee · proofs 4/4 passed · PASSED");
  assert.ok(existsSync(join(dir, ".lastro", "proposals", "P-shipping-fee.summary.md")));
  assert.ok(readFileSync(join(dir, ".lastro", "plugin", "state.json"), "utf8").includes('"dirty": false'));
});

test("both manifests and the hooks file point at files that exist", () => {
  const root = join(here, "..");
  const codexManifest = JSON.parse(readFileSync(join(root, ".codex-plugin", "plugin.json"), "utf8"));
  const claudeManifest = JSON.parse(readFileSync(join(root, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(codexManifest.name, claudeManifest.name);
  assert.equal(codexManifest.version, claudeManifest.version);
  assert.ok(existsSync(join(root, codexManifest.hooks)));
  for (const s of ["setup", "bootstrap", "propose", "verify"]) assert.match(readFileSync(join(root, "skills", s, "SKILL.md"), "utf8"), new RegExp(`^---\\nname: ${s}\\n`));
  const hooks = JSON.parse(readFileSync(join(root, "hooks", "hooks.json"), "utf8")).hooks;
  assert.deepEqual(Object.keys(hooks), ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"]);
  for (const groups of Object.values(hooks)) for (const g of groups) for (const h of g.hooks) assert.match(h.command, /\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/lastro-plugin\.mjs" hook \w+$/);
  // Claude Code only: the background wait, which would block Codex, and the end of the session.
  assert.equal(codexManifest.hooks, "./hooks/hooks.json");
  assert.equal(claudeManifest.hooks, "./hooks/claude.json");
  const only = JSON.parse(readFileSync(join(root, claudeManifest.hooks), "utf8")).hooks;
  assert.deepEqual(Object.keys(only), ["Stop", "SessionEnd"]);
  const [waits] = only.Stop[0].hooks;
  assert.match(waits.command, /lastro-plugin\.mjs" wait$/);
  assert.equal(waits.asyncRewake, true);
  assert.equal(waits.timeout, 7 * 24 * 3600);
});

/** The background Stop hook as Claude Code runs it: a process whose exit code 2 resumes the conversation with its stderr. */
function waiting(dir, session, env = claude) {
  const child = spawn(process.execPath, [plugin, "wait"], { cwd: dir, env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: "cli", ...env }, stdio: ["pipe", "ignore", "pipe"] });
  child.stdin.end(JSON.stringify({ hook_event_name: "Stop", cwd: dir, session_id: session }));
  let text = "";
  child.stderr.on("data", (x) => (text += x));
  const done = new Promise((ok) => child.on("close", (code) => ok({ code, text })));
  return { child, done };
}
const wakeOf = (dir) => {
  try {
    return JSON.parse(readFileSync(join(dir, ".lastro", "plugin", "wake.json"), "utf8"));
  } catch {
    return {};
  }
};
async function until(f) {
  for (let n = 0; n < 200; n++) {
    if (f()) return;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  assert.fail("it never happened: " + f);
}
const command = (dir, cmd) => handle("PostToolUse", { cwd: dir, session_id: "a", tool_name: "Bash", tool_input: { command: cmd } }, claude);

test("each review action wakes the conversation that stopped, once, with what was done and what is left", { skip }, async () => {
  const dir = planned({ ui: false });
  const context = command(dir, "lastro propose docs/proposals/P-shipping-fee.md").hookSpecificOutput.additionalContext;
  assert.doesNotMatch(context, /When they say they are done/);

  let w = waiting(dir, "a");
  await until(() => wakeOf(dir).waiter?.session === "a");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "comment", "I-02", "And for members?");
  let { code, text } = await w.done;
  assert.equal(code, 2);
  assert.match(text, /Commented on I-02 ".+" \(T1\): And for members\?/);
  assert.match(text, /Still waiting for ana: D1 /);
  assert.match(text, /change only the intents cited there/);
  assert.equal(wakeOf(dir).waiter, undefined);
  assert.ok(wakeOf(dir).told["P-shipping-fee"]);

  // Actions made while the agent works come together, as soon as it stops.
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "resolve", "T1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all");
  ({ code, text } = await waiting(dir, "a").done);
  assert.equal(code, 2);
  assert.match(text, /- Approved I-01 [^]*- Answered D1 [^]*- Resolved T1/);
  assert.match(text, /The review is finished[^]*derive P-shipping-fee/);

  // Nothing new: it waits, and the user writing in the conversation ends the wait without a notice.
  w = waiting(dir, "a");
  await until(() => wakeOf(dir).waiter?.session === "a");
  handle("UserPromptSubmit", { cwd: dir, session_id: "a", prompt: "hi" }, claude);
  ({ code, text } = await w.done);
  assert.deepEqual([code, text], [0, ""]);
});

test("what the agent recorded from the chat gives no notice, but what the user did meanwhile does", { skip }, async () => {
  const dir = planned({ ui: false });
  command(dir, "lastro status");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-01");
  command(dir, 'lastro review P-shipping-fee --as ana approve I-01 --said "I approve I-01; go on"');
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "reject", "I-03", "not now");
  const { code, text } = await waiting(dir, "a").done;
  assert.equal(code, 2);
  assert.match(text, /- Rejected I-03 ".+"\. Reason: not now \(ana\)/);
  assert.doesNotMatch(text, /Approved I-01/);
});

test("with the conversation gone, the notice is kept for the next one, and Codex and claude -p never wait", { skip }, async () => {
  const dir = planned({ ui: false });
  command(dir, "lastro status");
  assert.equal((await waiting(dir, "a", codex).done).code, 0);
  // `claude -p` ends only when its background hooks do.
  assert.equal((await waiting(dir, "a", { ...claude, CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }).done).code, 0);
  const w = waiting(dir, "a");
  await until(() => wakeOf(dir).waiter?.session === "a");
  handle("SessionEnd", { cwd: dir, session_id: "a", reason: "other" }, claude);
  assert.equal((await w.done).code, 0);
  // A session killed with no SessionEnd: nobody reads the wait, so the action below is kept too.
  const orphan = waiting(dir, "a");
  await until(() => wakeOf(dir).waiter?.session === "a");
  orphan.child.stderr.destroy();
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-02");
  await orphan.done;
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-01");
  assert.equal(wakeOf(dir).waiter, undefined);
  const start = () => handle("SessionStart", { cwd: dir, session_id: "b" }, claude).hookSpecificOutput.additionalContext;
  assert.match(start(), /- Approved I-01[^]*- Approved I-02/);
  assert.doesNotMatch(start(), /- Approved I-01/);
});

test("the review reads one item per line, grouped by feature, with the quote each intent came from", { skip }, () => {
  const dir = planned({ ui: false });
  const review = renderReview(snapshot(loadWorkspace(dir)));
  const lines = review.split("\n");
  assert.equal(lines[0], "**P-shipping-fee Shipping fee at checkout, for review:** 4 intents on 1 feature, 0 approved · 1 of 1 decisions open");
  // Every decision, option and intent is its own list item, so a chat that joins single newlines keeps them apart.
  assert.ok(lines.includes("- **D1** Is the 100 threshold measured before or after discounts?"));
  assert.ok(lines.some((l) => /^  1\. After discounts.*_\(recommended\)_$/.test(l)));
  assert.deepEqual(lines.filter((l) => /^\*\*[A-Z]/.test(l) && !l.startsWith("**P-shipping-fee")), ["**Decisions**", "**Intents**"]);
  const i1 = lines.indexOf("- **I-01** An order with a subtotal of 100 or more pays no shipping. _(to review)_");
  assert.ok(i1 > 0);
  assert.match(lines[i1 + 1], /^  > \S/);
  assert.equal(lines.filter((l) => /^- \*\*I-\d/.test(l)).length, 4);

  // After a lastro command, while the review is open, the agent gets it to show as-is.
  const out = handle("PostToolUse", { cwd: dir, tool_name: "Bash", tool_input: { command: "lastro status" } }, claude);
  assert.ok(out.hookSpecificOutput.additionalContext.includes(review));
  // Then one line on who will be recorded as the reviewer.
  assert.ok(out.hookSpecificOutput.additionalContext.includes(`${review}\n\n${reviewerLine(loadWorkspace(dir))}\n\n`));

  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve", "I-01");
  assert.match(renderReview(snapshot(loadWorkspace(dir))), /^- \*\*I-01\*\* .* _\(approved\)_$/m);
});

test("after derivation, the review shows each proof in the readable notation", { skip }, () => {
  const dir = specified();
  const review = renderReview(snapshot(loadWorkspace(dir)));
  const lines = review.split("\n");
  const at = lines.indexOf("**Derived proofs**");
  assert.ok(at > 0, review);
  const first = lines.findIndex((l, n) => n > at && l.startsWith("- **P-free-from-100.F-charge-shipping**"));
  assert.ok(first > at);
  assert.equal(lines[first + 1], "  ```");
  assert.match(lines[first + 2], /^  proof P-free-from-100\.F-charge-shipping on \S+$/);
  assert.ok(lines.slice(first + 3).some((l) => /^  (when|ensures|given)$/.test(l)));
  assert.equal(lines.filter((l) => /^- \*\*P-[a-z0-9-]+\.F-/.test(l)).length, lines.filter((l) => /^  proof P-[a-z0-9-]+\.F-/.test(l)).length);
});

test("long board lines wrap under their text", () => {
  const text = "A non-member order under 100 pays a shipping fee of exactly 15, shown at checkout before the customer confirms the order and pays.";
  const lines = wrap(`○ I3 ${text}`, "    ", "         ", 60);
  assert.ok(lines.length > 1 && lines.every((l) => l.length <= 60));
  assert.ok(lines.slice(1).every((l) => l.startsWith("         ") && l[9] !== " "));
  assert.equal(lines.join(" ").replace(/\s+/g, " ").trim(), `○ I3 ${text}`);
});

test("the boards the docs show are the real ones", { skip }, () => {
  const ts = readFileSync(join(repo, "apps", "docs", "src", "content", "outputs.ts"), "utf8");
  const docs = JSON.parse(ts.match(/^export const BOARDS = (.*);$/m)[1]);
  const asDocs = (board) => board.split(CLI).join("lastro");
  const dir = planned({ prove: "./shipping-buggy.mjs" });
  assert.equal(asDocs(renderBoard(snapshot(loadWorkspace(dir)))), docs.review);
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
  lastro(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all");
  const r = lastro(dir, "derive", "P-shipping-fee");
  copyFileSync(join(example, "answers", "proofs.json"), r.body.answer);
  lastro(dir, "derive", "P-shipping-fee");
  assert.match(renderBoard(snapshot(loadWorkspace(dir))), /^Stage: ✓ Proposed › ✓ In review › ● Implementing › ○ Testing › ○ Done$/m);
  assert.equal(asDocs(renderBoard(snapshot(loadWorkspace(dir)))), docs.implementing);
  assert.equal(asDocs(handle("Stop", { cwd: dir }, claude).systemMessage), docs.failed);
});

test("in any mode, the first source edit triggers the extraction: the reason says how", { skip }, () => {
  const dir = repoWith();
  lastro(dir, "init", "--model", "model.json");
  const reason = edit(dir, "src/fee.js").hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /^Before editing src\/fee\.js, Lastro needs the intents of this change, reviewed by the user:/);
  assert.match(reason, /formal or not/);
  assert.match(reason, / propose docs\/proposals\/P-<slug>\.md/);
  assert.match(reason, /opens the proposal in the review UI, where the user answers each decision and approves, requests changes or rejects each intent/);
});

test("once every proof passes, the next source edit amends the proposal until its pull requests merge, then it is a new change", { skip }, () => {
  const dir = specified({ prove: "./shipping.mjs" });
  assert.equal(decision(edit(dir, "shipping.mjs")), "allow", "implementing the approved change");
  handle("Stop", { cwd: dir }, claude);
  assert.equal(snapshot(loadWorkspace(dir)).phase, "passed");
  const out = edit(dir, "shipping.mjs", codex);
  assert.equal(decision(out), "deny");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /every proof of P-shipping-fee passes and its pull requests are not merged, so this edit amends it/);
  assert.match(out.hookSpecificOutput.permissionDecisionReason, / propose docs\/proposals\/P-shipping-fee\.md` again/);
  lastro(dir, "link", "P-shipping-fee", "https://example.com/pr/1", "--state", "merged");
  const sealed = edit(dir, "shipping.mjs", codex);
  assert.equal(decision(sealed), "deny");
  assert.match(sealed.hookSpecificOutput.permissionDecisionReason, /P-shipping-fee is sealed \(its pull requests are merged\), so this edit is a new change/);
  assert.equal(decision(edit(dir, ".lastro/proposals/next.md")), "allow", "writing the next proposal is fine");
});

test("a draft is iterated without review: no review UI, code stays gated, the session rules say so", { skip }, () => {
  const dir = repoWith();
  lastro(dir, "init", "--model", "model.json");
  mkdirSync(join(dir, "docs", "proposals"), { recursive: true });
  writeFileSync(join(dir, "docs", "proposals", "P-idea.md"), "# Idea\n\nMembers might ship free.\n");
  lastro(dir, "draft", "docs/proposals/P-idea.md");
  const s = snapshot(loadWorkspace(dir));
  assert.equal(s.phase, "draft");
  const after = handle("PostToolUse", { cwd: dir, tool_name: "Bash", tool_input: { command: "lastro draft docs/proposals/P-idea.md" } }, claude);
  assert.equal(after.hookSpecificOutput, undefined, "no review UI and no wait for a draft");
  const gate = edit(dir, "src/fee.js");
  assert.equal(decision(gate), "deny");
  assert.match(gate.hookSpecificOutput.permissionDecisionReason, /P-idea is still a draft, so no code yet/);
  const start = handle("SessionStart", { cwd: dir }, claude).hookSpecificOutput.additionalContext;
  for (const rule of [/iterate freely/, /At most keep the idea as a draft/, /never open the review UI or wait for the user on one/, /only once the plan is formal/]) assert.match(start, rule);
});

test("a successful gh pr create links its pull request to the current proposal; a failed one links nothing", { skip }, () => {
  const dir = repoWith();
  lastro(dir, "init", "--model", "model.json");
  mkdirSync(join(dir, "docs", "proposals"), { recursive: true });
  writeFileSync(join(dir, "docs", "proposals", "P-idea.md"), "# Idea\n\nMembers ship free.\n");
  lastro(dir, "draft", "docs/proposals/P-idea.md");
  const run = (tool_response) => handle("PostToolUse", { cwd: dir, tool_name: "Bash", tool_input: { command: "gh pr create --draft --title x" }, tool_response }, claude);
  run({ stdout: "", stderr: "error", exit_code: 1 });
  assert.equal(readProposal(loadWorkspace(dir), "P-idea").pullRequests, undefined);
  const ok = run({ stdout: "https://github.com/acme/app/pull/12\n", stderr: "" });
  assert.match(ok.systemMessage, /linked https:\/\/github\.com\/acme\/app\/pull\/12 to P-idea/);
  assert.deepEqual(readProposal(loadWorkspace(dir), "P-idea").pullRequests, [{ url: "https://github.com/acme/app/pull/12", state: "open" }]);
});

test("plan mode: the approved plan becomes the prose of the next proposal; Codex's update_plan gets a reminder", { skip }, () => {
  const dir = repoWith();
  lastro(dir, "init", "--model", "model.json");
  const plan = "# Free shipping for members\n\n1. Members never pay shipping.\n2. Update the fee function.";
  const out = handle("PostToolUse", { cwd: dir, tool_name: "ExitPlanMode", tool_input: {}, tool_response: { plan, filePath: "/home/u/.claude/plans/x.md" } }, claude);
  assert.match(out.hookSpecificOutput.additionalContext, /draft proposal, docs[\\/]proposals[\\/]P-free-shipping-for-members\.md/);
  assert.match(out.hookSpecificOutput.additionalContext, / propose docs[\\/]proposals[\\/]P-free-shipping-for-members\.md/);
  assert.equal(readProposal(loadWorkspace(dir), "P-free-shipping-for-members").status, "draft", "the plan is kept as a draft");
  assert.match(readFileSync(join(dir, "docs", "proposals", "P-free-shipping-for-members.md"), "utf8"), /^# Free shipping for members\n\n1\. Members never pay shipping\./);
  const again = handle("PostToolUse", { cwd: dir, tool_name: "ExitPlanMode", tool_input: {}, tool_response: { plan } }, claude);
  assert.match(again.hookSpecificOutput.additionalContext, /P-free-shipping-for-members\.md/, "the same draft is iterated, not numbered");
  const file = join(dir, ".lastro", "proposals", "P-free-shipping-for-members.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), status: "open" }));
  const third = handle("PostToolUse", { cwd: dir, tool_name: "ExitPlanMode", tool_input: {}, tool_response: { plan } }, claude);
  assert.match(third.hookSpecificOutput.additionalContext, /P-free-shipping-for-members-2\.md/, "a proposal out of draft is never overwritten");
  const codexPlan = handle("PostToolUse", { cwd: dir, tool_name: "update_plan", tool_input: { plan: [{ step: "edit fee", status: "pending" }] } }, codex);
  assert.match(codexPlan.hookSpecificOutput.additionalContext, /before the first source edit of this plan/);
});

test("proving streams its events to .lastro/plugin/progress.jsonl, for the mod to draw", { skip }, () => {
  const dir = specified({ build: "true" });
  handle("Stop", { cwd: dir }, claude);
  const events = readFileSync(join(dir, ".lastro", "plugin", "progress.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(events.map((e) => e.event).filter((e) => e !== "progress"), ["build", "start", "proof", "proof", "proof", "proof", "crosscheck", "result"].filter((e) => e !== "crosscheck" || events.some((x) => x.event === "crosscheck")));
  assert.ok(events.some((e) => e.event === "progress"), "the shipping space has 402 inputs: progress events");
  assert.deepEqual(events.filter((e) => e.event === "proof").map((e) => [e.proof, e.verdict]), [["P-free-from-100.F-charge-shipping", "violated"], ["P-members-free.F-charge-shipping", "proved"], ["P-non-member-pays-15.F-charge-shipping", "proved"], ["P-guest-with-40.F-charge-shipping", "evidenced"]]);
  assert.equal(events.at(-1).ok, false);
  const notation = JSON.parse(readFileSync(join(dir, ".lastro", "plugin", "notation.json"), "utf8"));
  assert.equal(notation.proposal, "P-shipping-fee");
  assert.deepEqual(Object.keys(notation.proofs), ["P-free-from-100.F-charge-shipping", "P-members-free.F-charge-shipping", "P-non-member-pays-15.F-charge-shipping", "P-guest-with-40.F-charge-shipping"]);
  assert.match(notation.proofs["P-free-from-100.F-charge-shipping"], /^proof P-free-from-100\.F-charge-shipping on \S+\n/);
});

test("a failed build is reported in the stream and sent back to the agent", { skip }, () => {
  const dir = specified({ build: "echo 'tsc: error TS2322' >&2; exit 1" });
  const out = handle("Stop", { cwd: dir }, claude);
  assert.equal(out.decision, "block");
  assert.match(out.reason, /The build failed[\s\S]*TS2322/);
  const last = readFileSync(join(dir, ".lastro", "plugin", "progress.jsonl"), "utf8").trim().split("\n").at(-1);
  assert.match(JSON.parse(last).error, /TS2322/);
});

test("a bootstrap's failing proofs go to the user's review, never back to the code", { skip }, () => {
  const dir = repoWith();
  assert.equal(lastro(dir, "init", "--model", "model.json").code, 0);
  assert.match(edit(dir, join(dir, "shipping.mjs")).hookSpecificOutput.permissionDecisionReason, /No feature is recorded yet.*cli\.js bootstrap` \(lastro `bootstrap` skill\)/);
  let r = lastro(dir, "bootstrap", "--as", "ana");
  assert.equal(r.code, 3);
  assert.equal(r.body.step, "survey");
  copyFileSync(join(example, "answers", "bootstrap.json"), r.body.answer);
  r = lastro(dir, "bootstrap", "--as", "ana");
  assert.equal(r.code, 1, JSON.stringify(r.body));
  lastro(dir, "review", "P-bootstrap-checkout", "--as", "ana", "approve-all");
  r = lastro(dir, "derive", "P-bootstrap-checkout");
  // The example's proofs answer is written for P-shipping-fee: the same proofs, for the bootstrap's intents.
  writeFileSync(r.body.answer, readFileSync(join(example, "answers", "proofs.json"), "utf8").replaceAll("P-shipping-fee.", "P-bootstrap-checkout."));
  const review = renderReview(snapshot(loadWorkspace(dir)));
  assert.match(review, /_Bootstrap: read from the working tree\. Each intent is what the code does today; check its grounds\._/);
  assert.match(review, /- \*\*I-01\*\* An order with a subtotal of 100 or more pays no shipping\. _\(approved\)_\n  ↳ medium confidence; files `shipping\.mjs`/);
  assert.equal(lastro(dir, "derive", "P-bootstrap-checkout").code, 0);

  handle("PostToolUse", { cwd: dir, tool_name: "Write", tool_input: { file_path: join(dir, "notes.txt") } }, claude);
  const out = handle("Stop", { cwd: dir, stop_hook_active: false }, claude);
  assert.equal(out.decision, undefined, "no fix-the-code loop");
  assert.match(out.systemMessage, /proofs FAILED/);
  assert.match(out.systemMessage, /do not change the code/);
});

test("after the run, the review lists the snapshots, the unexpected changes and the sign-offs still due", () => {
  const p = {
    id: "P-009", name: "Chat", hash: "sha256:x", policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana", decisions: [], threads: [], proofs: [],
    intents: [{ id: "P-009.I-01", description: "It looks right.", status: "approved", approvals: ["ana"], provability: "beyond-proof", beyondProofReason: "human-judgment", source: { quote: "look" } }],
    features: [{ feature: "F-001", slug: "chat", change: "modify", name: "Chat", intents: ["P-009.I-01"] }],
    snapshots: [{ intent: "P-009.I-01", feature: "F-001", kind: "screen", side: "after", path: "docs/P-009/F-001/I-01/after/chat-1.png", sha256: "a" }],
    comparisons: [{ intent: "P-009.I-01", feature: "F-001", kind: "screen", name: "chat-1.png", pixelShare: 0.25 }],
    unexpected: [{ id: "U1", intent: "P-009.I-01", input: { x: 1 }, before: { y: 1 }, after: { y: 2 }, acceptedBy: [] }],
    lastRun: { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] },
  };
  const review = renderReview({ phase: "passed", proposal: p, features: [] });
  assert.match(review, /`docs\/P-009\/F-001\/I-01\/after\/chat-1\.png` \(screen, after, I-01\)/);
  assert.match(review, /25\.00% of pixels changed/);
  assert.match(review, /\*\*U1\*\* I-01 \{"x":1\}: \{"y":1\} → \{"y":2\} _\(to accept\)_/);
  assert.match(review, /\*\*Sign-offs due\*\*[\s\S]*\*\*I-01\*\* waits for a sign-off/);
  p.unexpected[0].acceptedBy = ["bob"];
  p.signoffs = [{ intent: "P-009.I-01", by: "bob", verdict: "signed-off" }];
  const settled = renderReview({ phase: "passed", proposal: p, features: [] });
  assert.match(settled, /accepted by bob/);
  assert.doesNotMatch(settled, /Sign-offs due/);
  assert.ok(isReviewCommand("lastro review P-009 --as ana signoff I-01"));
});

/** Runs f with these environment variables (undefined unsets one), then puts the old values back. */
function withEnv(vars, f) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  try {
    return f();
  } finally {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}

/** A machine for `lastro whoami`: a fake GitHub CLI first on PATH (signed in as iurykrieger, or not) and a git config. */
function fakeMachine({ signedIn, gitName = "" }) {
  const home = mkdtempSync(join(tmpdir(), "lastro-home-"));
  const bin = join(home, "bin");
  mkdirSync(bin);
  const hosts = JSON.stringify({ hosts: { "github.com": [{ login: "iurykrieger", active: true }] } });
  writeFileSync(join(bin, "gh.js"), signedIn
    ? `if (process.argv.includes("--show-token")) console.log("ghp_SECRET"); else console.log(${JSON.stringify(hosts)});`
    : `console.error("You are not logged into any GitHub hosts."); process.exit(1);`);
  if (process.platform === "win32") writeFileSync(join(bin, "gh.cmd"), `@"${process.execPath}" "${join(bin, "gh.js")}" %*\r\n`);
  else {
    writeFileSync(join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, "gh.js")}" "$@"\n`);
    chmodSync(join(bin, "gh"), 0o755);
  }
  writeFileSync(join(home, "gitconfig"), gitName ? `[user]\n\tname = ${gitName}\n\temail = iury@example.com\n` : "");
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  return { HOME: home, USERPROFILE: home, [pathKey]: `${bin}${delimiter}${process.env[pathKey] ?? ""}`, GIT_CONFIG_GLOBAL: join(home, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" };
}

test("the plugin says in one line who will be recorded as the reviewer, and where the name came from", { skip }, () => {
  const ws = loadWorkspace(planned());
  withEnv({ ...fakeMachine({ signedIn: true, gitName: "Iury K" }), LASTRO_REVIEWER: undefined }, () => {
    const line = reviewerLine(ws);
    assert.equal(line, "Reviewer: iurykrieger (from the GitHub CLI's signed-in account); each answer is recorded as theirs.");
    assert.doesNotMatch(line, /ghp_SECRET|example\.com/);
  });
  withEnv({ ...fakeMachine({ signedIn: false, gitName: "Iury K" }), LASTRO_REVIEWER: undefined }, () =>
    assert.equal(reviewerLine(ws), "Reviewer: Iury K (from git's user.name); each answer is recorded as theirs."));
  withEnv({ ...fakeMachine({ signedIn: true }), LASTRO_REVIEWER: "Ana" }, () => assert.equal(reviewerLine(ws), "Reviewer: Ana (from LASTRO_REVIEWER); each answer is recorded as theirs."));
  withEnv({ ...fakeMachine({ signedIn: false }), LASTRO_REVIEWER: "" }, () => assert.match(reviewerLine(ws), /^No reviewer was found on this machine: .*`gh auth login`/));
});

// P-gate-any-implementing-proposal: with several open proposals, the plugin works on the last one being implemented.
const phased = (id, phase) => ({
  id,
  hash: phase === "review-pending" ? undefined : `sha256:${id}`,
  proofs: ["review-pending", "needs-proofs"].includes(phase) ? [] : [{ id: `${id}.PF-01` }],
  lastRun: phase === "failed" ? { ok: false } : phase === "passed" ? { ok: true } : undefined,
});
const clean = { dirty: false, proposalHash: null };

test("the current proposal is the last one that allows code edits, else the last open one", () => {
  const pick = (open, state = clean) => currentOf(open, state)?.id;
  assert.equal(pick([phased("A", "implementing"), phased("B", "review-pending")]), "A");
  assert.equal(pick([phased("A", "review-pending"), phased("B", "implementing")]), "B");
  assert.equal(pick([phased("A", "failed"), phased("B", "review-pending")]), "A");
  assert.equal(pick([phased("A", "failed"), phased("B", "implementing"), phased("C", "review-pending")]), "B");
  assert.equal(pick([phased("A", "passed"), phased("B", "review-pending")]), "B");
  assert.equal(pick([phased("A", "review-pending"), phased("B", "needs-proofs")]), "B");
  // An edit after A's passing run makes it stale: implementing again.
  assert.equal(pick([phased("A", "passed"), phased("B", "review-pending")], { dirty: true, proposalHash: "sha256:A" }), "A");
  assert.equal(pick([]), undefined);
});

test("an approved proposal keeps edits open while a later one is in review", { skip }, () => {
  const dir = specified({ prove: "./shipping.mjs" });
  copyFileSync(join(example, "prose.md"), join(dir, "docs", "proposals", "P-zzz-second.md"));
  // The same prose: the extraction answered for P-shipping-fee is reused, so it lands in review right away.
  assert.equal(lastro(dir, "propose", "docs/proposals/P-zzz-second.md", "--as", "ana").code, 1);
  const s = snapshot(loadWorkspace(dir));
  assert.equal(s.proposal.id, "P-shipping-fee");
  assert.equal(s.phase, "implementing");
  assert.equal(decision(edit(dir, "src/fee.js")), "allow");
  assert.match(renderLine(s), /^Lastro P-shipping-fee /);
  assert.match(renderBoard(s), /P-shipping-fee/);
  // The Stop hook proves the approved proposal; once it passes, the one in review gates edits again.
  assert.match(handle("Stop", { cwd: dir }, claude).systemMessage, /apply P-shipping-fee/);
  const after = snapshot(loadWorkspace(dir));
  assert.equal(after.proposal.id, "P-zzz-second");
  assert.equal(after.phase, "review-pending");
  assert.equal(decision(edit(dir, "src/fee.js")), "deny");
});
