// The plugin reading .lastro.yaml (P-essential-config-in-lastro-yaml) as subjects Lastro can prove: the real handle()
// and loadWorkspace() from scripts/, on a throwaway repository whose `lastro` CLI is a stub that answers status and
// prove as the model's inputs say. The models are in docs/models/.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle } from "../scripts/lastro-plugin.mjs";
import { allowsCodeEdits, loadWorkspace, phaseOf, yamlOf } from "../scripts/lib.mjs";

const STUB = `const a = process.argv.slice(2);
const ok = process.env.LASTRO_STUB_OK === "1";
if (a[0] === "status" && a[1] && !a[1].startsWith("--")) console.log(JSON.stringify({ status: "status", pending: [] }));
else if (a[0] === "status") console.log(JSON.stringify({ status: "status", proposals: [{ id: "P-001", status: "open" }] }));
else if (a[0] === "prove") { console.log(JSON.stringify({ event: "start" })); console.log(JSON.stringify({ event: "result", ok, feedback: ok ? "" : "P-001.PF-01 fails" })); process.exitCode = ok ? 0 : 1; }
else console.log("{}");
`;

function withRepo(yaml, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-plugin-config-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "proposals"), { recursive: true });
    writeFileSync(join(root, "stub.mjs"), STUB);
    writeFileSync(join(root, ".lastro.yaml"), yaml(`"${process.execPath}" "${join(root, "stub.mjs")}"`));
    return f(root, dir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const PROPOSAL = (lastRun) => ({
  id: "P-001", slug: "change", name: "Change", status: "open", hash: "sha256:approved", policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana",
  intents: [], decisions: [], features: [], notPromised: [],
  proofs: [{ id: "P-001.PF-01", description: "y is x", intent: "P-001.I-01" }],
  ...(lastRun ? { lastRun: { ok: false, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] } } : {}),
});

// I-11: the Stop hook by level: required blocks on a failure; warn proves and shows the failures without blocking;
// none does not prove.
export function stopEnforcement({ level, fails }) {
  return withRepo((cli) => yamlOf({ cli, prove: "code.mjs" }, { proofs: { enforcement: level } }), (root, dir) => {
    writeFileSync(join(dir, "proposals", "P-001.json"), JSON.stringify(PROPOSAL(false)));
    mkdirSync(join(dir, "plugin"), { recursive: true });
    writeFileSync(join(dir, "plugin", "state.json"), JSON.stringify({ attempts: 0, dirty: true, proposalHash: "sha256:approved" }));
    process.env.LASTRO_STUB_OK = fails ? "0" : "1";
    const out = handle("Stop", { cwd: root }, {});
    const progress = join(dir, "plugin", "progress.jsonl");
    const events = existsSync(progress) ? readFileSync(progress, "utf8").trim().split("\n").map((l) => JSON.parse(l).event) : [];
    return {
      block: out.decision === "block",
      proved: events.includes("result"),
      shown: /P-001\.PF-01 fails/.test(`${out.reason ?? ""}\n${out.systemMessage ?? ""}`),
    };
  });
}

// I-12: an agent's edit of .lastro.yaml asks the user in Claude Code and is denied in Codex; a subject file is denied.
export function gateConfigFiles({ harness, file }) {
  return withRepo((cli) => yamlOf({ cli }), (root) => {
    const path = file === "yaml" ? join(root, ".lastro.yaml") : join(root, "docs", "subjects", "S-toy.json");
    const out = handle("PreToolUse", { cwd: root, tool_name: "Write", tool_input: { file_path: path, content: "x" } }, { LASTRO_HARNESS: harness });
    return { decision: out.hookSpecificOutput?.permissionDecision ?? "allow" };
  });
}

// I-13: under none the gate lets code edits through once the proposal is approved, until it is applied; under required
// and warn the rule is the one it was (approved, proofs derived, and not passed since the last edit).
export function gateEnforcement({ level, approved, proofs, run, stale, applied }) {
  // The phase of the current proposal, as snapshot() gives it: an applied proposal is no longer current.
  const proposal = { hash: approved ? "sha256:approved" : undefined, proofs: proofs ? [{ id: "P-001.PF-01" }] : [], lastRun: run === "none" ? undefined : { ok: run === "ok" } };
  const phase = applied ? "no-proposal" : phaseOf(proposal, stale);
  return { allowEdit: allowsCodeEdits(phase, level) };
}

// I-14: the plugin acts only where .lastro.yaml has a plugin key without enabled: false, and reads its options there.
export function pluginActivation({ pluginKey, maxIterations }) {
  return withRepo(
    (cli) => {
      if (pluginKey === "absent") return "language: en-US\n";
      return yamlOf({ cli, ...(pluginKey === "disabled" ? { enabled: false } : {}), ...(maxIterations === "three" ? { maxIterations: 3 } : {}) });
    },
    (root) => {
      const ws = loadWorkspace(root);
      return { active: !!ws?.config.enabled, maxIterations: Math.min(9, Number(ws?.config.maxIterations ?? 0)) };
    },
  );
}
