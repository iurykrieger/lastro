// What the instructions agents read say (instrucoes-dizem-o-que-o-lastro-faz), as a subject Lastro can prove: each
// fact reads the skills, CLAUDE.md, the demonstration guides, what each CLI's --help prints or the engine's prompts. Model: docs/models/.
import "../../../sdks/typescript/subjects/commands.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { asked, holdsText, otherCli, runTool } from "../../../sdks/typescript/subjects/toolchain.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const raw = (path) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
/** A document as one line, so a sentence is found wherever its lines break. */
const read = (path) => raw(path).replace(/\s+/g, " ");
const skill = (name) => read(`plugins/lastro/skills/${name}/SKILL.md`);
const guides = () => readdirSync(join(root, "docs/demonstrations")).filter((f) => f.endsWith(".md")).map((f) => read(`docs/demonstrations/${f}`));
const instructions = () => [...readdirSync(join(root, "plugins/lastro/skills")).map(skill), read("CLAUDE.md"), ...guides()];

const printed = new Map();
/** The usage a CLI prints: from its first command to its last general option. */
const usage = (sdk) => {
  if (!printed.has(sdk)) {
    const [exe, pre] = sdk === "ts" ? [process.execPath, [join(root, "sdks/typescript/dist/src/cli.js")]] : otherCli(sdk);
    printed.set(sdk, runTool(exe, [...pre, "--help"]).replace(/\r\n/g, "\n"));
  }
  const text = printed.get(sdk);
  return text.slice(text.indexOf("  init [--model"), text.indexOf("print this usage"));
};
const helpPlaces = (sdk) => {
  const text = usage(sdk);
  return text.length > 1000 && /apply <P> +sync docs\/features\//.test(text) && text.includes("[<slug>,<slug>]") && text.includes("P12) or its slug") && !text.includes(".lastro/features/") && !/\b[FP]-\d+\b/.test(text);
};
const WHOAMI = /\(env, github, git or none\), as JSON/;

const FEATURE_PROMPT = asked("derive-features");
const QUOTE_PROMPT = asked("quotes");
/** The three SDKs ask the engine for a prompt, so it is one text: none holds a copy of its own. */
const samePrompt = (text) => ["typescript", "go", "dotnet"].every((sdk) => !holdsText(sdk, text.slice(0, 80)));

const FACTS = {
  "propose-builds-demonstrations": () => {
    const text = skill("propose");
    const step = text.indexOf("<cli> demonstrate <P>");
    return step > text.indexOf("## 2. Extract the intents") && step < text.indexOf("## 3. The review") && text.includes("Before asking the user to review, run `<cli> demonstrate <P>`");
  },
  "propose-planned-then-real": () => skill("propose").includes("the before from today's behavior and the after as planned") && /implementation is done[^.]*replace the planned after with the real result/.test(skill("propose")),
  "bootstrap-commits-docs": () => /[Cc]ommit `docs\/`/.test(skill("bootstrap")),
  "nothing-commits-lastro": () => instructions().every((t) => !/commit `\.lastro\/`/i.test(t) && !t.includes("!.lastro/demonstrations")),
  "propose-only-tells-who-is-missing": () => skill("propose").includes("second approval. Tell the user who still has to review. Do not continue."),
  "guides-never-commit-demonstrations": () => read("docs/demonstrations/README.md").includes("`.lastro/` is out of git: never commit these files."),
  "propose-current-places": () => skill("propose").includes("whose .lastro.yaml has the `plugin` key") && skill("propose").includes("Write the change as plain prose in `docs/proposals/<slug>.md`") && !skill("propose").includes(".lastro/plugin.json"),
  "ts-help-places": () => helpPlaces("ts"),
  "go-help-places": () => helpPlaces("go"),
  "dotnet-help-places": () => helpPlaces("dotnet"),
  "ts-whoami-help": () => WHOAMI.test(usage("ts")),
  "go-whoami-help": () => WHOAMI.test(usage("go")),
  "dotnet-whoami-help": () => WHOAMI.test(usage("dotnet")),
  "docs-whoami-help": () => WHOAMI.test(raw("apps/docs/src/pages/cli.tsx")),
  "guides-current": () => guides().every((t) => !/review-like-a-pull-request|F-10\d|\.lastro\/models/.test(t)),
  "guides-before-out-of-git": () => read("docs/demonstrations/D-data.md").includes("for one in `.lastro/`, which is out of git, run the build of each side on a copy of the same workspace") && /before build on a copy of the workspace/.test(read("docs/demonstrations/D-terminal.md")),
  "instructions-current-places": () => instructions().every((t) => !/\.lastro\/(features|models)\b/.test(t)) && read("CLAUDE.md").includes("Lastro's own proofs (docs/models,"),
  "propose-reviewer-from-whoami": () => skill("propose").includes("`<reviewer>` is the name `<cli> whoami` prints") && !skill("propose").includes("ask once"),
  "verify-legend": () => skill("verify").includes("`○` pending, `⏸` could not run on this machine (a setup problem, not a failure of the code)"),
  "feature-prompt-kinds": () => /kind "clause"/.test(FEATURE_PROMPT) && /kind "scenario"/.test(FEATURE_PROMPT) && !/property's|driven/.test(FEATURE_PROMPT),
  "feature-prompt-every-sdk": () => samePrompt(FEATURE_PROMPT),
  "quote-prompt-alone": () => QUOTE_PROMPT.includes("(in.* are inputs, out.* are outputs)") && !QUOTE_PROMPT.includes("other prompts"),
  "quote-prompt-every-sdk": () => samePrompt(QUOTE_PROMPT),
};

export function facts({ fact }) {
  return { holds: FACTS[fact]() };
}

export const FACT_NAMES = Object.keys(FACTS);
