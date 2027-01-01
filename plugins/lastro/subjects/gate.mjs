// The plugin's edit gate as a subject Lastro can prove (model docs/models/M-edit_gate.json): the real phaseOf and
// allowsCodeEdits from scripts/lib.mjs, on a proposal built from the model's inputs.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle } from "../scripts/lastro-plugin.mjs";
import { allowsCodeEdits, currentOf, phaseOf, shellQuote } from "../scripts/lib.mjs";

export function editGate({ approved, proofs, run, stale }) {
  const proposal = {
    hash: approved ? "sha256:approved" : undefined,
    proofs: proofs ? [{ slug: "p-001-pf-01" }] : [],
    lastRun: run === "none" ? undefined : { ok: run === "ok" },
  };
  const phase = phaseOf(proposal, stale);
  return { phase, allowEdit: allowsCodeEdits(phase) };
}

// How the plugin passes the workspace to the CLI (model dir_quote): the real shellQuote from scripts/lib.mjs, and
// whether the shell of that platform hands the CLI the folder unchanged. On Windows, cmd.exe passes the command line on
// and the program splits it as the C runtime does (double quotes group and are dropped, single quotes are plain
// characters); elsewhere, a POSIX shell splits it.
const SAMPLE = {
  win32: { plain: "C:\\repo\\.lastro", space: "C:\\Meus projetos\\repo\\.lastro", quote: "C:\\Users\\o'neil\\repo\\.lastro" },
  posix: { plain: "/home/u/repo/.lastro", space: "/home/u/my repo/.lastro", quote: "/home/u/o'neil/.lastro" },
};

export function dirQuote({ platform, path }) {
  const dir = SAMPLE[platform === "win32" ? "win32" : "posix"][path];
  const arg = shellQuote(dir, platform);
  const quoting = arg.startsWith('"') ? "double" : arg.startsWith("'") ? "single" : "none";
  const argv = (platform === "win32" ? windowsArgv : posixArgv)(`--dir ${arg}`);
  return { quoting, intact: argv.length === 2 && argv[0] === "--dir" && argv[1] === dir };
}

/** Splits a command line as the Microsoft C runtime does. */
export function windowsArgv(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  let started = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\") {
      let n = 0;
      while (line[i] === "\\") n++, i++;
      if (line[i] === '"') {
        cur += "\\".repeat(Math.floor(n / 2));
        if (n % 2) cur += '"';
        else quoted = !quoted;
      } else {
        cur += "\\".repeat(n);
        i--;
      }
      started = true;
    } else if (ch === '"') {
      quoted = !quoted;
      started = true;
    } else if (/\s/.test(ch) && !quoted) {
      if (started) out.push(cur);
      cur = "";
      started = false;
    } else {
      cur += ch;
      started = true;
    }
  }
  if (started) out.push(cur);
  return out;
}

/** Splits a command line as a POSIX shell does (single quotes and backslashes; enough for what shellQuote writes). */
export function posixArgv(line) {
  const out = [];
  let cur = "";
  let started = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'") {
      const end = line.indexOf("'", i + 1);
      cur += line.slice(i + 1, end);
      i = end;
      started = true;
    } else if (ch === "\\") {
      cur += line[++i];
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) out.push(cur);
      cur = "";
      started = false;
    } else {
      cur += ch;
      started = true;
    }
  }
  if (started) out.push(cur);
  return out;
}

// The tests the proposal asks for (model dir_quote_tests), each in the plugin's test file.
const PLUGIN_TESTS = new URL("../test/plugin.test.mjs", import.meta.url);
const QUOTE_TESTS = {
  "windows-rule": /test\("on Windows, --dir goes between double quotes[\s\S]*?"win32"/,
  "posix-rule": /test\("elsewhere, --dir goes bare when simple and between single quotes otherwise[\s\S]*?o'neil/,
  "gate-in-spaced-path": /test\("in a folder with a space, the gate finds the approved proposal/,
};

export function dirQuoteTests({ test }) {
  return { present: existsSync(PLUGIN_TESTS) && QUOTE_TESTS[test].test(readFileSync(PLUGIN_TESTS, "utf8")) };
}

// Which open proposal the plugin works on (model current_proposal): the real currentOf from scripts/lib.mjs, on up to
// two open proposals in list order, each built in the given phase ("absent" leaves it out).
const PHASED = {
  "review-pending": {},
  "needs-proofs": { hash: "sha256:x" },
  implementing: { hash: "sha256:x", proofs: [{ slug: "free-over-100" }] },
  failed: { hash: "sha256:x", proofs: [{ slug: "free-over-100" }], lastRun: { ok: false } },
  passed: { hash: "sha256:x", proofs: [{ slug: "free-over-100" }], lastRun: { ok: true } },
};

export function currentProposal({ first, second }) {
  const open = [["first", first], ["second", second]].filter(([, phase]) => phase !== "absent").map(([id, phase]) => ({ id, ...PHASED[phase] }));
  const chosen = currentOf(open, { dirty: false, proposalHash: null });
  return { chosen: chosen?.id ?? "none", allowEdit: !!chosen && allowsCodeEdits(phaseOf(chosen)) };
}

// The tests the proposal asks for (model current_proposal_tests): the plugin's, and the lastro-board mod's.
const BOARD_TESTS = new URL("../../lastro-board/tests/board.test.tsx", import.meta.url);
const CHOICE_TESTS = {
  "plugin-choice": [PLUGIN_TESTS, /test\("the current proposal is the last one that allows code edits, else the last open one"[\s\S]*?proposalHash: "sha256:A"/],
  "plugin-end-to-end": [PLUGIN_TESTS, /test\("an approved proposal keeps edits open while a later one is in review"[\s\S]*?renderBoard\(s\), \/shipping-fee\/[\s\S]*?handle\("Stop"/],
  "board-mod-choice": [BOARD_TESTS, /test\('the board shows the proposal being implemented, not a later one in review'/],
};

export function currentProposalTests({ test }) {
  const [file, re] = CHOICE_TESTS[test];
  return { present: existsSync(file) && re.test(readFileSync(file, "utf8")) };
}

// A proposal's summary is written by the CLI (model su_gate): an agent's edit of it is denied in both harnesses.
export function gateSummary({ harness }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-plugin-summary-"));
  try {
    const file = join(root, ".lastro", "proposals", "fee.summary.md");
    mkdirSync(join(root, ".lastro", "proposals"), { recursive: true });
    writeFileSync(join(root, ".lastro.yaml"), "plugin: {}\n");
    const out = handle("PreToolUse", { cwd: root, tool_name: "Write", tool_input: { file_path: file, content: "x" } }, { LASTRO_HARNESS: harness });
    return { decision: out.hookSpecificOutput?.permissionDecision ?? "allow" };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
