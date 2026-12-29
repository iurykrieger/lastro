// Translation of earlier texts (P-022, F-087), the part outside the browser, as subjects Lastro can prove: a review
// sent while reading a translation, run through the real review API (createReviewApi) on a throwaway workspace,
// and the framework's surface (SDKs, CLIs and AI steps) checked for a translate step. Build first with
// `npm run build -w lastro`. The models are in docs/models/M-translated_review.json and M-no_translate_step.json.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as sdk from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { createReviewApi } from "../dist/src/workspace.js";
import { otherCli } from "./toolchain.mjs";

const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const PROSE = "Devolva a entrada sem mudar. Números acima de 5 também.";
const EXTRACTION = {
  name: "Eco", slug: "eco", description: "O código devolve a entrada.", notPromised: [],
  intents: [{ slug: "echo-input", name: "Devolver a entrada", description: "y é sempre x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: "Devolva a entrada sem mudar.", replaces: [] }],
  features: [{ slug: "echo", change: "add", name: "Eco", after: "O código devolve a entrada sem mudar." }],
  decisions: [{ slug: "above-five", name: "Acima de 5", question: "Números acima de 5 também?", options: [{ label: "Sim", consequence: "Todos." }, { label: "Não", consequence: "Só até 5." }], recommended: 0, intents: ["echo-input"] }],
};

async function workspace(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-translation-subject-"));
  try {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\n");
    writeFileSync(join(root, "prose.md"), PROSE + "\n");
    const dir = join(root, ".lastro");
    const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
    await cli("init", "--model", join(root, "model.json"), "--subject", "./echo.mjs", "--language", "pt-BR");
    let r = await cli("propose", join(root, "prose.md"), "--as", "ana");
    writeFileSync(r.body.answer, JSON.stringify(EXTRACTION));
    r = await cli("propose", join(root, "prose.md"), "--as", "ana");
    if (r.code !== 1) throw new Error(`propose: ${JSON.stringify(r.body)}`);
    const file = () => join(dir, "proposals", readdirSync(join(dir, "proposals")).find((n) => n.endsWith(".json")));
    return await f({ dir, read: () => JSON.parse(readFileSync(file(), "utf8")) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const FIRST = { approve: { type: "answer", decision: "D1", option: 0 }, answer: { type: "approve", intent: "P-eco.I-01" }, amend: { type: "answer", decision: "D1", option: 0 } };
const LAST = {
  approve: { type: "approve", intent: "P-eco.I-01" },
  answer: { type: "answer", decision: "D1", option: 0 },
  amend: { type: "amend", intent: "P-eco.I-01", description: "y é sempre igual a x." },
};

/** The proposal after `action` (the last one of two), sent by ana reading it in translation or not. */
async function reviewed(action, translated) {
  return workspace(async ({ dir, read }) => {
    const api = createReviewApi(dir);
    await api.review("P-eco", "ana", FIRST[action]);
    await api.review("P-eco", "ana", LAST[action], translated ? { from: "pt-BR", to: "en-US" } : undefined);
    return read();
  });
}

// I-09: an approval, amendment or answer given while reading a translation is recorded for the original text,
// exactly as without one; the proposal notes the read in translation, outside its hash.
export async function translatedReview({ action, translated }) {
  const [here, plain] = await Promise.all([reviewed(action, translated), reviewed(action, false)]);
  const notes = here.readInTranslation ?? [];
  const { readInTranslation: _, ...rest } = here;
  // Two runs are never at the same instant: the time each revision was recorded at (P-023) is left out.
  for (const r of [...(rest.revisions ?? []), ...(plain.revisions ?? [])]) delete r.at;
  return {
    sameAsWithout: JSON.stringify(rest) === JSON.stringify(plain),
    noted: notes.length,
    notedRight: notes.every((n) => n.by === "ana" && n.from === "pt-BR" && n.to === "en-US"),
    approved: sdk.isProposalApproved(here),
  };
}

// I-02, I-03, I-06 (and D4): translation is not part of the framework. No SDK exports a way to translate a text, no
// CLI has a translate command, and the AI steps are extraction and derivation only.
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const src = (p) => readFileSync(join(REPO, p), "utf8");
const filesUnder = (d, ext) => readdirSync(join(REPO, d), { recursive: true }).filter((n) => String(n).endsWith(ext)).map((n) => join(d, String(n)));
const TRANSLATES = /\b(?:export\s+(?:async\s+)?function|func|public\s+static\s+[\w<>?, ]+)\s+[Tt]ranslate\w*\s*[(<]/;

export async function noTranslateStep({ sdk: which }) {
  if (which === "typescript") {
    const names = Object.keys(sdk).filter((k) => /^translate/i.test(k));
    const r = await main(["translate", "P-echo", "--dir", join(tmpdir(), "lastro-no-such-workspace")]);
    const usage = String((await main(["help"])).body.usage ?? (await main(["--help"])).body.usage ?? "");
    const steps = sdk.AI_STEPS.includes("translate") || filesUnder("sdks/typescript/src", ".ts").some((f) => /step:\s*"translate"/.test(src(f)));
    return { translateApi: names.length > 0, translateCommand: r.code !== 2 || /\btranslate\b/.test(usage), translateStep: steps };
  }
  const dir = which === "go" ? "sdks/go" : "sdks/dotnet/src";
  const files = filesUnder(dir, which === "go" ? ".go" : ".cs").filter((f) => !/_test\.go$|[\\/](bin|obj)[\\/]/.test(f));
  const [exe, pre] = otherCli(which);
  const said = (...args) => spawnSync(exe, [...pre, ...args, "--dir", join(tmpdir(), "lastro-no-such-workspace")], { encoding: "utf8" }).stdout;
  return {
    translateApi: files.some((f) => TRANSLATES.test(src(f))),
    translateCommand: !/unknown command/.test(said("translate", "P-echo")) || /\btranslate\b/.test(said("--help")),
    translateStep: sdk.AI_STEPS.includes("translate") || files.some((f) => /Step\s*[:=]\s*"translate"|"translate"\s*=>/.test(src(f))),
  };
}

// I-05: Lastro records the project's language on each proposal, feature and proof when it writes them; en-US (and a
// project with no language set) records nothing, so everything written before reads as en-US.
const RECORD_EXTRACTION = {
  name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: "Return the input unchanged.", replaces: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};
const RECORD_PROOFS = {
  decisions: [],
  proofs: [{ intent: "P-echo.I-01", slug: "y-is-x", name: "y is x", description: "y is always x.", model: "toy", subject: "toy", kind: "clause", requires: "", ensures: JSON.stringify({ op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }), assumptions: [], inputJson: "", expect: "", replaces: [] }],
};

export async function languageRecorded({ language, file }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-language-recorded-"));
  try {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\n");
    writeFileSync(join(root, "prose.md"), "Return the input unchanged.\n");
    const dir = join(root, ".lastro");
    const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
    const answering = async (argv, answer) => {
      for (let k = 0; k < 5; k++) {
        const r = await cli(...argv);
        if (r.code !== 3) return r;
        writeFileSync(r.body.answer, JSON.stringify(answer));
      }
      throw new Error("the CLI kept asking");
    };
    await cli("init", "--model", join(root, "model.json"), "--subject", "./echo.mjs", "--subject-name", "toy");
    if (language !== "none") await cli("config", "language", language);
    await answering(["propose", join(root, "prose.md"), "--as", "ana"], RECORD_EXTRACTION);
    await cli("review", "P-echo", "--as", "ana", "approve-all");
    await answering(["derive", "P-echo"], RECORD_PROOFS);
    await cli("prove", "P-echo");
    await cli("apply", "P-echo");
    const read = (...p) => JSON.parse(readFileSync(join(dir, ...p), "utf8"));
    const feature = join(root, "docs", "features", "echo");
    const value =
      file === "proposal" ? read("proposals", "P-echo.json").language
      : file === "proof" ? JSON.parse(readFileSync(join(feature, "proofs", readdirSync(join(feature, "proofs"))[0]), "utf8")).language
      : JSON.parse(readFileSync(join(feature, "F-echo.json"), "utf8")).language;
    return { recorded: value ?? "none" };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
