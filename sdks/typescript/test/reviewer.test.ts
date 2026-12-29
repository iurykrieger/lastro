import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { findOnWindowsPath, findReviewer } from "../src/workspace.js";

/** The reviewer on a machine with this GitHub account, git user.name and LASTRO_REVIEWER. */
function found(login: string, name: string, reviewer?: string) {
  const gh = fakeGh(login ? `console.log(${JSON.stringify(JSON.stringify({ hosts: { "github.com": [{ login, active: true }] } }))});` : "process.exit(1);");
  writeFileSync(join(gh, "gitconfig"), name ? `[user]\n\tname = ${name}\n` : "");
  return withEnv({ PATH: `${gh}${delimiter}${process.env.PATH}`, LASTRO_REVIEWER: reviewer, ...NO_GIT, GIT_CONFIG_GLOBAL: join(gh, "gitconfig") }, findReviewer);
}
/** Git reads no other configuration of this machine. */
const NO_GIT = { GIT_CONFIG_NOSYSTEM: "1", GIT_DIR: join(tmpdir(), "no-repository"), GIT_CONFIG_GLOBAL: join(tmpdir(), "no-config") };

function withEnv<T>(env: Record<string, string | undefined>, f: () => T): T {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const set = (e: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries(e)) if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };
  set(env);
  try {
    return f();
  } finally {
    set(saved);
  }
}

test("the reviewer is the GitHub CLI's account, else git's user.name; LASTRO_REVIEWER overrides both", () => {
  assert.deepEqual(found("iurykrieger", "Iury K"), { reviewer: "iurykrieger", avatar: "https://github.com/iurykrieger.png", source: "github" });
  assert.deepEqual(found("", "Iury K"), { reviewer: "Iury K", avatar: "", source: "git" });
  assert.deepEqual(found("iurykrieger", "Iury K", "ana"), { reviewer: "ana", avatar: "", source: "env" });
  // Set but empty, it overrides nothing.
  assert.equal(found("iurykrieger", "Iury K", " ").source, "github");
  assert.deepEqual(found("", ""), { reviewer: "", avatar: "", source: "none" });
});

test("an email address is never the reviewer", () => {
  assert.deepEqual(found("", "iury@example.com"), { reviewer: "", avatar: "", source: "none" });
});

test("an agent's name is found as it is: the review server refuses every action under it", () => {
  assert.equal(found("", "claude").reviewer, "claude");
  assert.equal(found("bot", "Iury").reviewer, "bot");
});

/** A fake `gh` first on PATH that prints what a GitHub CLI prints, and records it was never asked for a token. */
function fakeGh(script: string): string {
  const dir = mkdtempSync(join(tmpdir(), "lastro-gh-"));
  const js = join(dir, "gh.js");
  writeFileSync(js, script);
  if (process.platform === "win32") writeFileSync(join(dir, "gh.cmd"), `@"${process.execPath}" "${js}" %*\r\n`);
  else {
    writeFileSync(join(dir, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`);
    chmodSync(join(dir, "gh"), 0o755);
  }
  return dir;
}

const ghLogin = (path: string) => withEnv({ PATH: `${path}${delimiter}${process.env.PATH}`, LASTRO_REVIEWER: undefined, ...NO_GIT }, findReviewer).reviewer;

test("the GitHub account: reads the active github.com account from `gh auth status --json hosts`, without a token", () => {
  const json = { hosts: { "github.com": [{ login: "other", active: false, state: "success" }, { login: "iurykrieger", active: true, state: "success" }] } };
  const dir = fakeGh(`const a = process.argv.slice(2);
if (a.includes("--show-token") || a[0] === "auth" && a[1] === "token") { console.log("ghp_SECRET"); process.exit(0); }
if (a.includes("--json")) { console.log(${JSON.stringify(JSON.stringify(json))}); process.exit(1); }
process.exit(1);`);
  assert.equal(ghLogin(dir), "iurykrieger");
});

test("the GitHub account: falls back to the text of older GitHub CLIs, and gives nothing when no one is signed in", () => {
  const old = fakeGh(`if (process.argv.includes("--json")) { console.error("unknown flag: --json"); process.exit(1); }
console.log("github.com\\n  ✓ Logged in to github.com account iurykrieger (keyring)\\n  - Active account: true");`);
  assert.equal(ghLogin(old), "iurykrieger");
  const none = fakeGh(`console.error("You are not logged into any GitHub hosts. To log in, run: gh auth login"); process.exit(1);`);
  assert.equal(ghLogin(none), "");
});

/** Two folders A and B with these files (a name ending in / is a folder), and the PATH and PATHEXT that list them. */
function layout(a: string[], b: string[]) {
  const root = mkdtempSync(join(tmpdir(), "lastro-which-"));
  const A = join(root, "A");
  const B = join(root, "B");
  for (const [dir, names] of [[A, a], [B, b]] as const) {
    mkdirSync(dir, { recursive: true });
    for (const n of names) n.endsWith("/") ? mkdirSync(join(dir, n.slice(0, -1))) : writeFileSync(join(dir, n), "");
  }
  return { A, B };
}

test("findOnWindowsPath takes the first file across PATH folders in order, then PATHEXT extensions in order", () => {
  const PATHEXT = ".COM;.EXE;.BAT;.CMD";
  let { A, B } = layout(["gh.cmd"], ["gh.exe"]);
  assert.equal(findOnWindowsPath("gh", { PATH: `${A};${B}`, PATHEXT }), join(A, "gh.cmd"));
  ({ A, B } = layout(["gh.exe", "gh.cmd"], []));
  assert.equal(findOnWindowsPath("gh", { PATH: `${A};${B}`, PATHEXT: ".CMD;.EXE" }), join(A, "gh.cmd"));
  // Without PATHEXT: .COM, .EXE, .BAT, .CMD.
  assert.equal(findOnWindowsPath("gh", { PATH: `${A};${B}` }), join(A, "gh.exe"));
  // Empty and quoted entries, and the variable spelled Path.
  ({ A, B } = layout(["gh.cmd"], []));
  assert.equal(findOnWindowsPath("gh", { Path: `;"${A}";;`, PATHEXT }), join(A, "gh.cmd"));
  // Only files count.
  ({ A, B } = layout(["gh.exe/"], ["gh.exe"]));
  assert.equal(findOnWindowsPath("gh", { PATH: `${A};${B}`, PATHEXT }), join(B, "gh.exe"));
  ({ A, B } = layout([], []));
  assert.equal(findOnWindowsPath("gh", { PATH: `${A};${B}`, PATHEXT }), "");
});

test("on Windows, Lastro runs a gh.cmd first on PATH, not a gh.exe later on PATH", { skip: process.platform !== "win32" }, () => {
  const json = { hosts: { "github.com": [{ login: "fixture-login", active: true }] } };
  const fake = fakeGh(`const a = process.argv.slice(2);
if (a.includes("--json")) { console.log(${JSON.stringify(JSON.stringify(json))}); process.exit(0); }
process.exit(1);`);
  const later = mkdtempSync(join(tmpdir(), "lastro-gh-exe-"));
  copyFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe"), join(later, "gh.exe"));
  assert.equal(ghLogin(`${fake}${delimiter}${later}`), "fixture-login");
  const out = fakeGh(`console.error("You are not logged into any GitHub hosts."); process.exit(1);`);
  assert.equal(ghLogin(`${out}${delimiter}${later}`), "");
});
