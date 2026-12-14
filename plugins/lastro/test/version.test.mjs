// The stale-plugin warning (P-aviso-plugin-desatualizado, issue #100).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { installedVersion, olderThan, repoPluginVersion } from "../scripts/lib.mjs";
import { pluginVersion, staleWarning } from "../subjects/version.mjs";

const repo = fileURLToPath(new URL("../../../", import.meta.url));

test("versions compare by major, minor and patch, ignoring a pre-release suffix", () => {
  assert.equal(olderThan("0.1.1", "0.1.5"), true);
  assert.equal(olderThan("0.1.5", "0.1.5"), false);
  assert.equal(olderThan("0.2.0", "0.1.9"), false);
  assert.equal(olderThan("0.2.0-rc.1", "0.2.0"), false);
  assert.equal(olderThan("1.0.0", "1.0.10"), true);
});

test("this repository publishes the plugin it ships, so a plugin run from it is up to date", () => {
  const shipped = JSON.parse(readFileSync(join(repo, "plugins", "lastro", ".claude-plugin", "plugin.json"), "utf8")).version;
  assert.equal(installedVersion(), shipped);
  assert.equal(repoPluginVersion(repo), shipped);
});

test("the marketplace entry may point with a string or an object; without one, or with a broken manifest, no warning", () => {
  const v = { iMajor: 0, iMinor: 0, iPatch: 0, rMajor: 0, rMinor: 1, rPatch: 0, preRelease: false };
  assert.deepEqual(pluginVersion({ ...v, marketplace: "string", manifest: "ok" }), { stale: true, failed: false });
  assert.deepEqual(pluginVersion({ ...v, marketplace: "object", manifest: "ok" }), { stale: true, failed: false });
  assert.deepEqual(pluginVersion({ ...v, marketplace: "none", manifest: "ok" }), { stale: false, failed: false });
  assert.deepEqual(pluginVersion({ ...v, marketplace: "string", manifest: "broken" }), { stale: false, failed: false });
  assert.deepEqual(pluginVersion({ ...v, marketplace: "string", manifest: "missing" }), { stale: false, failed: false });
});

for (const harness of ["claude", "codex"]) {
  test(`${harness}: a stale plugin warns at SessionStart, first and as a system message`, () => {
    const o = staleWarning({ stale: true, harness, event: "session-start" });
    assert.ok(o.first && o.systemMessage && o.versions && o.updateCommand && o.newSession);
  });

  test(`${harness}: a stale plugin ends every denied edit with the warning`, () => {
    const o = staleWarning({ stale: true, harness, event: "denied-edit" });
    assert.ok(o.denied && o.atEnd && o.updateCommand);
  });

  test(`${harness}: an up-to-date plugin warns nowhere and denies as before`, () => {
    for (const event of ["session-start", "denied-edit"]) {
      const o = staleWarning({ stale: false, harness, event });
      assert.equal(o.warned, false);
      assert.equal(o.systemMessage, false);
      assert.equal(o.denied, event === "denied-edit");
    }
  });
}
