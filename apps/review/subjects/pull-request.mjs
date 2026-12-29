// P-024 (review-like-a-pull-request) as subjects Lastro can prove: the review app's own rules (src/lib/review.ts,
// sentences.ts and proofs.ts, loaded by Node as they are), the Playwright tests that keep the pull-request layout,
// the demonstrations and the Proofs and Runs tabs true, and the SDK facts the app relies on. The models are in
// docs/models/M-pr_*.json.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { firstPass, kindOf, payloadsOf, resultOf } from "../src/lib/proofs.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

// review.ts imports the SDK as "@lastro/sdk", the alias Vite and tsc resolve: Node resolves it to the built SDK.
const SDK = pathToFileURL(join(REPO, "sdks", "typescript", "dist", "src", "index.js")).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) { return s === "@lastro/sdk" ? { url: ${JSON.stringify(SDK)}, shortCircuit: true } : next(s, c); }`),
);
const { featureDiff } = await import("../src/lib/sentences.ts");
const { actedOn, toneOf } = await import("../src/lib/review.ts");

const ME = "rita";
const SUBMITTER = "sam";

/** One intent of a one-intent proposal, as the side menu sees it for the reviewer ME. */
function oneIntent({ status, openThread, others, mine, need, reviewerIsSubmitter, submitterCanApprove, myThread = false, myComment = false }) {
  const approvals = [...["ana", "bruno"].slice(0, others), ...(mine ? [ME] : [])];
  const it = { id: "free-shipping.I1", slug: "x", name: "x", description: "x", change: "modify", feature: "free-shipping", provability: "formal", source: { quote: "x" }, replaces: [], status, approvals };
  const threads = [];
  if (openThread || myThread || myComment)
    threads.push({ id: "T1", on: it.id, by: myThread ? ME : "ana", resolved: !openThread, comments: [{ by: myThread ? ME : "ana", text: "?" }, ...(myComment ? [{ by: ME, text: "!" }] : [])] });
  const p = { slug: "free-shipping", submittedBy: reviewerIsSubmitter ? ME : SUBMITTER, policy: { approvals: need, submitterCanApprove }, intents: [it], threads, decisions: [], status: "open" };
  return { p, it };
}

// I8: an intent's dot in the side menu.
export function intentTone(input) {
  const { p, it } = oneIntent(input);
  return { tone: toneOf(p, it, ME) };
}

// I9: whether the reviewer acted on an intent (it counts toward "You reviewed n of m intents").
export function reviewedCount({ status, mine, others, myThread, myComment }) {
  const { p, it } = oneIntent({ status, openThread: false, others, mine, need: 1, reviewerIsSubmitter: false, submitterCanApprove: true, myThread, myComment });
  return { acted: actedOn(p, it, ME) };
}

// I11: a changed line of a feature's diff goes to the intent whose recorded sentence holds it; a line no recorded
// sentence holds goes to the intent whose words it shares most. Two intents; the changed line is the feature's second
// sentence, removed or added. `holder` names the intent whose recorded sentence (before for a removed line, after for
// an added one) holds it, or none; `wordsOf` the intent whose description shares the line's words.
const LINE = { removed: "Orders over 100 ship for free.", added: "Orders over 150 ship for free." };
export function lineOwner({ kind, holder, wordsOf }) {
  const intents = ["I-01", "I-02"].map((id) => ({
    id,
    text: id === wordsOf ? "Orders over a threshold ship for free" : "Express pays its fee",
    sentence: id === holder ? (kind === "removed" ? { before: LINE.removed, after: "" } : { before: "", after: LINE.added }) : { before: "", after: "" },
  }));
  const before = `Shipping is charged at checkout. ${kind === "removed" ? LINE.removed + " " : ""}Express pays 20.`;
  const after = `Shipping is charged at checkout. ${kind === "added" ? LINE.added + " " : ""}Express pays 20.`;
  const changed = featureDiff(before, after, intents).filter((l) => l.kind !== "same");
  return { owner: changed.length === 1 ? (changed[0].intent ?? "none") : "none" };
}

// I28: a proof's result in the last run.
export function proofResult({ outcome, status }) {
  const o = outcome === "none" ? undefined : { proof: "free-over-100", passed: outcome === "passed", verdict: outcome === "not-run" ? "not-run" : outcome === "passed" ? "proved" : "violated" };
  return { result: resultOf({ status }, o) };
}

// I32: a proof's kind tag.
export function proofKind({ check, verdict, evidence }) {
  const pf = { check: { kind: check }, verdict: verdict === "none" ? undefined : verdict, evidence };
  return { kind: kindOf(pf) };
}

// I33: the payloads under a proof, failing cases first.
export function payloadOrder({ check, steps, counterexample, ran }) {
  const c =
    check === "scenario"
      ? { kind: "scenario", input: { n: 1 }, expect: { op: "eq", args: [{ var: "out.y" }, { const: 1 }] } }
      : { kind: "driven", surface: { kind: "screen", locator: "/" }, steps: Array.from({ length: steps }, (_, i) => ({ input: { click: i }, expect: { y: i } })) };
  const outcome = ran === "no" ? undefined : { proof: "free-over-100", passed: ran === "passed", verdict: ran === "passed" ? "evidenced" : "violated", ...(counterexample ? { counterexample: { input: { n: 2 }, output: { y: 3 } } } : {}) };
  const list = payloadsOf({ check: c }, outcome);
  const first = list[0]?.ok;
  return { first: first === undefined ? "unknown" : first ? "ok" : "failing", count: list.length };
}

// I38: the run in which a proof first passed and how many runs it took, over three runs.
export function firstPassed({ r1, r2, r3 }) {
  const runs = [r1, r2, r3].map((r, i) => ({ run: i + 1, outcomes: r === "absent" ? [] : [{ proof: "free-over-100", passed: r === "passed" }] }));
  const f = firstPass("free-over-100", runs);
  return { run: f.run ?? 0, tries: f.tries };
}

// The Playwright tests that keep P-024's screens true exist, and none writes a screenshot.
const PR = ["apps", "review", "e2e", "pull-request.spec.ts"];
const DEMOS = ["apps", "review", "e2e", "demonstrations.spec.ts"];
const LAYOUT = ["apps", "review", "e2e", "layout.spec.ts"];
const REVIEW = ["apps", "review", "e2e", "review.spec.ts"];
const REVIEWER = ["apps", "review", "e2e", "reviewer.spec.ts"];
/** A test by its title, holding every fragment of its body (each a regular expression). */
const TESTS = {
  "tabs-and-addresses": [PR, "five tabs, the summary first, each at its own address, and a header that says who wants to change what", [/Summary/, /wants to change 2 features with 3 intents/, /toHaveURL/, /Conversation\/, \/Changes\/, \/Proofs\/, \/Runs/]],
  "language-switch": [PR, "the language switch shows the app's own words in Portuguese, keeps the choice, and leaves what people wrote as it is", [/selectOption\("pt"\)/, /page\.reload\(\)/, /not translated/]],
  "reviewer-header": [REVIEWER, "with a GitHub CLI account, the header shows its avatar and login, and nothing else", [/avatar/]],
  "feature-words-and-pills": [PR, "no page says use case, in English or Portuguese, and ids are small pills beside names", [/use cases\?/, /casos\? de uso/, /id-pill/, /getByRole\("heading"\)/]],
  "menu-dots-and-count": [PR, "the side menu lists the features with their intents and dots, and counts what this reviewer reviewed", [/data-tone", "amber"/, /data-tone", "red"/, /You reviewed 1 of 3 intents/, /Finish your review/, /conversation\$/]],
  "line-opens-intent": [REVIEW, "a feature shows its text as a line diff whose changed lines open their intent, and an intent the proofs it replaces", [/data-kind="removed"/, /data-kind="added"/, /diff-line/]],
  "intent-alone": [PR, "an intent shows only the feature's sentences it changes, and the feature view waits for every demonstration", [/from-prose"\)\)\.toHaveCount\(0\)/, /data-intent", id!/]],
  "intent-view-holds": [LAYOUT, "an intent's view holds its sentence, demonstrations and review; its proofs and evidence are in the Proofs tab", [/intent-proofs"\)\)\.toHaveCount\(0\)/, /Comment/]],
  "next-intent-across": [PR, "Next intent crosses from a feature's last intent to the next feature's first", [/next-intent/, /shipping-estimate\\\/I3/]],
  "next-intent": [REVIEW, "below 1024 px the side menu sits above the content; an intent opens from it, review works there, and Next intent goes on", [/next-intent/]],
  "global-demonstration": [DEMOS, "a feature's global demonstration waits for its intents, then shows the whole feature", [/global-waits/, /global-demonstration/]],
  "demonstration-tabs": [DEMOS, "an intent shows one tab per demonstration, named by its kind, and each kind offers its own views", [/"Terminal", "Flowchart", "Sequence", "State machine", "Data", "API contract"/, /"Side by side", "Unified", "After only"/]],
  "screenshot-views": [DEMOS, "a screenshot compares side by side, with a slider, as onion skin or after only", [/"Screenshot", "Examples"/, /"Side by side", "Slider", "Onion skin", "After only"/]],
  "examples-rows": [DEMOS, "the examples table shows only the inputs whose value changes, and a toggle adds their edges", [/toHaveCount\(2\)/, /rows-edges/, /toHaveCount\(4\)/]],
  viewer: [DEMOS, "the viewer pans, zooms, fits, maximizes and closes with Esc, its dots following the zoom", [/viewer-zoom-in/, /viewer-fit/, /dblclick/, /viewer-maximize/, /Escape/, /background-size/]],
  "could-not-build": [DEMOS, "a demonstration that could not be built shows its steps, what is missing, and the setup panel", [/demos-need-setup/, /Could not be built/, /demo-missing/, /Try again/, /Skip/, /Set up this demonstration/, /setup-users/]],
  "proofs-tab": [PR, "the Proofs tab lists intents with their proofs, and a proof shows its kind, result and what it was checked with", [/menu-proof-intent/, /proof-counts/, /generated-tests/, /proof-kind/, /proof-result/, /data-ok="false"/, /proof-rule-fold/, /proofs-table/, /no-proofs/]],
  "proofs-out-of-changes": [LAYOUT, "an intent's view holds its sentence, demonstrations and review; its proofs and evidence are in the Proofs tab", [/intent-proofs"\)\)\.toHaveCount\(0\)/, /proofs-table/]],
  "runs-tab": [PR, "the Runs tab lists the runs newest first, marks when each proof first passed, and troubleshoots a failing proof", [/run-history/, /data-run", "5"/, /data-first-passed/, /data-attempts/, /smallest-case/, /likely-cause/, /Run again/, /Open the brief/, /troubleshoot-log/]],
  "pr-stack": [PR, "the conversation shows the stack of pull requests with their checks and intents, never a branch name", [/pr-stack/, /data-checks", "passing"/, /data-checks", "failing"/, /https:\/\/github\.com\/acme\/shop\/pull\/41/, /pr-stack-empty/]],
  "menu-beside-content": [LAYOUT, "the features tab stacks its side menu above the content at 390 px and puts it beside the content at 1280 and 1920 px, never scrolling sideways", [/data-columns", "1"/, /data-columns", "2"/, /overflow/]],
  "drag-menu-border": [LAYOUT, "the border between the side menu and the content can be dragged, and its width survives a reload", [/column-border/, /page\.reload\(\)/]],
  "sentence-lines": [PR, "an intent's lines follow the sentence extraction recorded for it, not the words it shares (D5)", [/express-fee\.I2/, /data-kind", "added"/, /data-kind", "removed"/]],
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function prTests({ test }) {
  if (test === "no-screenshots") {
    const dir = join(REPO, "apps", "review", "e2e");
    return { present: readdirSync(dir).filter((f) => f.endsWith(".ts")).every((f) => !/\.screenshot\(|toHaveScreenshot|toMatchSnapshot/.test(read("apps", "review", "e2e", f))) };
  }
  const [file, title, fragments] = TESTS[test];
  const text = read(...file);
  const at = text.search(new RegExp(`test\\("${escape(title)}"`));
  if (at < 0) return { present: false };
  const next = text.slice(at + 6).search(/\ntest(\.describe)?\(|\n {2}test\(/);
  const body = next < 0 ? text.slice(at) : text.slice(at, at + 6 + next);
  return { present: fragments.every((f) => f.test(body)) };
}
