// The Summary tab (summary-instead-of-receipt) as subjects Lastro can prove: the tab each address
// and each stage open (src/lib/tabs.ts, loaded by Node as it is), and the Playwright tests that keep the tab true. The models are docs/models/M-su_tab.json, M-su_stage.json and M-su_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tabOf, tabOfStage } from "../src/lib/tabs.ts";

const SPEC = fileURLToPath(new URL("../e2e/summary.spec.ts", import.meta.url));

// su_tab: the tab an address opens; "none" is the proposal's own address.
export function summaryTab({ address }) {
  return { tab: tabOf(address === "none" ? undefined : address) };
}

// su_stage: the tab selecting a stage opens.
export function summaryStage({ stage }) {
  return { target: tabOfStage(stage) };
}

// What each test checks, besides its title.
const TESTS = {
  "first-tab": [/getByRole\("tab"\)\.first\(\)\)\.toHaveText\(\/Summary\//, /\["receipt", "Summary"\]/, /intent-view/],
  "correct-problem": [/toBeDisabled/, /next\.hash\)\.toBe\(p\.hash\)/, /next\.intents\)\.toEqual\(p\.intents\)/],
  "marks-and-links": [/"data-mark", mark/, /toHaveText\(badge\)/, /proof-detail/],
  "second-proof": [/IDS\[1\]/, /menu-proof/, /shipping-is-not-discounted/],
  "other-changes": [/summary-regressions"\)\)\.toHaveCount\(0\)/, /Waived by bruno/, /"data-status", "failed"/],
  "before-proofs": [/What changes/, /summary-proof"\)\)\.toHaveCount\(0\)/, /toHaveText\("Not proved"\)/],
  "no-problem": [/summary-problem"\)\)\.toHaveCount\(0\)/, /What changed/],
  demonstrations: [/summary-demonstrations/, /"The whole checkout", /, /toHaveCount\(0\)/],
  "view-modes": [/projectLanguage/, /Lado a lado/],
  "replaced-still-pass": [/replaced-still-pass/, /toHaveCount\(0\)/],
  phone: [/390/, /scrollWidth/],
  "stage-done": [/summary/, /"done"/],
};

// su_ui_tests: each Playwright test exists under its title and checks what its intent promises.
export function summaryTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const at = text.indexOf(`test("${test}: `);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: TESTS[test].every((f) => f.test(body)) };
}
