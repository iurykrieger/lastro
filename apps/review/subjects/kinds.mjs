// P-025 (intent kinds) as subjects Lastro can prove, for the review app: what an intent's demonstrations lack of what
// its kinds require (src/lib/kinds.ts, loaded by Node as it is), and the Playwright tests that keep the chips, the
// missing tabs, the menu's mark and Amend's kinds true. The models are in .lastro/models/ik_*.json.
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

// kinds.ts imports the SDK as "@lastro/sdk", the alias Vite and tsc resolve: Node resolves it to the built SDK.
const SDK = pathToFileURL(join(REPO, "sdks", "typescript", "dist", "src", "index.js")).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) { return s === "@lastro/sdk" ? { url: ${JSON.stringify(SDK)}, shortCircuit: true } : next(s, c); }`),
);
const { lacksRequired, missingTabs } = await import("../src/lib/kinds.ts");

// I9, I10, I11: an intent whose kinds are ui and/or logic, with a screenshot and an examples demonstration each
// none (never generated), built, failed or skipped. `tabs` counts the missing tabs the app adds; `mark` is the menu's.
export function reviewMarks({ ui, logic, shot, examples }) {
  const kinds = [...(ui ? ["ui"] : []), ...(logic ? ["logic"] : [])];
  const demos = [...(shot === "none" ? [] : [{ kind: "screenshot", status: shot }]), ...(examples === "none" ? [] : [{ kind: "examples", status: examples }])];
  return { tabs: missingTabs(kinds, demos).length, mark: lacksRequired(kinds, demos) };
}

const SPEC = ["apps", "review", "e2e", "kinds.spec.ts"];
const TESTS = {
  "kind-chips": [SPEC, "an intent's kinds are chips in its full text, in the app's language", [/intent-kinds/, /toHaveText\(\["UI", "Logic"\]\)/, /selectOption\("pt"\)|projectLanguage\(page, "pt-BR"\)/, /"Lógica"/, /full-text/]],
  "no-chips-without-kinds": [SPEC, "an intent without kinds shows no chips", [/I3/, /intent-kinds"\)\)\.toHaveCount\(0\)/]],
  "missing-required-tab": [SPEC, "a required demonstration never generated is a tab with a red X whose panel says it is missing and names the guide", [/data-status="missing"/, /Not generated/, /was not generated/, /docs\/demonstrations\/D-examples\.md/]],
  "missing-tab-command": [SPEC, "the missing tab's button gives the lastro demonstrate --setup command that asks the agent to generate it", [/Ask the agent to generate it/, /lastro demonstrate raise-free-shipping-threshold --intents I2 --setup/]],
  "menu-mark": [SPEC, "an intent missing a demonstration its kinds require has a red mark in the Changes menu", [/menu-intent/, /missing-required"\)\)\.toBeVisible\(\)/, /missing-required"\)\)\.toHaveCount\(0\)/]],
  "amend-kinds": [SPEC, "Amend changes an intent's kinds, and the intent shows them", [/amend-kinds/, /\.check\(\)/, /Save amendment/, /toHaveText\(\["UI", "Command"\]\)/, /kinds\)\.toEqual/]],
  "no-required-panel": [SPEC, "no required-demonstrations panel: the tabs alone show what is missing", [/required-demonstrations"\)\)\.toHaveCount\(0\)/, /Required by its kinds/]],
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// I1, I8 to I11, I15: each named Playwright test exists in kinds.spec.ts and checks what its intent promises.
export function uiTests({ test }) {
  const [file, title, fragments] = TESTS[test];
  const text = read(...file);
  const at = text.search(new RegExp(`test\\("${escape(title)}"`));
  if (at < 0) return { present: false };
  const next = text.slice(at + 6).search(/\ntest(\.describe)?\(|\n {2}test\(/);
  const body = next < 0 ? text.slice(at) : text.slice(at, at + 6 + next);
  // The app draws no required panel at all (not only the test that says so).
  if (test === "no-required-panel" && /required-demonstrations/.test(read("apps", "review", "src", "components", "Demonstrations.tsx") + read("apps", "review", "src", "components", "ChangesTab.tsx"))) return { present: false };
  return { present: fragments.every((f) => f.test(body)) };
}
