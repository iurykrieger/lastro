// P-iterate-on-drafts-and-amend-until-merged in the review app as subjects Lastro can prove: the stage and label the
// proposals list gives a draft (src/lib/find.ts, loaded by Node as it is), and the Playwright tests that keep the draft
// page, the revisions panel and the pull requests true. The models are docs/models/M-dm_stage.json and M-dm_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { STAGE_LABEL, proposalStage } from "../src/lib/find.ts";

const SPEC = fileURLToPath(new URL("../e2e/lifecycle.spec.ts", import.meta.url));
const PROPOSALS = fileURLToPath(new URL("../src/pages/Proposals.tsx", import.meta.url));

// dm_stage: the stage of a proposal in each status, and whether the list labels it "Draft, iterating".
export function stage({ status }) {
  const p = { status, intents: [], decisions: [], proofs: [], lastRun: undefined };
  const s = proposalStage(p);
  // The list shows the label in place of the stage steps exactly for a draft.
  const page = readFileSync(PROPOSALS, "utf8");
  const labelled = /p\.status === "draft" \? \(\s*<span data-testid="draft-label">\{t\("Draft, iterating"\)\}<\/span>/.test(page);
  return { stage: s, draftLabel: labelled && status === "draft" && STAGE_LABEL[s] === "Draft, iterating" };
}

const TESTS = {
  "draft-label-and-count": ["draft-label-and-count: the list labels a draft Draft, iterating and the stage filter counts drafts", [/toHaveText\("Draft, iterating"\)/, /Draft, iterating\\s\*1/, /toHaveCount\(1\)/]],
  "draft-page": ["draft-page: a draft shows its prose, says it is not ready for review and has no review action", [/draft-note/, /Not ready for review yet/, /draft-prose/, /intent-actions"\)\)\.toHaveCount\(0\)/]],
  "revisions-panel": ["revisions-panel: the page names the current revision and lists each revision with date, submitter and intents", [/proposal-revision/, /by ana/, /datetime/, /revision-added/, /revision-changed/]],
  "prose-compare": ["prose-compare: two revisions' prose side by side, the added and removed words marked", [/compare-from/, /compare-to/, /prose-removed/, /prose-added/]],
  "new-in-revision": ["new-in-revision: the intents the latest revision added or changed are marked as new in it", [/New in revision 2/, /new-in-revision"\)\)\.toHaveCount\(0\)/]],
  "pull-requests": ["pull-requests: the linked pull requests in stack order with their states, and whether the proposal is mutable or sealed", [/pull\/51/, /data-state", "merged"/, /data-state", "open"/, /data-sealed", "false"/, /data-sealed", "true"/]],
};

// dm_ui_tests: each Playwright test exists under its title and checks what its intent promises.
export function lifecycleTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const [title, fragments] = TESTS[test];
  const at = text.indexOf(`test("${title}"`);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) };
}
