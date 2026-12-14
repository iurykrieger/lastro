// The plugin's edit gate as a subject Lastro can prove (model docs/models/M-edit_gate.json): the real phaseOf and
// allowsCodeEdits from scripts/lib.mjs, on a proposal built from the model's inputs.
import { existsSync, readFileSync } from "node:fs";
import { allowsCodeEdits, phaseOf, shellQuote } from "../scripts/lib.mjs";

export function editGate({ approved, proofs, run, stale }) {
  const proposal = {
    hash: approved ? "sha256:approved" : undefined,
    proofs: proofs ? [{ id: "P-001.PF-01" }] : [],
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
