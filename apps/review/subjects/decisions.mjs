// P-one-intent-per-decision (I-06): the Playwright tests that keep the Changes tab true, by title and body. The model is
// in docs/models/M-od_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";

const SPEC = new URL("../e2e/decisions.spec.ts", import.meta.url);
const TESTS = {
  menu: ["the side menu lists every intent once and then every feature once, whatever is selected", [/toEqual\(\["P-002.I-01", "P-002.I-02", "P-002.I-03", "F-001", "F-003"\]\)/, /\["Intents", "Features"\]/]],
  card: ["an intent's card shows the decision on top, then each affected feature with its sentence, which opens the feature's page", [/affected\)\.toHaveCount\(2\)/, /nth\(0\)\)\.toContainText\(NEW_RULE\)/, /nth\(1\)\)\.toContainText\(ESTIMATE\)/, /affected-feature-link"\)\.click/]],
  demonstrations: ["the card keeps the intent's demonstrations, and each affected feature's page its own section with the global one", [/getByTestId\("demonstrations"\)\.getByTestId\("demo-tab"\)/, /\["F-001", "F-003"\]/, /global-demonstration"\)\)\.toBeVisible/]],
};
export function decisionTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const [title, fragments] = TESTS[test];
  const at = text.indexOf(`test("${title}"`);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) };
}
