// The stale-plugin warning (P-aviso-plugin-desatualizado) as subjects Lastro can prove: the real version readers from
// scripts/lib.mjs and the real handle() from scripts/lastro-plugin.mjs, on a throwaway repository that publishes the
// plugin in a root marketplace and a throwaway installed copy. Models: docs/models/M-plugin_version.json, M-stale_warning.json.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle } from "../scripts/lastro-plugin.mjs";
import { installedVersion, olderThan, repoPluginVersion } from "../scripts/lib.mjs";

function withDirs(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-version-"));
  try {
    return f(join(root, "repo"), join(root, "installed"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const manifest = (dir, version) => {
  mkdirSync(join(dir, ".claude-plugin"), { recursive: true });
  writeFileSync(join(dir, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "lastro", version }));
};

const marketplace = (repo, form) => {
  mkdirSync(join(repo, ".claude-plugin"), { recursive: true });
  const source = form === "object" ? { source: "local", path: "./plugins/lastro" } : "./plugins/lastro";
  writeFileSync(join(repo, ".claude-plugin", "marketplace.json"), JSON.stringify({ name: "lastro", plugins: [{ name: "lastro", source }] }));
};

// I-01, I-04: the installed copy is stale exactly when both versions are known and it is smaller by major.minor.patch.
export function pluginVersion({ iMajor, iMinor, iPatch, rMajor, rMinor, rPatch, preRelease, marketplace: form, manifest: m }) {
  return withDirs((repo, installed) => {
    mkdirSync(repo, { recursive: true });
    manifest(join(repo, "plugins", "lastro"), `${rMajor}.${rMinor}.${rPatch}`);
    if (form !== "none") marketplace(repo, form);
    if (m === "ok") manifest(installed, `${iMajor}.${iMinor}.${iPatch}${preRelease ? "-rc.1" : ""}`);
    if (m === "broken") {
      mkdirSync(join(installed, ".claude-plugin"), { recursive: true });
      writeFileSync(join(installed, ".claude-plugin", "plugin.json"), "{ not json");
    }
    try {
      const a = installedVersion(installed);
      const b = repoPluginVersion(repo);
      return { stale: Boolean(a && b && olderThan(a, b)), failed: false };
    } catch {
      return { stale: false, failed: true };
    }
  });
}

// I-02, I-03, I-04: SessionStart opens with the line and shows it; a denied edit ends with it; up to date, nothing changes.
export function staleWarning({ stale, harness, event }) {
  return withDirs((repo, installed) => {
    mkdirSync(join(repo, ".lastro", "proposals"), { recursive: true });
    mkdirSync(join(repo, "src"), { recursive: true });
    writeFileSync(join(repo, ".lastro", "plugin.json"), JSON.stringify({ enabled: true, cli: `"${process.execPath}" -e "console.log('{}')"` }));
    writeFileSync(join(repo, ".lastro", "config.json"), JSON.stringify({ subjects: {}, review: { approvals: 1, submitterCanApprove: true } }));
    manifest(join(repo, "plugins", "lastro"), "0.2.0");
    marketplace(repo, "string");
    manifest(installed, stale ? "0.1.1" : "0.2.0");
    const env = { LASTRO_HARNESS: harness, LASTRO_PLUGIN_ROOT: installed };
    const out = event === "session-start"
      ? handle("SessionStart", { cwd: repo, session_id: "s" }, env)
      : handle("PreToolUse", { cwd: repo, session_id: "s", tool_name: harness === "claude" ? "Edit" : "apply_patch", tool_input: { file_path: join(repo, "src", "x.js") } }, env);
    const text = event === "session-start" ? out.hookSpecificOutput?.additionalContext ?? "" : out.hookSpecificOutput?.permissionDecisionReason ?? "";
    const line = /Lastro: the installed plugin is [^\n]*/.exec(text)?.[0] ?? "";
    const command = harness === "codex" ? "Update the lastro plugin in Codex" : "claude plugin marketplace update lastro && claude plugin update lastro@lastro";
    return {
      warned: line !== "",
      first: line !== "" && text.startsWith(line),
      atEnd: line !== "" && text.endsWith(line),
      systemMessage: line !== "" && out.systemMessage === line,
      versions: line.includes("0.1.1") && line.includes("0.2.0"),
      updateCommand: line.includes(command),
      newSession: line.includes("start a new session"),
      denied: out.hookSpecificOutput?.permissionDecision === "deny",
    };
  });
}
