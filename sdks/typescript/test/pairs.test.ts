import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { filesMatching, resolveJobs } from "../src/pairs.js";

test("a source pattern names the repository's files, and never leaves it", () => {
  const root = mkdtempSync(join(tmpdir(), "lastro-files-"));
  try {
    for (const f of ["src/a.ts", "src/deep/b.ts", "src/a.md", "src/node_modules/p/c.ts", "rules.txt"]) {
      mkdirSync(join(root, dirname(f)), { recursive: true });
      writeFileSync(join(root, f), "x");
    }
    const cases: Record<string, string[]> = {
      "src/**": ["src/a.md", "src/a.ts", "src/deep/b.ts"], "src/**/*.ts": ["src/a.ts", "src/deep/b.ts"], "src/*.ts": ["src/a.ts"], "./rules.txt": ["rules.txt"],
      "src/?.md": ["src/a.md"], "src/node_modules/**": ["src/node_modules/p/c.ts"], "nothing/*": [], "../**": [], "C:/x": [], "/x": [], src: [],
    };
    for (const [pattern, files] of Object.entries(cases)) assert.deepEqual(filesMatching(root, pattern), files, pattern);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--jobs beats proofs.jobs, which beats half the cores", () => {
  assert.equal(resolveJobs("3", 5, 16), 3);
  assert.equal(resolveJobs(undefined, 5, 16), 5);
  assert.equal(resolveJobs(undefined, undefined, 16), 8);
  assert.equal(resolveJobs(undefined, undefined, 1), 1);
  for (const bad of ["0", "-1", "1.5", "x", "true"]) assert.throws(() => resolveJobs(bad, 5, 16), /--jobs accepts a whole number of 1 or more/);
});
