// The plugin's release on every merge to main (P-020, UC-100) as subjects Lastro can prove: the real
// .github/scripts/release-plugin.mjs the release workflow runs, on a throwaway copy of the four manifests, and the
// workflow's own steps (the git commit, tag and GitHub release only run on GitHub). Models: .lastro/models/release_*.json.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MANIFESTS, bumpFor, nextVersion, release } from "../../../.github/scripts/release-plugin.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const WORKFLOW = join(ROOT, ".github/workflows/release.yml");

// I-01: the labels of the merged pull request choose the bump.
export function releaseBump({ major, minor, patch, skip, fromPr }) {
  const labels = [major && "release:major", minor && "release:minor", patch && "release:patch", skip && "release:skip"].filter(Boolean);
  return { bump: bumpFor(labels, fromPr) };
}

// I-02: the chosen part goes up, the smaller ones reset.
export function releaseVersion({ major, minor, patch, bump }) {
  const [a, b, c] = nextVersion(`${major}.${minor}.${patch}`, bump).split(".").map(Number);
  return { major: a, minor: b, patch: c };
}

// I-03, I-05: every manifest gets the same new version, or none changes when the tag exists.
export function releaseRun({ bump, tagExists }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-release-"));
  try {
    for (const f of MANIFESTS) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      cpSync(join(ROOT, f), join(root, f));
    }
    const read = () => MANIFESTS.map((f) => readFileSync(join(root, f), "utf8"));
    const before = read();
    const current = JSON.parse(before[0]).version;
    const tags = tagExists && bump !== "none" ? [`v${nextVersion(current, bump)}`] : [];
    let version = "";
    let failed = false;
    try {
      version = release(root, bump, tags);
    } catch {
      failed = true;
    }
    const after = read();
    const versions = after.map((t) => JSON.parse(t).version);
    return {
      written: versions.filter((v) => version !== "" && v === version).length,
      sameVersion: versions.every((v) => v === versions[0]),
      failed,
      unchanged: after.every((t, i) => t === before[i]),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const STEPS = {
  "on-push-main": /on:\s*\n\s*push:\s*\n\s*branches:\s*\[main\]/,
  "no-loop": /if: \$\{\{ !startsWith\(github\.event\.head_commit\.message, 'Release plugin v'\) \}\}/,
  "commit-names-version": /git commit -am "Release plugin \$v"/,
  "tag-and-release": /git tag "\$v"[\s\S]*git push --atomic origin HEAD:main "refs\/tags\/\$v"[\s\S]*gh release create "\$v" --title "\$v"/,
  "notes-pr-then-generated": /Merged: .*title.*html_url.*user\.login[\s\S]*--notes "\$NOTES" --generate-notes/,
  "fails-before-publishing": /version=\$\(node \.github\/scripts\/release-plugin\.mjs/,
};

// I-03, I-04, I-05: the steps of the workflow that only GitHub runs.
export function releaseWorkflow({ step }) {
  return { present: STEPS[step].test(readFileSync(WORKFLOW, "utf8")) };
}
