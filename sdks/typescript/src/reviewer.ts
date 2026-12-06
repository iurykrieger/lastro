/**
 * Who reviews: the name that records each approval, amendment, rejection and answer.
 *
 * The first source that gives a usable name wins:
 *   1. LASTRO_REVIEWER: an explicit override (set but empty, every reviewer types their name);
 *   2. the Claude account signed in on this machine: Claude Code's account record, else the Claude desktop app's;
 *   3. the Codex account signed in on this machine: the name in Codex's sign-in record;
 *   4. the part before the `@` of git's user.email;
 * and with none, the review app asks for the name.
 *
 * Only the name and the email address are taken from an account record, never a token or anything else, and
 * nothing is fetched over the network. An account without a name gives the part of its email before the `@`: the
 * full email address is never returned. A name that belongs to an agent is refused wherever it comes from, and the
 * next source is tried.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Names an agent would use. Intents are reviewed by people; the agent is their author, never a reviewer. */
export const AGENT_NAMES = /^(claude|codex|agent|assistant|ai|bot)$/i;

export type ReviewerSource = "env" | "claude" | "codex" | "git" | "none";

export interface FoundReviewer {
  /** The reviewer's name; empty when the reviewer must type it. */
  reviewer: string;
  /** Where the name came from: "env" (LASTRO_REVIEWER), "claude", "codex", "git" or "none". */
  source: ReviewerSource;
}

/** What `findReviewer` looks at. Tests pass a fake home folder and environment. */
export interface ReviewerContext {
  env?: Record<string, string | undefined>;
  home?: string;
  platform?: NodeJS.Platform;
  /** git's user.email; by default `git config user.email`. */
  gitEmail?: () => string;
}

export const isAgentName = (name: string) => AGENT_NAMES.test(name.trim());

/** The part of an email address before the `@`; "" when it is not an email address. */
export function emailName(email: unknown): string {
  if (typeof email !== "string") return "";
  const at = email.indexOf("@");
  return at > 0 ? email.slice(0, at).trim() : "";
}

/** A person's name from an account's name and email: the name, else the email's local part; "" for an agent's. */
function personName(name: unknown, email: unknown): string {
  for (const n of [typeof name === "string" ? name.trim() : "", emailName(email)]) {
    if (!n || n.includes("@")) continue;
    if (isAgentName(n)) return "";
    return n;
  }
  return "";
}

function readJson(path: string): unknown {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
  } catch {
    return undefined;
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Claude Code's account record (`.claude.json`), then the Claude desktop app's, in the order they are read. */
export function claudeAccountFiles(home: string, env: Record<string, string | undefined>, platform: NodeJS.Platform): string[] {
  const code = [...(env.CLAUDE_CONFIG_DIR ? [join(env.CLAUDE_CONFIG_DIR, ".claude.json")] : []), join(home, ".claude.json"), join(home, ".claude", ".claude.json")];
  const desktopDir =
    platform === "win32"
      ? join(env.APPDATA || join(home, "AppData", "Roaming"), "Claude")
      : platform === "darwin"
        ? join(home, "Library", "Application Support", "Claude")
        : join(env.XDG_CONFIG_HOME || join(home, ".config"), "Claude");
  return [...code, join(desktopDir, ".claude.json"), join(desktopDir, "config.json")];
}

/** The signed-in Claude account's name, from the `oauthAccount` of the first record that has one. */
export function claudeAccountName(files: string[]): string {
  for (const f of files) {
    const account = obj(obj(readJson(f)).oauthAccount);
    if (!Object.keys(account).length) continue;
    return personName(account.displayName, account.emailAddress);
  }
  return "";
}

/**
 * The signed-in Codex account's name. Codex keeps the account's name and email only as claims of the identity
 * statement it got at sign-in (`tokens.id_token` in `auth.json`); Lastro decodes the `name` and `email` claims of that
 * statement and nothing else. It never reads the access or refresh token, nor the API key, and keeps no part of the file.
 */
export function codexAccountName(file: string): string {
  const idToken = obj(obj(readJson(file)).tokens).id_token;
  if (typeof idToken !== "string") return "";
  const payload = idToken.split(".")[1];
  if (!payload) return "";
  try {
    const claims = obj(JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")));
    return personName(claims.name, claims.email);
  } catch {
    return "";
  }
}

function gitUserEmail(): string {
  try {
    return execFileSync("git", ["config", "user.email"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

/** The reviewer Lastro would use on this machine, and where the name came from. */
export function findReviewer(ctx: ReviewerContext = {}): FoundReviewer {
  const env = ctx.env ?? process.env;
  const home = ctx.home ?? homedir();
  const platform = ctx.platform ?? process.platform;
  const set = env.LASTRO_REVIEWER;
  if (set !== undefined && !isAgentName(set)) return { reviewer: set.trim(), source: "env" };
  const claude = claudeAccountName(claudeAccountFiles(home, env, platform));
  if (claude) return { reviewer: claude, source: "claude" };
  const codex = codexAccountName(join(env.CODEX_HOME || join(home, ".codex"), "auth.json"));
  if (codex) return { reviewer: codex, source: "codex" };
  const git = personName("", (ctx.gitEmail ?? gitUserEmail)());
  if (git) return { reviewer: git, source: "git" };
  return { reviewer: "", source: "none" };
}
