// Who reviews (P-014, UC "identify-the-reviewer") as subjects Lastro can prove: the real findReviewer, the review
// server's snapshot and the three CLIs' `whoami`, each on a throwaway home folder written from the model's inputs.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findReviewer } from "../dist/src/reviewer.js";
import { createReviewApi } from "../dist/src/ui/server.js";

const CLI = fileURLToPath(new URL("../dist/src/cli.js", import.meta.url));
const REPO = join(fileURLToPath(new URL("..", import.meta.url)), "..", "..");
const SECRET = "sk-ant-oat01-NEVER-SHOWN";
const ORG = "Acme Organization";

const jwt = (claims) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.c2ln`;

function write(root, rel, body) {
  const p = join(root, ...rel.split("/"));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body));
}

function withHome(f) {
  const home = mkdtempSync(join(tmpdir(), "lastro-reviewer-home-"));
  try {
    return f(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** A Claude Code account record, with a key and the organization next to the name: neither may come out. */
const claudeRecord = (account) => ({ primaryApiKey: SECRET, oauthAccount: { accountUuid: "00000000", organizationName: ORG, ...account } });
/** Codex's sign-in record: an API key, access and refresh tokens, and the identity statement with the name and email. */
const codexRecord = (claims) => ({ OPENAI_API_KEY: SECRET, tokens: { id_token: jwt(claims), access_token: SECRET, refresh_token: SECRET }, last_refresh: "2026-12-06" });

const CLAUDE = { Iury: { displayName: "Iury", emailAddress: "iury@example.com" }, "email-only": { emailAddress: "iury.k@example.com" }, Claude: { displayName: "Claude", emailAddress: "claude@example.com" } };
const CODEX = { "Iury K": { name: "Iury K", email: "iury@example.com" }, codex: { name: "codex", email: "codex@example.com" } };
const GIT = { "iury-k": "iury-k@example.com", bot: "bot@example.com" };
const ENV = { Ana: "Ana", empty: "", claude: "claude" };

const outOf = (r, extra = {}) => {
  const text = JSON.stringify(r);
  return {
    reviewer: r.reviewer || "(asks)",
    source: r.source,
    leaked: [SECRET, ORG, "@", "example.com", "id_token", "e30."].some((s) => text.includes(s)),
    agent: /^(claude|codex|agent|assistant|ai|bot)$/i.test(r.reviewer),
    ...extra,
  };
};

// I-01, I-03, I-04, I-05: the order of the sources, read only the name and email, the email fallback, agents refused.
export function reviewerOrder({ env, claude, codex, git }) {
  return withHome((home) => {
    if (claude !== "none") write(home, ".claude.json", claudeRecord(CLAUDE[claude]));
    if (codex !== "none") write(home, ".codex/auth.json", codexRecord(CODEX[codex]));
    const vars = env === "unset" ? {} : { LASTRO_REVIEWER: ENV[env] };
    return outOf(findReviewer({ env: vars, home, platform: "linux", gitEmail: () => (git === "none" ? "" : GIT[git]) }));
  });
}

// I-02: Claude Code's own account record (CLAUDE_CONFIG_DIR, else the home folder), else the Claude desktop app's.
const DESKTOP = { linux: ".config/Claude/config.json", darwin: "Library/Application Support/Claude/config.json", windows: "AppData/Roaming/Claude/config.json" };
export function reviewerRecord({ record, platform }) {
  return withHome((home) => {
    const account = (name) => claudeRecord({ displayName: name });
    if (record === "code" || record === "code-and-desktop" || record === "config-dir") write(home, ".claude.json", account("Code"));
    if (record === "config-dir") write(home, "claude-config/.claude.json", account("ConfigDir"));
    if (record === "desktop" || record === "code-and-desktop") write(home, DESKTOP[platform], account("Desktop"));
    const env = record === "config-dir" ? { CLAUDE_CONFIG_DIR: join(home, "claude-config") } : {};
    const r = findReviewer({ env, home, platform: platform === "windows" ? "win32" : platform, gitEmail: () => "" });
    return { name: r.source === "claude" ? r.reviewer : "(none)" };
  });
}

/** Runs f with these process variables (undefined unsets one) and the working folder, then restores them. */
function withProcess(vars, cwd, f) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const wd = process.cwd();
  for (const [k, v] of Object.entries(vars)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  process.chdir(cwd);
  try {
    return f();
  } finally {
    process.chdir(wd);
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}

/** The process variables of a machine whose home folder is `home`: no other account, no git identity. */
const machine = (home, reviewer) => ({
  HOME: home, USERPROFILE: home, APPDATA: join(home, "AppData", "Roaming"), XDG_CONFIG_HOME: join(home, ".config"),
  CLAUDE_CONFIG_DIR: undefined, CODEX_HOME: undefined, GIT_CONFIG_GLOBAL: join(home, ".gitconfig"), GIT_CONFIG_NOSYSTEM: "1",
  LASTRO_REVIEWER: reviewer,
});

function homeFor(home, source) {
  writeFileSync(join(home, ".gitconfig"), source === "git" ? "[user]\n\temail = iury-k@example.com\n" : "");
  if (source === "claude") write(home, ".claude.json", claudeRecord(CLAUDE.Iury));
  if (source === "codex") write(home, ".codex/auth.json", codexRecord(CODEX["Iury K"]));
}

// I-06: the review server gives the page the reviewer and its source (the header draws them: apps/review/e2e/reviewer.spec.ts).
export function reviewerSnapshot({ source }) {
  return withHome((home) => {
    homeFor(home, source === "env" ? "claude" : source);
    const lastro = join(home, "work", ".lastro");
    mkdirSync(join(lastro, "proposals"), { recursive: true });
    mkdirSync(join(lastro, "usecases"), { recursive: true });
    const snap = withProcess(machine(home, source === "env" ? "Ana" : undefined), home, () => createReviewApi(lastro).snapshot());
    return outOf({ reviewer: snap.reviewer, source: snap.reviewerSource }, { exposes: Object.keys(snap).filter((k) => /reviewer/i.test(k)).sort().join(",") === "reviewer,reviewerSource" });
  });
}

let goBinary;
function cliCommand(cli) {
  if (cli === "ts") return [process.execPath, [CLI]];
  if (cli === "go") {
    if (!goBinary) {
      goBinary = join(mkdtempSync(join(tmpdir(), "lastro-go-")), process.platform === "win32" ? "lastro-go.exe" : "lastro-go");
      const b = spawnSync("go", ["build", "-o", goBinary, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go"), encoding: "utf8" });
      if (b.status !== 0) throw new Error(`go build failed: ${b.stderr}`);
    }
    return [goBinary, []];
  }
  const dll = join(REPO, "sdks", "dotnet", "src", "Lastro.Cli", "bin", "Debug", "net8.0", "Lastro.Cli.dll");
  if (!existsSync(dll)) {
    const b = spawnSync("dotnet", ["build", join(REPO, "sdks", "dotnet", "src", "Lastro.Cli")], { encoding: "utf8" });
    if (b.status !== 0) throw new Error(`dotnet build failed: ${b.stdout}`);
  }
  return ["dotnet", [dll]];
}

// I-08: `whoami` in the TS, Go and .NET CLIs prints the reviewer and its source as JSON, the same as the SDK finds.
export function whoami({ cli, home: source }) {
  return withHome((home) => {
    homeFor(home, source);
    const vars = machine(home, undefined);
    const env = { ...process.env };
    for (const [k, v] of Object.entries(vars)) v === undefined ? delete env[k] : (env[k] = v);
    const [exe, pre] = cliCommand(cli);
    const r = spawnSync(exe, [...pre, "whoami"], { cwd: home, encoding: "utf8", env });
    let body;
    try {
      body = JSON.parse(r.stdout);
    } catch {
      return { json: false, same: false, leaked: false };
    }
    const sdk = withProcess(vars, home, () => findReviewer());
    return { json: r.status === 0 && Object.keys(body).sort().join(",") === "reviewer,source", same: body.reviewer === sdk.reviewer && body.source === sdk.source, leaked: outOf(body).leaked };
  });
}
