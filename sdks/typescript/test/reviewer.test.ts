import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { findOnWindowsPath, findReviewer, ghLogin, githubAvatar } from "../src/reviewer.js";

const ctx = (login: string, name: string, env: Record<string, string> = {}) => ({ env, githubLogin: () => login, gitName: () => name });

test("the reviewer is the GitHub CLI's account, else git's user.name; LASTRO_REVIEWER overrides both", () => {
  assert.deepEqual(findReviewer(ctx("iurykrieger", "Iury K")), { reviewer: "iurykrieger", avatar: "https://github.com/iurykrieger.png", source: "github" });
  assert.deepEqual(findReviewer(ctx("", "Iury K")), { reviewer: "Iury K", avatar: "", source: "git" });
  assert.deepEqual(findReviewer(ctx("iurykrieger", "Iury K", { LASTRO_REVIEWER: "ana" })), { reviewer: "ana", avatar: "", source: "env" });
  // Set but empty, it overrides nothing.
  assert.deepEqual(findReviewer(ctx("iurykrieger", "Iury K", { LASTRO_REVIEWER: " " })), { reviewer: "iurykrieger", avatar: githubAvatar("iurykrieger"), source: "github" });
  assert.deepEqual(findReviewer(ctx("", "")), { reviewer: "", avatar: "", source: "none" });
});

test("an email address is never the reviewer", () => {
  assert.deepEqual(findReviewer(ctx("", "iury@example.com")), { reviewer: "", avatar: "", source: "none" });
});

test("an agent's name is found as it is: the review server refuses every action under it", () => {
  assert.equal(findReviewer(ctx("", "claude")).reviewer, "claude");
  assert.equal(findReviewer(ctx("bot", "Iury")).reviewer, "bot");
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

function withPath<T>(dir: string, f: () => T): T {
  const saved = process.env.PATH;
  process.env.PATH = `${dir}${delimiter}${saved}`;
  try {
    return f();
  } finally {
    process.env.PATH = saved;
  }
}

test("ghLogin reads the active github.com account from `gh auth status --json hosts`, without a token", () => {
  const json = { hosts: { "github.com": [{ login: "other", active: false, state: "success" }, { login: "iurykrieger", active: true, state: "success" }] } };
  const dir = fakeGh(`const a = process.argv.slice(2);
if (a.includes("--show-token") || a[0] === "auth" && a[1] === "token") { console.log("ghp_SECRET"); process.exit(0); }
if (a.includes("--json")) { console.log(${JSON.stringify(JSON.stringify(json))}); process.exit(1); }
process.exit(1);`);
  assert.equal(withPath(dir, ghLogin), "iurykrieger");
});

test("ghLogin falls back to the text of older GitHub CLIs, and gives nothing when no one is signed in", () => {
  const old = fakeGh(`if (process.argv.includes("--json")) { console.error("unknown flag: --json"); process.exit(1); }
console.log("github.com\\n  ✓ Logged in to github.com account iurykrieger (keyring)\\n  - Active account: true");`);
  assert.equal(withPath(old, ghLogin), "iurykrieger");
  const none = fakeGh(`console.error("You are not logged into any GitHub hosts. To log in, run: gh auth login"); process.exit(1);`);
  assert.equal(withPath(none, ghLogin), "");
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

test("on Windows, ghLogin runs a gh.cmd first on PATH, not a gh.exe later on PATH", { skip: process.platform !== "win32" }, () => {
  const json = { hosts: { "github.com": [{ login: "fixture-login", active: true }] } };
  const fake = fakeGh(`const a = process.argv.slice(2);
if (a.includes("--json")) { console.log(${JSON.stringify(JSON.stringify(json))}); process.exit(0); }
process.exit(1);`);
  const later = mkdtempSync(join(tmpdir(), "lastro-gh-exe-"));
  copyFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe"), join(later, "gh.exe"));
  assert.equal(withPath(`${fake}${delimiter}${later}`, ghLogin), "fixture-login");
  const out = fakeGh(`console.error("You are not logged into any GitHub hosts."); process.exit(1);`);
  assert.equal(withPath(`${out}${delimiter}${later}`, ghLogin), "");
});
