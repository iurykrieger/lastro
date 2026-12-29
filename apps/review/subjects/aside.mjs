// P-proposta-sempre-a-vista as a subject Lastro can prove: the Playwright tests that keep the proposal's panel in sight
// (the column from 1280 px, the strip and its panel below) exist, with what they check. The model is
// docs/models/M-as_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SPEC = join(dirname(fileURLToPath(import.meta.url)), "..", "e2e", "aside.spec.ts");

const TESTS = {
  "column-on-general-tabs": ["from 1280 px the Summary, the Conversation and the Decisions show the same column in the same place, and it stays while the page scrolls", [/1280/, /1440/, /"summary", "conversation", "decisions"/, /"reviewers", "stage", "kinds", "features", "implementation"/, /boundingBox/, /scrollTo/, /proposal-strip/]],
  "no-column-on-detail-tabs": ["from 1280 px the detail tabs show neither the column nor the strip", [/"features", "proofs", "runs", "revisions"/, /conversation-sidebar"\)\)\.toHaveCount\(0\)/, /proposal-strip"\)\)\.toBeHidden/]],
  "stages-in-project-language": ["the stages' names and progress follow the project's language, in the column and in the strip", [/projectLanguage\(page, "pt-BR"\)/, /"Proposta", "Em revisão", "Implementando", "Testando", "Concluída"/, /conversation-sidebar/, /strip-stage/]],
  "strip-on-every-tab": ["below 1280 px every tab shows the strip in one line that stays in sight while the page scrolls, instead of the column", [/1279/, /768/, /390/, /"summary", "conversation", "decisions", "features", "proofs", "runs", "revisions"/, /scrollTo/, /conversation-sidebar/]],
  "strip-content": ["the strip says the stage and its position, the reviewers and the review, the kinds, the features and the pull requests", [/strip-stage/, /\/5/, /strip-review/, /strip-kinds/, /strip-features/, /strip-prs/]],
  "strip-never-scrolls-sideways": ["what does not fit the strip becomes a count, the stage comes first and the page never gets wider because of it", [/390/, /strip-stage/, /strip-kind-names/, /scrollWidth/]],
  "panel-over-the-page": ["pressing the strip opens the column's sections side by side over the page, in fewer columns as the screen narrows, without moving it", [/\[1279, 3\]/, /\[768, 2\]/, /\[390, 1\]/, /"reviewers", "stage", "kinds", "features", "implementation"/, /scrollY/, /boundingBox/]],
  "panel-closes": ["the strip, the Close button, Escape and a press outside close the panel, without moving the page", [/name: "Close"/, /"Escape"/, /mouse\.click/, /scrollY/, /toHaveCount\(0\)/]],
  "panel-by-keyboard": ["the panel opens, is walked through and closes by keyboard, and the focus goes back to the strip", [/press\("Enter"\)/, /press\("Tab"\)/, /press\("Escape"\)/, /toBeFocused/]],
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function asideTests({ test }) {
  const [title, fragments] = TESTS[test];
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const at = text.search(new RegExp(`\\ntest\\("${escape(title)}"`));
  if (at < 0) return { present: false };
  const next = text.slice(at + 6).search(/\ntest(\.describe)?\(/);
  const body = next < 0 ? text.slice(at) : text.slice(at, at + 6 + next);
  return { present: fragments.every((f) => f.test(body)) };
}
