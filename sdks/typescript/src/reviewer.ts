/**
 * Who reviews: the name that records each approval, amendment, rejection and answer (P-014).
 *
 * The GitHub CLI is a required dependency of Lastro, so the reviewer is the GitHub account signed in to it on this
 * machine (the active github.com account in `gh auth status`): its login is the name, and its avatar on GitHub the
 * picture. Without a signed-in GitHub CLI account, the reviewer is git's `user.name`, and the picture is the name's
 * initials (drawn by the review app). LASTRO_REVIEWER, when set, overrides both, only for tests and CI.
 *
 * Nothing else is read: no email address and no token is ever asked for, shown or recorded. An agent's name is not
 * skipped here: the review server refuses every action under it, whatever source gave it.
 */
import { execFileSync, spawnSync, type ExecFileSyncOptionsWithStringEncoding } from "node:child_process";
import { statSync } from "node:fs";
import { join } from "node:path";

/** Names an agent would use. Intents are reviewed by people; the agent is their author, never a reviewer. */
export const AGENT_NAMES = /^(claude|codex|agent|assistant|ai|bot)$/i;

export type ReviewerSource = "env" | "github" | "git" | "none";

export interface FoundReviewer {
  /** The reviewer's name: the GitHub login, git's user.name or LASTRO_REVIEWER; "" when none was found. */
  reviewer: string;
  /** The reviewer's picture: the GitHub avatar's address, or "" (the app draws the name's initials). */
  avatar: string;
  /** Where the name came from: "env" (LASTRO_REVIEWER), "github", "git" or "none". */
  source: ReviewerSource;
}

/** What `findReviewer` looks at. Tests pass their own environment and commands. */
export interface ReviewerContext {
  env?: Record<string, string | undefined>;
  /** The login of the GitHub CLI's active github.com account, "" when none; by default from `gh auth status`. */
  githubLogin?: () => string;
  /** git's user.name; by default `git config user.name`. */
  gitName?: () => string;
}

export const isAgentName = (name: string) => AGENT_NAMES.test(name.trim());

/** The avatar of a GitHub login: GitHub serves it at github.com/<login>.png. */
export const githubAvatar = (login: string) => `https://github.com/${encodeURIComponent(login)}.png`;

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/**
 * The file Windows' shell runs for `cmd`: the first PATH folder, in order, holding cmd plus a PATHEXT extension, tried
 * in order (.COM;.EXE;.BAT;.CMD without PATHEXT). Empty and quoted entries are fine; only files count. "" when none.
 */
export function findOnWindowsPath(cmd: string, env: Record<string, string | undefined> = process.env): string {
  const get = (name: string) => env[Object.keys(env).find((k) => k.toUpperCase() === name) ?? name] ?? "";
  const exts = (get("PATHEXT") || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  for (const dir of get("PATH").split(";").map((d) => d.replace(/"/g, "").trim()).filter(Boolean)) {
    for (const ext of exts) {
      const file = join(dir, cmd + ext.toLowerCase());
      try {
        if (statSync(file).isFile()) return file;
      } catch {
        // Not there.
      }
    }
  }
  return "";
}

const OPTIONS: ExecFileSyncOptionsWithStringEncoding = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000, windowsHide: true };

/**
 * Runs cmd, on Windows the one its shell would (Node's own lookup skips PATHEXT, so a gh.cmd first on PATH lost to a
 * gh.exe later on it, #92). A .cmd or .bat runs through cmd.exe, which Node refuses to start one without.
 */
function exec(cmd: string, args: string[]): string {
  if (process.platform !== "win32") return execFileSync(cmd, args, OPTIONS);
  const file = findOnWindowsPath(cmd);
  if (!file) return "";
  if (!/\.(cmd|bat)$/i.test(file)) return execFileSync(file, args, OPTIONS);
  // ponytail: args are joined unescaped: only the fixed literals of ghLogin may reach here, never user input.
  const r = spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `""${file}" ${args.join(" ")}"`], { ...OPTIONS, windowsVerbatimArguments: true });
  return r.stdout ?? "";
}

function run(cmd: string, args: string[]): string {
  try {
    return exec(cmd, args);
  } catch (e) {
    // `gh auth status` exits 1 when a token fails to validate (offline, expired) but still prints the account.
    const out = (e as { stdout?: string }).stdout;
    return typeof out === "string" ? out : "";
  }
}

/**
 * The active github.com account of the GitHub CLI, from `gh auth status --json hosts` (no token is asked for:
 * without --show-token the JSON carries none). Older GitHub CLIs without --json print "account <login>".
 */
export function ghLogin(): string {
  const json = run("gh", ["auth", "status", "--hostname", "github.com", "--json", "hosts"]);
  try {
    const hosts = (JSON.parse(json) as { hosts?: Record<string, { login?: string; active?: boolean }[]> }).hosts ?? {};
    const accounts = hosts["github.com"] ?? [];
    const login = (accounts.find((a) => a.active) ?? accounts[0])?.login ?? "";
    if (LOGIN.test(login)) return login;
  } catch {
    // Not JSON: an older GitHub CLI.
  }
  const text = run("gh", ["auth", "status", "--hostname", "github.com"]);
  const m = /Logged in to github\.com (?:account|as) ([A-Za-z0-9-]+)/.exec(text);
  return m && LOGIN.test(m[1]!) ? m[1]! : "";
}

function gitUserName(): string {
  return run("git", ["config", "user.name"]).trim();
}

/** The reviewer Lastro would use on this machine, its picture, and where the name came from. */
export function findReviewer(ctx: ReviewerContext = {}): FoundReviewer {
  const env = ctx.env ?? process.env;
  const set = env.LASTRO_REVIEWER?.trim();
  if (set) return { reviewer: set, avatar: "", source: "env" };
  const login = (ctx.githubLogin ?? ghLogin)().trim();
  if (login) return { reviewer: login, avatar: githubAvatar(login), source: "github" };
  const name = (ctx.gitName ?? gitUserName)().trim();
  // A name is never an email address: an identity that holds one is not shown.
  if (name && !name.includes("@")) return { reviewer: name, avatar: "", source: "git" };
  return { reviewer: "", avatar: "", source: "none" };
}
