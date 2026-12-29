// .lastro.yaml in the plugin (P-essential-config-in-lastro-yaml): the enforcement level drives Stop and the gate,
// and the vendored YAML reader reads the file as the engine does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml } from "../scripts/yaml.mjs";
import { gateConfigFiles, gateEnforcement, pluginActivation, stopEnforcement } from "../subjects/config.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const sdk = join(here, "..", "..", "..", "sdks", "typescript", "dist", "src", "workspace.js");

test("Stop by level: required blocks, warn shows the failures without blocking, none does not prove", () => {
  assert.deepEqual(stopEnforcement({ level: "required", fails: true }), { block: true, proved: true, shown: true });
  assert.deepEqual(stopEnforcement({ level: "warn", fails: true }), { block: false, proved: true, shown: true });
  assert.deepEqual(stopEnforcement({ level: "none", fails: true }), { block: false, proved: false, shown: false });
  assert.equal(stopEnforcement({ level: "warn", fails: false }).block, false);
});

test("the gate: none lets code through once approved; .lastro.yaml asks in Claude Code, subjects are denied", () => {
  assert.equal(gateEnforcement({ level: "none", approved: true, proofs: false, run: "none", stale: false, applied: false }).allowEdit, true);
  assert.equal(gateEnforcement({ level: "none", approved: false, proofs: false, run: "none", stale: false, applied: false }).allowEdit, false);
  assert.equal(gateEnforcement({ level: "warn", approved: true, proofs: false, run: "none", stale: false, applied: false }).allowEdit, false);
  assert.equal(gateConfigFiles({ harness: "claude", file: "yaml" }).decision, "ask");
  assert.equal(gateConfigFiles({ harness: "codex", file: "yaml" }).decision, "deny");
  assert.equal(gateConfigFiles({ harness: "claude", file: "subject" }).decision, "deny");
});

test("the plugin acts only with a plugin key, and reads maxIterations there", () => {
  assert.equal(pluginActivation({ pluginKey: "absent", maxIterations: "absent" }).active, false);
  assert.deepEqual(pluginActivation({ pluginKey: "present", maxIterations: "absent" }), { active: true, maxIterations: 5 });
  assert.deepEqual(pluginActivation({ pluginKey: "present", maxIterations: "three" }), { active: true, maxIterations: 3 });
  assert.equal(pluginActivation({ pluginKey: "disabled", maxIterations: "absent" }).active, false);
});

test("the vendored YAML reader reads what the engine's reads", { skip: !existsSync(sdk) && "TS SDK not built" }, async () => {
  const { readProjectConfig, initialYaml } = await import(`file://${sdk.replaceAll("\\", "/")}`);
  const samples = ["", "# only a comment\n", "language: pt-BR\nreview:\n  approvals: 2 # two\nplugin:\n  allow: [docs/**, \"a, b\"]\n  cli: 'node x'\n", "plugin:\n  allow:\n    - docs/**\n    - src/*.md\n",
    initialYaml({ language: "pt-BR", approvals: 2, submitterCanApprove: false }), readFileSync(join(here, "..", "..", "..", ".lastro.yaml"), "utf8")];
  for (const y of samples) assert.deepEqual(parseYaml(y) ?? {}, readProjectConfig(y).config);
  for (const y of ["review: [open\n", "a: 1\na: 2\n", "a: &x 1\n"]) {
    assert.throws(() => readProjectConfig(y));
    assert.throws(() => parseYaml(y));
  }
});
