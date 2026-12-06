import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findReviewer, type ReviewerContext } from "../src/reviewer.js";

const SECRET = "sk-ant-oat01-SECRET";

function home(files: Record<string, unknown> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "lastro-home-"));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

const jwt = (claims: Record<string, unknown>) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.c2ln`;
const claude = (account: Record<string, unknown>) => ({ ".claude.json": { userID: "u", oauthAccount: { accountUuid: "a", ...account }, primaryApiKey: SECRET } });
const codex = (claims: Record<string, unknown>) => ({ ".codex/auth.json": { OPENAI_API_KEY: SECRET, tokens: { id_token: jwt(claims), access_token: SECRET, refresh_token: SECRET } } });
const ctx = (h: string, env: Record<string, string> = {}, email = ""): ReviewerContext => ({ home: h, env, platform: "linux", gitEmail: () => email });

test("the order: LASTRO_REVIEWER, the Claude account, the Codex account, git's email, else ask", () => {
  const both = home({ ...claude({ displayName: "Iury" }), ...codex({ name: "Iury K" }) });
  assert.deepEqual(findReviewer(ctx(both, { LASTRO_REVIEWER: "Ana" }, "iury-k@example.com")), { reviewer: "Ana", source: "env" });
  assert.deepEqual(findReviewer(ctx(both, { LASTRO_REVIEWER: "" }, "iury-k@example.com")), { reviewer: "", source: "env" });
  assert.deepEqual(findReviewer(ctx(both, {}, "iury-k@example.com")), { reviewer: "Iury", source: "claude" });
  assert.deepEqual(findReviewer(ctx(home(codex({ name: "Iury K" })), {}, "iury-k@example.com")), { reviewer: "Iury K", source: "codex" });
  assert.deepEqual(findReviewer(ctx(home(), {}, "iury-k@example.com")), { reviewer: "iury-k", source: "git" });
  assert.deepEqual(findReviewer(ctx(home(), {}, "")), { reviewer: "", source: "none" });
});

test("the Claude account: CLAUDE_CONFIG_DIR first, then the desktop app's record", () => {
  const h = home({ "cfg/.claude.json": { oauthAccount: { displayName: "From config dir" } }, ".claude.json": { oauthAccount: { displayName: "From home" } } });
  assert.equal(findReviewer(ctx(h, { CLAUDE_CONFIG_DIR: join(h, "cfg") })).reviewer, "From config dir");
  assert.equal(findReviewer(ctx(h)).reviewer, "From home");
  const desktop = home({ ".claude.json": { userID: "no account" }, ".config/Claude/config.json": { oauthAccount: { displayName: "Desktop" } } });
  assert.deepEqual(findReviewer(ctx(desktop)), { reviewer: "Desktop", source: "claude" });
  const win = home({ "AppData/Roaming/Claude/config.json": { oauthAccount: { displayName: "Windows" } } });
  assert.equal(findReviewer({ ...ctx(win), platform: "win32" }).reviewer, "Windows");
});

test("without a display name, the email's local part; never the full email", () => {
  const r = findReviewer(ctx(home(claude({ emailAddress: "iury.k@example.com" }))));
  assert.deepEqual(r, { reviewer: "iury.k", source: "claude" });
  const c = findReviewer(ctx(home(codex({ email: "iury@example.com" }))));
  assert.deepEqual(c, { reviewer: "iury", source: "codex" });
  for (const h of [home(claude({ displayName: "iury@example.com" })), home(codex({ name: "iury@example.com" }))]) {
    const out = JSON.stringify(findReviewer(ctx(h)));
    assert.ok(!out.includes("@"), out);
  }
});

test("no token, key or other field of a record reaches the output", () => {
  for (const h of [home(claude({ displayName: "Iury", emailAddress: "iury@example.com", organizationName: "Acme" })), home(codex({ name: "Iury", email: "iury@example.com" }))]) {
    const out = JSON.stringify(findReviewer(ctx(h)));
    for (const leak of [SECRET, "Acme", "example.com", "id_token"]) assert.ok(!out.includes(leak), `${leak} in ${out}`);
  }
});

test("an agent's name is refused from any source, and the next source is tried", () => {
  const h = home({ ...claude({ displayName: "Claude" }), ...codex({ name: "codex" }) });
  assert.deepEqual(findReviewer(ctx(h, { LASTRO_REVIEWER: "assistant" }, "bot@example.com")), { reviewer: "", source: "none" });
  assert.deepEqual(findReviewer(ctx(h, { LASTRO_REVIEWER: "agent" }, "iury@example.com")), { reviewer: "iury", source: "git" });
});

test("broken records are skipped", () => {
  const h = home({ ".claude.json": "{not json", ".codex/auth.json": { tokens: { id_token: "not-a-jwt" } } });
  assert.deepEqual(findReviewer(ctx(h, {}, "ana@example.com")), { reviewer: "ana", source: "git" });
});
