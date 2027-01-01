// mudancas-em-feed as subjects Lastro can prove: the dot a thread gives an intent and the views of each kind (the
// review app's and the kit's own rules, loaded by Node as they are), and the Playwright tests that keep the feed, the
// toolbar and the conversation true. The models are in docs/models/M-cf_*.json.
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { VIEWS, zooms } from "../../../packages/ui/src/lib/compose.ts";

// review.ts imports the SDK as "@lastro/sdk", the alias Vite and tsc resolve: Node resolves it to the built SDK.
const SDK = new URL("../../../sdks/typescript/dist/src/index.js", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) { return s === "@lastro/sdk" ? { url: ${JSON.stringify(SDK)}, shortCircuit: true } : next(s, c); }`),
);
const { changesRequested, toneOf } = await import("../src/lib/review.ts");

const ME = "rita";
const ID = "P-x.I1";
/** A one-intent proposal whose intent has a thread of the given sort, or none. */
function proposal({ status = "proposed", thread, others = 0, mine = false, need = 1 }) {
  const it = { id: ID, status, approvals: [...["ana", "bruno"].slice(0, others), ...(mine ? [ME] : [])] };
  const type = thread === "untyped" ? {} : { type: thread === "question" ? "question" : "change" };
  const threads = thread === "none" ? [] : [{ id: "T1", on: ID, by: "ana", ...type, resolved: thread === "resolved", comments: [{ by: "ana", text: "?" }] }];
  return { p: { submittedBy: "sam", policy: { approvals: need, submitterCanApprove: true }, intents: [it], threads, decisions: [], status: "open" }, it };
}

// I6: an intent's dot with a thread on it, and the dot it has without one.
export function dot(input) {
  const tone = (thread) => {
    const { p, it } = proposal({ ...input, thread });
    return toneOf(p, it, ME);
  };
  return { tone: tone(input.thread), without: tone("none") };
}

// I6: whether a thread asks for changes.
export function requested({ thread }) {
  const { p, it } = proposal({ thread });
  return { requested: changesRequested(p, it) };
}

// I4: the views each kind offers, the one it opens on, and whether it zooms.
export function views({ kind, view }) {
  return { offered: VIEWS[kind].includes(view), first: VIEWS[kind][0] === view, zoom: zooms(kind) };
}

const SPEC = new URL("../e2e/feed.spec.ts", import.meta.url);
/** A Playwright test by its title, holding every fragment of its body. */
const TESTS = {
  "feed-scroll": ["every intent is on the page, one below the other, with a wide gap and no Next intent button", [/toHaveCount\(3\)/, /toBeGreaterThanOrEqual\(24\)/, /next-intent"\)\)\.toHaveCount\(0\)/]],
  "menu-follows": ["the menu marks the intent and the feature on screen while the page scrolls, without filling the history", [/scrollTo\(page/, /marked\(page\)\)\.toHaveAttribute/, /history\.length/, /menu-feature/]],
  "menu-jumps": ["a click on the menu goes to the intent, and one on a feature opens the intent's Features tab on it", [/\.click\(\)/, /toBeInViewport/, /affected-feature/, /goBack/]],
  "feature-page": ["a feature's name in the Features tab opens its page, which leads back to the feed", [/affected-feature-link/, /feature-view/, /back-to-feed/]],
  "sticky-header": ["the header of an intent stays on top while its card scrolls, with its place, status, name and actions", [/scrollBy/, /"Intent 1 of 3"/, /intent-status/, /"Threshold at 150"/, /"Request changes"/, /"Approve"/, /toBeInViewport/]],
  "more-menu": ["Amend and Reject are in the menu beside the actions, and the card has no footer", [/\["Amend", "Reject"\]/, /intent-footer"\)\)\.toHaveCount\(0\)/]],
  "notices-and-approve": ["the notices come right below the header, and approving leaves the page where it is", [/replaces/, /previous/, /You approved/, /\(await reading\(\)\) - before/]],
  "three-tabs": ["each intent has three tabs, Demonstrations first, and changing one leaves the others as they are", [/\["Demonstrations", "Features2", "Comments"\]/, /"I2"\), "demonstrations"\)\)\.toHaveAttribute\("aria-selected", "true"\)/]],
  "features-tab": ["the Features tab lists every feature the intent changes, each with only the part that changes and its words marked", [/toHaveCount\(2\)/, /\bdel'/, /\bins'/, /not\.toContainText/]],
  "features-switch": ["one switch shows the differences, only the before or only the after of every feature", [/sentence-switch"\)\)\.toHaveCount\(1\)/, /toEqual\(\[mode, mode\]\)/]],
  "full-text": ["the intent's full text is closed at the end of the demonstrations, and opens its description and kinds", [/text\)\.toBeHidden/, /text\)\.toBeVisible/, /intent-head"\)\.getByTestId\("intent-kinds"\)\)\.toHaveCount\(0\)/, /\["UI", "Logic"\]/]],
  toolbar: ["the toolbar above a demonstration has its views, and the zoom only where there is a picture", [/"Before only", "After only"/, /zoom-in/, /zoom-out/, /zoom-fit/, /demo-zoom"\)\)\.toHaveCount\(0\)/, /demo-full/]],
  "pan-together": ["side by side, moving one side moves the other", [/mouse\.down/, /scrollLeft/, /toBe\(1\)/]],
  "full-screen": ["full screen opens the demonstration over the whole window with the same view and zoom, and closes by the button or Esc", [/vp\.width/, /vp\.height/, /"125%"/, /Leave full screen/, /"Escape"/]],
  "summary-toolbar": ["the Summary's gallery has the same toolbar, and no Explore button", [/summary-demonstrations/, /demo-modes/, /demo-full/, /"Explore" \}\)\)\.toHaveCount\(0\)/]],
  sentences: ["each side of a demonstration says in a sentence what happens there", [/demo-caption/, /An order of 120 ships for free/, /pays the fee of 9\.90/]],
  "old-without-sentences": ["an older demonstration without sentences opens as before", [/demo-pane/, /demo-caption"\)\)\.toHaveCount\(0\)/]],
  "comments-tab": ["the Comments tab says it is the conversation with the agent, and Request changes in the header leads to its field", [/Talk to the agent about this intent/, /toBeFocused/, /"Ask"/, /"Request a change"/]],
  ask: ["a question is recorded as one and leaves the intent's color as it was", [/type: "question"/, /"data-tone", "amber"/]],
  "request-change": ["a change request turns the intent red until it is resolved", [/type: "change"/, /"data-tone", "red"/, /Resolve thread/]],
  "agent-reply": ["the agent's answer shows in the intent's conversation, with its name and the part it changed", [/"claude"/, /comment-change/, /agent-answered/, /approvals\)\.toEqual\(\[\]\)/, /resolved\)\.toBe\(false\)/]],
};
export function uiTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8").replace(/\r\n/g, "\n") : "";
  const [title, fragments] = TESTS[test];
  const at = text.indexOf(`test("${title}"`);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) };
}
