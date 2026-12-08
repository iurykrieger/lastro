// Release the Lastro plugin on a push to main (P-020, UC-085): the bump from the merged pull request's labels, the next
// version, and that version written to every manifest. The release workflow runs it; the git commit, tag and GitHub
// release are the workflow's steps. Usage: node release-plugin.mjs '<labels JSON>' <from-pr: true|false>
// Prints the new version ("" when release:skip publishes nothing); exits 1 if its tag already exists.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const MANIFESTS = [
  "plugins/lastro/.claude-plugin/plugin.json",
  "plugins/lastro/.codex-plugin/plugin.json",
  "plugins/lastro/package.json",
  "plugins/lastro-board/.claude-plugin/plugin.json",
];

/** "none", "patch", "minor" or "major": skip wins, then the largest label; no label or no pull request is a patch. */
export function bumpFor(labels, fromPr) {
  if (!fromPr) return "patch";
  if (labels.includes("release:skip")) return "none";
  return ["major", "minor", "patch"].find((p) => labels.includes(`release:${p}`)) ?? "patch";
}

export function nextVersion(version, bump) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** Writes the next version to every manifest and returns it; throws, writing nothing, when its tag exists. */
export function release(root, bump, tags) {
  if (bump === "none") return "";
  const current = JSON.parse(readFileSync(join(root, MANIFESTS[0]), "utf8")).version;
  const version = nextVersion(current, bump);
  if (tags.includes(`v${version}`)) throw new Error(`tag v${version} already exists: nothing published`);
  for (const file of MANIFESTS) {
    const path = join(root, file);
    // Only the version string changes, so each file keeps its own layout.
    writeFileSync(path, readFileSync(path, "utf8").replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`));
  }
  return version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [labels = "[]", fromPr = "false"] = process.argv.slice(2);
  const tags = execFileSync("git", ["tag", "--list"], { encoding: "utf8" }).split("\n");
  try {
    console.log(release(process.cwd(), bumpFor(JSON.parse(labels), fromPr === "true"), tags));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
