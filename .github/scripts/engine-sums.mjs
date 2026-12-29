// Pins a released engine in the Go SDK, whose module brings only source: the version and the SHA-256 of each platform's
// zip. .github/workflows/engine.yml runs it. Usage: node engine-sums.mjs <version> <folder with the zips>
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [version, folder] = process.argv.slice(2);
const sums = readdirSync(folder)
  .filter((f) => /^lastro-.*\.zip$/.test(f))
  .sort()
  .map((f) => `\t"${f.slice("lastro-".length, -".zip".length)}": "${createHash("sha256").update(readFileSync(join(folder, f))).digest("hex")}",\n`);
if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || sums.length !== 5) throw new Error(`expected a version and 5 zips, got ${version} and ${sums.length}`);
writeFileSync("sdks/go/release_sums.go", `package lastro

// Written by .github/scripts/engine-sums.mjs when an engine is released. DO NOT EDIT.

var engineVersion = "${version}"

var engineSums = map[string]string{
${sums.join("")}}
`);
