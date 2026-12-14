// P-subject-paths-on-windows: the proof subjects turn their file: URL into a path with fileURLToPath, never with
// URL.pathname (on Windows that gives /C:/..., which Node reads as C:\C:\...), and a shell command built from the CLI's
// path quotes it. Each export reads the real source files.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const FILE_URL_PATHNAME = /import\.meta\.url\)\s*\.pathname/;
// A command string that runs node on an interpolated path without quoting it: `node ${...}`.
const UNQUOTED_CLI = /`node \$\{/;

// I-01: one subject module, as it is on disk.
export function subjectPaths({ module }) {
  const src = readFileSync(join(REPO, module), "utf8");
  return { fileUrlPathname: FILE_URL_PATHNAME.test(src), unquotedCli: UNQUOTED_CLI.test(src) };
}

// I-02: the SDK's guard test exists.
const SDK_TESTS = join(REPO, "sdks", "typescript", "test", "feature-proofs.test.ts");
const GUARD = /test\("subjects turn file URLs into paths with fileURLToPath, never URL\.pathname"/;
export function subjectPathsTest() {
  return { present: existsSync(SDK_TESTS) && GUARD.test(readFileSync(SDK_TESTS, "utf8")) };
}
