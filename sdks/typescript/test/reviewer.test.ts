import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { findReviewer, ghLogin, githubAvatar } from "../src/reviewer.js";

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
