// one-intent-per-decision (I6): the Playwright tests that keep the Changes tab true, by title and body. The model is
// in docs/models/M-od_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";

const SPEC = new URL("../e2e/decisions.spec.ts", import.meta.url);
const NESTED = "the side menu lists every intent once with the features it affects inside, and no separate list of features";
const TESTS = {
  menu: [NESTED, [/toEqual\(ENTRIES\)/]],
  card: ["an intent's card shows the decision on top, then each affected feature with its sentence, which opens the feature's page", [/affected\)\.toHaveCount\(2\)/, /nth\(0\)\)\.toContainText\(NEW_RULE\)/, /nth\(1\)\)\.toContainText\(ESTIMATE\)/, /affected-feature-link"\)\.click/]],
  demonstrations: ["the card keeps the intent's demonstrations, and each affected feature's page its own section with the global one", [/getByTestId\("demonstrations"\)\.getByTestId\("demo-tab"\)/, /\["free-shipping", "shipping-estimate"\]/, /global-demonstration"\)\)\.toBeVisible/]],
};
// features-inside-intents-menu: the side menu's tests. The model is in docs/models/M-mn_ui_tests.json.
const MENU_TESTS = {
  nested: [NESTED, [/toEqual\(ENTRIES\)/, /toHaveText\(\["Intents"\]\)/, /toBeVisible\(\)/]],
  marked: ["a feature opens its page from inside an intent and is marked in every intent that affects it", [/toHaveAttribute\("data-feature", "shipping-estimate"\)/, /marked\)\.toHaveCount\(2\)/]],
  "two-lines": ["a long name in the side menu takes two lines, never three, and keeps the whole name in its title", [/"title", new RegExp/, /expect\(lines\)\.toBe\(2\)/]],
};
export const decisionTests = ({ test }) => present(TESTS[test]);
export const menuTests = ({ test }) => present(MENU_TESTS[test]);

function present([title, fragments]) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const at = text.indexOf(`test("${title}"`);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) };
}
