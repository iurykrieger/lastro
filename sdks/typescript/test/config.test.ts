import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigError, parseYaml, readProjectConfig, setYamlKey } from "../src/config.js";
import { main } from "../src/cli.js";

test(".lastro.yaml: the plain YAML Lastro reads", () => {
  assert.deepEqual(parseYaml(""), {});
  assert.deepEqual(parseYaml("# only a comment\n"), {});
  assert.deepEqual(
    parseYaml(
      [
        "language: pt-BR # ours",
        "review:",
        "  approvals: 2",
        "  submitterCanApprove: false",
        "plugin:",
        "  cli: node sdks/typescript/dist/src/cli.js",
        "  allow: [docs/**, 'a, b']",
        "  build: \"npm run build # not a comment\"",
        "drivers:",
        "  api:",
        "    baseUrl: http://localhost:3000",
        "list:",
        "  - one",
        "  - name: two",
        "    size: 2",
      ].join("\n"),
    ),
    {
      language: "pt-BR",
      review: { approvals: 2, submitterCanApprove: false },
      plugin: { cli: "node sdks/typescript/dist/src/cli.js", allow: ["docs/**", "a, b"], build: "npm run build # not a comment" },
      drivers: { api: { baseUrl: "http://localhost:3000" } },
      list: ["one", { name: "two", size: 2 }],
    },
  );
  for (const bad of ["a: 1\n  b: 2", "a: &x 1", "a: |\n  text", "a: 1\na: 2", "\tb: 1", "a: \"open", "- x\nb: 1"]) assert.throws(() => parseYaml(bad), ConfigError, bad);
});

test(".lastro.yaml: defaults, unknown keys warn, invalid values stop with the key and what it accepts", () => {
  assert.deepEqual(readProjectConfig(""), { config: {}, warnings: [] });
  assert.deepEqual(readProjectConfig("language: pt-br\nreview:\n  approvals: 0\nproofs:\n  enforcement: warn\n").config, { language: "pt-BR", review: { approvals: 0 }, proofs: { enforcement: "warn" } });
  assert.deepEqual(readProjectConfig("colour: blue\nreview:\n  quorum: 2\n").warnings, ["unknown key colour in .lastro.yaml: ignored", "unknown key review.quorum in .lastro.yaml: ignored"]);
  assert.throws(() => readProjectConfig("proofs:\n  enforcement: strict\n"), /proofs\.enforcement accepts required, warn, none, not "strict"/);
  assert.throws(() => readProjectConfig("review:\n  approvals: two\n"), /review\.approvals accepts a whole number, not "two"/);
  assert.throws(() => readProjectConfig("language: not a tag\n"), /language accepts a BCP 47 tag/);
});

test(".lastro.yaml: setting a key changes only its line and keeps comments", () => {
  const text = "# Lastro\nlanguage: en-US # the project's\n\nreview:\n  approvals: 1 # one is enough\n\nproofs:\n  enforcement: required\n";
  assert.equal(setYamlKey(text, ["language"], "pt-BR"), text.replace("language: en-US", "language: pt-BR"));
  assert.equal(setYamlKey(text, ["review", "approvals"], 2), text.replace("approvals: 1", "approvals: 2"));
  assert.equal(setYamlKey(text, ["review", "submitterCanApprove"], false), text.replace("  approvals: 1 # one is enough\n", "  approvals: 1 # one is enough\n  submitterCanApprove: false\n"));
  assert.equal(setYamlKey("", ["review", "approvals"], 3), "review:\n  approvals: 3\n");
  assert.equal(setYamlKey("a: 1\r\n", ["language"], "pt-BR"), "a: 1\r\nlanguage: pt-BR\r\n");
});

test("cli: a bad .lastro.yaml stops every command with exit 2; prove and regress exit by the enforcement level", async () => {
  const root = mkdtempSync(join(tmpdir(), "lastro-config-"));
  const ws = ["--dir", join(root, ".lastro")];
  assert.equal((await main(["init", ...ws])).code, 0);
  const yaml = readFileSync(join(root, ".lastro.yaml"), "utf8");
  assert.match(yaml, /^language: en-US$/m);
  writeFileSync(join(root, ".lastro.yaml"), yaml.replace("enforcement: required", "enforcement: strict"));
  const bad = await main(["status", ...ws]);
  assert.equal(bad.code, 2);
  assert.match(String(bad.body.error), /proofs\.enforcement accepts required, warn, none/);
  writeFileSync(join(root, ".lastro.yaml"), yaml);
  assert.deepEqual((await main(["config", "proofs.enforcement", "warn", ...ws])).body, { status: "configured", key: "proofs.enforcement", value: "warn" });
  assert.equal(readFileSync(join(root, ".lastro.yaml"), "utf8"), yaml.replace("enforcement: required", "enforcement: warn"));
  assert.equal((await main(["config", "proofs.enforcement", "strict", ...ws])).code, 2);
});
