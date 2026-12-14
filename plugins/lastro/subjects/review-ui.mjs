// The plugin opening the review UI (P-012.I-06..I-09, I-12) as a subject Lastro can prove: the real handle() from
// scripts/, on a throwaway repository whose `lastro` CLI is a stub. The stub answers status with a proposal waiting for
// review, and `ui` with an address or a failure, as the model's inputs say; it records each `ui` it is asked for.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handle, openInBrowser, reviewerLine, waitingItems } from "../scripts/lastro-plugin.mjs";
import { loadWorkspace } from "../scripts/lib.mjs";

const STUB = `const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "status" && a[1] && !a[1].startsWith("--")) console.log(JSON.stringify({ status: "status", pending: ["P-001.I-01"] }));
else if (a[0] === "status") console.log(JSON.stringify({ status: "status", proposals: [{ id: "P-001", status: "open" }] }));
else if (a[0] === "ui") {
  fs.appendFileSync(process.env.LASTRO_STUB_UI_LOG, a.slice(1).join(" ") + "\\n");
  if (process.env.LASTRO_STUB_UI === "1") console.log(JSON.stringify({ status: "ui", url: "http://127.0.0.1:5175/#/proposals/P-001", pid: 4242, port: 5175 }));
  else { console.log(JSON.stringify({ error: "the review UI cannot start: no free port from 5175 to 5224" })); process.exitCode = 2; }
}
else console.log("{}");
`;

const intent = { id: "P-001.I-01", description: "y is x", feature: "F-001", status: "proposed", approvals: [], provability: "formal", source: { quote: "y is x" }, replaces: [] };
const proposal = {
  id: "P-001", slug: "change", name: "Change", status: "open", policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana",
  intents: [intent], decisions: [], threads: [], proofs: [], notPromised: [],
  features: [{ feature: "F-001", slug: "rule", change: "add", name: "Rule", intents: [intent.id] }],
};

export function reviewUiOpen({ fresh, starts, browser, off }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-review-ui-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "proposals"), { recursive: true });
    mkdirSync(join(dir, "plugin"), { recursive: true });
    writeFileSync(join(root, "stub.cjs"), STUB);
    writeFileSync(join(dir, "plugin.json"), JSON.stringify({ enabled: true, cli: `"${process.execPath}" "${join(root, "stub.cjs")}"`, ...(off ? { ui: false } : {}) }));
    writeFileSync(join(dir, "config.json"), JSON.stringify({ models: {}, subjects: {}, review: { approvals: 1, submitterCanApprove: true } }));
    writeFileSync(join(dir, "proposals", "P-001.json"), JSON.stringify(proposal));
    // Not fresh: the page was already opened for exactly what waits now.
    if (!fresh) writeFileSync(join(dir, "plugin", "state.json"), JSON.stringify({ attempts: 0, dirty: false, proposalHash: null, reviewUi: { proposal: "P-001", waiting: waitingItems(proposal), mode: "ui" } }));
    const log = join(root, "ui.log");
    const opened = join(root, "opened.log");
    process.env.LASTRO_STUB_UI = starts ? "1" : "0";
    process.env.LASTRO_STUB_UI_LOG = log;
    const env = {
      LASTRO_HARNESS: "claude",
      LASTRO_BROWSER: browser,
      LASTRO_OPEN: `"${process.execPath}" -e "require('fs').appendFileSync(process.argv[1], process.argv[2])" "${opened}"`,
    };
    const out = handle("PostToolUse", { cwd: root, session_id: "s1", tool_name: "Bash", tool_input: { command: "lastro status" } }, env);
    const context = out.hookSpecificOutput?.additionalContext ?? "";
    return {
      started: existsSync(log) && readFileSync(log, "utf8").trim().split("\n").length === 1 && readFileSync(log, "utf8").startsWith("P-001"),
      systemOpened: existsSync(opened) && readFileSync(opened, "utf8") === "http://127.0.0.1:5175/#/proposals/P-001",
      asksAgent: context.includes("Open http://127.0.0.1:5175/#/proposals/P-001 in the browser built into your app"),
      asksInChat: context.startsWith("Show the user this review exactly as written"),
      waits: context.includes("is open in the review UI, with the address, and wait") || context.includes("The review is open in the review UI; wait for the user"),
      saysFailed: context.includes("The review UI could not start: the review UI cannot start: no free port") && (out.systemMessage ?? "").includes("The review UI could not start"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// P-open-command-without-sh: LASTRO_OPEN runs through the platform's shell on any PATH (one with no sh, here) and gets
// the address intact as one argument. With exeSpaces the command is a script in a folder whose name has a space.
const ADDRESSES = { plain: "http://127.0.0.1:5175/", hash: "http://127.0.0.1:5175/#/proposals/P-001", query: "http://127.0.0.1:5175/#/proposals/P-001?a=1&b=2" };
export function openCommand({ shOnPath, address, exeSpaces, exit }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-open-"));
  const path = process.env.PATH;
  try {
    const got = join(root, "got.json");
    const record = `require('fs').writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2))); process.exitCode = ${exit === "zero" ? 0 : 3}`;
    let cmd = `"${process.execPath}" -e "${record}" "${got}"`;
    if (exeSpaces) {
      const win = process.platform === "win32";
      const bin = join(root, "my opener");
      mkdirSync(bin);
      const script = join(bin, win ? "open.cmd" : "open");
      writeFileSync(script, win ? `@${cmd} %*\r\n` : `#!/bin/sh\nexec ${cmd} "$@"\n`, { mode: 0o755 });
      cmd = `"${script}"`;
    }
    if (!shOnPath) process.env.PATH = dirname(process.execPath); // only node's folder: no sh, on any OS
    const opened = openInBrowser(ADDRESSES[address], { LASTRO_OPEN: cmd });
    process.env.PATH = path;
    const args = existsSync(got) ? JSON.parse(readFileSync(got, "utf8")) : [];
    return { opened, intact: args.length === 1 && args[0] === ADDRESSES[address] };
  } finally {
    process.env.PATH = path;
    rmSync(root, { recursive: true, force: true });
  }
}

// P-014.I-08: the plugin's review says in one line who will be recorded as the reviewer, through the real `lastro
// whoami`, on a machine with a GitHub CLI account, only git's user.name, or nothing, with LASTRO_REVIEWER set or not.
const CLI_JS = join(fileURLToPath(new URL("../../..", import.meta.url)), "sdks", "typescript", "dist", "src", "cli.js");
const LINE_MACHINES = {
  env: { gh: "json-active", gitName: "Iury K", reviewer: "Ana", name: "Ana", from: "(from LASTRO_REVIEWER)" },
  github: { gh: "json-active", gitName: "Iury K", name: "iurykrieger", from: "(from the GitHub CLI's signed-in account)" },
  git: { gh: "signed-out", gitName: "Iury K", name: "Iury K", from: "(from git's user.name)" },
  none: { gh: "signed-out" },
};
export async function pluginReviewerLine({ source }) {
  const { fakeMachine } = await import("../../../sdks/typescript/subjects/reviewer.mjs");
  const root = mkdtempSync(join(tmpdir(), "lastro-reviewer-line-"));
  const m = LINE_MACHINES[source];
  const vars = { ...fakeMachine(root, m).vars, LASTRO_REVIEWER: m.reviewer };
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  try {
    mkdirSync(join(root, ".lastro"), { recursive: true });
    writeFileSync(join(root, ".lastro", "plugin.json"), JSON.stringify({ enabled: true, cli: `"${process.execPath}" "${CLI_JS}"` }));
    for (const [k, v] of Object.entries(vars)) v === undefined ? delete process.env[k] : (process.env[k] = v);
    const line = reviewerLine(loadWorkspace(root));
    return {
      oneLine: !line.includes("\n") && line.length > 0,
      namesReviewer: m.name !== undefined && line.startsWith(`Reviewer: ${m.name} (`),
      namesSource: m.from !== undefined && line.includes(m.from),
      saysSignIn: line.startsWith("No reviewer was found on this machine") && line.includes("gh auth login"),
      leaked: /ghp_|@|example\.com/.test(line),
    };
  } finally {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
    rmSync(root, { recursive: true, force: true });
  }
}
