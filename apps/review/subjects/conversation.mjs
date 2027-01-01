// conversation-like-a-pull-request as subjects Lastro can prove: the Conversation tab's own rules
// (src/lib/conversation.ts, loaded by Node as it is) and the Playwright tests that keep the timeline, the sidebar and
// the project's language true. The models are in docs/models/M-cv_*.json.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractionDelta, reviewActions } from "../src/lib/conversation.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

const ME = "rita";

/**
 * I6: what the review shows for the person ME on one intent. `status` is the intent's; `place` is where ME stands
 * in it (first: ME approved, amended or rejected it first; later: ME approved it after someone else; none: ME did not
 * act on it); `thread` is ME's thread on the intent.
 */
export function cvReviewActions({ status, place, thread }) {
  const approvals = status === "proposed" || status === "rejected" ? [] : place === "first" ? [ME] : place === "later" ? ["ana", ME] : ["ana"];
  const reviewNote = status === "rejected" ? `Not now (${place === "first" ? ME : "ana"})` : status === "amended" ? `amended by reviewer (${approvals[0]})` : undefined;
  const it = { id: "free-shipping.I1", slug: "x", name: "x", description: "x", change: "modify", feature: "free-shipping", provability: "formal", source: { quote: "x" }, replaces: [], status, approvals, ...(reviewNote ? { reviewNote } : {}) };
  const threads = thread === "none" ? [] : [{ id: "T1", on: it.id, by: ME, comments: [{ by: ME, text: "?" }], resolved: thread === "resolved" }];
  const p = { slug: "free-shipping", submittedBy: "sam", policy: { approvals: 1, submitterCanApprove: true }, intents: [it], threads, decisions: [], status: "open" };
  const mine = reviewActions(p).find((a) => a.name === ME);
  const has = (k) => !!mine?.[k].includes(it.id);
  return { approved: has("approved"), amended: has("amended"), rejected: has("rejected"), requested: has("requested"), listed: !!mine };
}

/**
 * I4: what a new extraction says it changed. Its two intents `a` and `b` are each new (not in the previous
 * extraction), the same (same slug and wording) or changed (same slug, other wording); the previous extraction also
 * had an intent the new one dropped.
 */
export function cvExtractionDelta({ a, b }) {
  const previous = [{ slug: "gone", description: "Dropped." }];
  const next = [];
  for (const [slug, kind] of [["a", a], ["b", b]]) {
    if (kind !== "new") previous.push({ slug, description: `The ${slug} rule.` });
    next.push({ slug, description: kind === "changed" ? `The ${slug} rule, reworded.` : `The  ${slug.toUpperCase()} rule.` });
  }
  return extractionDelta(previous, next);
}

// I1..I14: the Playwright tests that keep the Conversation true exist, with what they check.
const CONVERSATION = ["apps", "review", "e2e", "conversation.spec.ts"];
const PR = ["apps", "review", "e2e", "pull-request.spec.ts"];
const TESTS = {
  "top-without-review-card": [CONVERSATION, "the top holds only the path, name, status, description, summary and tabs", [/proposal-header/, /getByTestId\("review-box"\)\)\.toHaveCount\(0\)/, /proposal-summary/, /getByRole\("tab"/]],
  "timeline-one-width": [CONVERSATION, "the Conversation is one timeline: every item at the same width, joined by a line, each saying who and when", [/timeline-item/, /timeline-line/, /width/, /item-who/, /item-when/]],
  "opening-read-more": [CONVERSATION, "the opening holds the prose up to the end of its first section, with Read more right below it and Not promised at the end", [/timeline-opening/, /Read more/, /not-promised/, /overflow/]],
  "ai-events-panel": [CONVERSATION, "each AI step is a short event in plain words, and its request and answer open only in a side panel", [/ai-event/, /The AI extracted 3 intents/, /See request and answer/, /getByRole\("dialog"\)/, /toHaveCount\(0\)/]],
  "extraction-changes": [CONVERSATION, "a new extraction says how many intents are new, changed and unchanged", [/1 new/, /1 changed/, /2 unchanged/]],
  "stage-milestones": [CONVERSATION, "each stage the proposal entered is a dated milestone in the timeline", [/stage-milestone/, /data-stage/, /item-when/]],
  "review-by-person": [CONVERSATION, "in review, the review actions are grouped by person, with links to the intents", [/review-actions/, /data-person/, /approved/, /href/]],
  "decision-card": [CONVERSATION, "each decision is a short line with its question, and its answer or the notice that it waits for one, and opens the decision in the Decisions tab, the only place to answer", [/decision-line/, /Waiting for your answer/, /getByRole\("radio"\)\)\.toHaveCount\(0\)/, /decisions\\\/D1/, /chose Round up/]],
  "comment-cards": [CONVERSATION, "comments are cards at the timeline's width, with avatar, name and a link to what they are on", [/comment-card/, /avatar|person/, /href/]],
  "runs-and-comment-box": [CONVERSATION, "each proof run is a dated event that leads to the Runs tab, and the timeline ends in a comment box", [/run-event/, /runs\$/, /comment-box/, /last\(\)/]],
  "sidebar-sections": [CONVERSATION, "the sidebar stays in place and holds Reviewers, Stage, Kinds, Features and Implementation, split by dividers", [/sticky/, /Reviewers/, /Stage/, /Kinds/, /Features/, /Implementation/, /sidebar-divider/]],
  "pr-stack-line": [CONVERSATION, "Implementation shows the stack of pull requests as one line of linked nodes, in stack order", [/pr-stack/, /pr-line/, /https:\/\/github\.com\/acme\/shop\/pull\/41/]],
  "stages-in-sidebar": [CONVERSATION, "the stages are a vertical list joined by lines in the sidebar's Stage section, not in the top", [/sidebar-stage/, /stage-steps/, /stage-line/, /proposal-header/]],
  "centered-conversation": [CONVERSATION, "the timeline and the sidebar sit together, centered up to 80rem, while the other tabs keep the window's width", [/1280/, /1920/, /center/, /features/]],
  "top-bar-language": [CONVERSATION, "the top bar shows the reviewer and the project's language, and no language switch of each reviewer", [/reviewer-badge/, /getByTestId\("language"\)/, /combobox/]],
  "content-as-written": [PR, "the project's language shows the app's own words in Portuguese, keeps the choice, and leaves what people wrote as it is", [/projectLanguage\(page, "pt-BR"\)/, /page\.reload\(\)/, /not translated/, /projectLanguage\(page, "en-US"\)/]],
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const specs = () => readdirSync(join(REPO, "apps", "review", "e2e")).filter((f) => f.endsWith(".ts"));

export function cvTests({ test }) {
  if (test === "no-screenshots") {
    const files = readdirSync(join(REPO, "apps", "review", "e2e")).filter((f) => f !== ".work");
    const kept = files.some((f) => /\.(png|jpe?g|webp)$/i.test(f) || /-snapshots$/.test(f));
    return { present: !kept && specs().every((f) => !/\.screenshot\(|toHaveScreenshot|toMatchSnapshot/.test(read("apps", "review", "e2e", f))) };
  }
  if (test === "tests-use-project-language") {
    // No test picks a language of its own; the tests that switch it go through the project's language (fixture.ts).
    const all = specs().map((f) => read("apps", "review", "e2e", f));
    const fixture = read("apps", "review", "e2e", "fixture.ts");
    return {
      present:
        all.every((s) => !/selectOption\("(pt|en)"\)|language-switch/.test(s)) &&
        /export async function projectLanguage\(page: Page, tag: string\)[\s\S]*?api\/language/.test(fixture) &&
        ["pull-request.spec.ts", "compose.spec.ts", "kinds.spec.ts"].every((f) => /projectLanguage\(page, "pt-BR"\)/.test(read("apps", "review", "e2e", f))),
    };
  }
  const [file, title, fragments] = TESTS[test];
  const text = read(...file);
  const at = text.search(new RegExp(`test\\("${escape(title)}"`));
  if (at < 0) return { present: false };
  const next = text.slice(at + 6).search(/\ntest(\.describe)?\(|\n {2}test\(/);
  const body = next < 0 ? text.slice(at) : text.slice(at, at + 6 + next);
  return { present: fragments.every((f) => f.test(body)) };
}
