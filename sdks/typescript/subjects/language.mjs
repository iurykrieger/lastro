// The project's language (P-013, F-079) as subjects Lastro can prove: each export takes a model's inputs and runs the
// real CLI (dist/src/cli.js, in process, so build it first with `npm run build -w lastro`) on a throwaway workspace,
// answering the LLM steps by handoff. The models are in docs/models/.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../dist/src/cli.js";
import { readProjectConfig, setYamlKey } from "../dist/src/workspace.js";
import { createReviewApi } from "../dist/src/workspace.js";

const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const PROSE = "Return the input unchanged.";
const EXTRACTION = {
  name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: PROSE, replaces: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};
const PROOFS = {
  decisions: [],
  proofs: [{
    intent: "P-echo.I-01", slug: "y-is-x", name: "y is x", description: "y is always x.", model: "toy", subject: "toy", kind: "clause",
    requires: "", ensures: JSON.stringify({ op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }), assumptions: [], inputJson: "", expect: "", replaces: [],
  }],
};
const RULE_START = "Language: write every human-readable text of your answer";

async function withRoot(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-language-subject-"));
  try {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\n");
    writeFileSync(join(root, "prose.md"), PROSE + "\n");
    const dir = join(root, ".lastro");
    const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
    const config = () => readProjectConfig(readFileSync(join(root, ".lastro.yaml"), "utf8")).config;
    return await f({ root, dir, cli, config });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Runs a CLI command, answering each LLM handoff with `answer(step, request)` until it stops asking. */
async function answering(cli, argv, answer) {
  for (let k = 0; k < 5; k++) {
    const r = await cli(...argv);
    if (r.code !== 3) return r;
    writeFileSync(r.body.answer, JSON.stringify(answer(r.body.step, JSON.parse(readFileSync(r.body.request, "utf8")))));
  }
  throw new Error("the CLI kept asking");
}

/** A workspace in `language` (none: no `language` key) with P-echo proposed, approved and its proof derived and run. */
async function flow(c, language, seen = {}) {
  await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs");
  if (language !== "none") await c.cli("config", "language", language);
  const answer = (step, request) => {
    seen[step] = request.system;
    return step === "derive" ? PROOFS : EXTRACTION;
  };
  const exits = [];
  exits.push((await answering(c.cli, ["propose", join(c.root, "prose.md"), "--as", "ana"], answer)).code);
  exits.push((await c.cli("review", "P-echo", "--as", "ana", "approve-all")).code);
  exits.push((await answering(c.cli, ["derive", "P-echo"], answer)).code);
  const run = await c.cli("prove", "P-echo");
  exits.push(run.code);
  return { exits, run, proposal: readFileSync(join(c.dir, "proposals", "P-echo.json"), "utf8"), seen };
}

// I-01, I-07: what a stored `language` gives (none: no key in .lastro.yaml).
export async function languageConfig({ stored }) {
  return withRoot(async (c) => {
    await c.cli("init");
    if (stored !== "none") writeFileSync(join(c.root, ".lastro.yaml"), setYamlKey(readFileSync(join(c.root, ".lastro.yaml"), "utf8"), ["language"], stored));
    const r = await c.cli("config", "language");
    return {
      language: r.body.language,
      texts: r.body.texts,
      ai: r.body.language,
      warned: (r.body.warnings ?? []).some((w) => w.startsWith("Lastro does not ship")),
    };
  });
}

// I-01, I-02: writing the language with `init --language` or `config language`.
export async function languageWrite({ via, tag }) {
  return withRoot(async (c) => {
    let r;
    if (via === "init") r = await c.cli("init", "--approvals", "2", "--language", tag);
    else {
      await c.cli("init", "--approvals", "2");
      r = await c.cli("config", "language", tag);
    }
    let config;
    try {
      config = c.config();
    } catch {
      config = undefined;
    }
    // stored: the tag the command wrote; a refused one writes nothing (init's own default, en-US, is not this command's).
    return {
      refused: r.code !== 0,
      stored: r.code !== 0 ? "none" : config?.language ?? "none",
      keptPolicy: !config || config.review?.approvals === 2,
    };
  });
}

// I-06: what the AI steps (extraction and derivation) are asked to write in.
export async function languagePrompt({ language, step }) {
  return withRoot(async (c) => {
    const { seen } = await flow(c, language);
    const plain = await withRoot(async (d) => (await flow(d, "none")).seen);
    const system = seen[step] ?? "";
    const tag = language === "none" ? "en-US" : language;
    return {
      asksLanguage: system.includes(RULE_START) && system.includes(`in ${tag}.`),
      unchanged: system === (plain[step] ?? "") && system !== "",
    };
  });
}

/** The proposal file without the time each revision was recorded at (P-023): two runs are never at the same instant. */
function untimed(text) {
  const p = JSON.parse(text);
  for (const r of p.revisions ?? []) delete r.at;
  return JSON.stringify(p);
}

/** The proposal file without the `language` P-022 records on it and on its proofs. */
function withoutLanguage(text) {
  const p = JSON.parse(untimed(text));
  delete p.language;
  for (const pf of p.proofs ?? []) delete pf.language;
  return JSON.stringify(p);
}

// I-08: the same change gives the same files, hashes, verdicts and exit codes in every language.
export async function languageWire({ language }) {
  return withRoot(async (c) => {
    const here = await flow(c, language);
    return withRoot(async (d) => {
      const base = await flow(d, "none");
      const verdicts = (x) => JSON.stringify([x.run.body.status, ...(JSON.parse(x.proposal).lastRun?.outcomes ?? []).map((o) => [o.proof, o.verdict])]);
      return {
        sameProposal: untimed(here.proposal) === untimed(base.proposal),
        // P-022: a proposal written in another language records it (on the proposal and its proofs); nothing else differs.
        sameApartFromLanguage: withoutLanguage(here.proposal) === withoutLanguage(base.proposal),
        sameHash: JSON.parse(here.proposal).hash === JSON.parse(base.proposal).hash && !!JSON.parse(base.proposal).hash,
        sameVerdicts: verdicts(here) === verdicts(base) && verdicts(base).includes("P-y-is-x.F-echo"),
        sameExits: JSON.stringify(here.exits) === JSON.stringify(base.exits),
      };
    });
  });
}

// I-09: changing the language after a proposal was approved.
export async function languageSwitch({ from, to }) {
  return withRoot(async (c) => {
    const before = await flow(c, from);
    const changed = await c.cli("config", "language", to);
    const after = readFileSync(join(c.dir, "proposals", "P-echo.json"), "utf8");
    const status = await c.cli("status");
    const p = JSON.parse(after);
    return {
      switched: changed.code === 0,
      untouched: after === before.proposal,
      stillApproved: p.intents.every((i) => i.status === "approved") && !!p.hash && JSON.stringify(status.body).includes("P-echo"),
    };
  });
}

// I-03: the review app's selector writes the language through the review API, for every reviewer of the workspace.
export async function languageApi({ tag }) {
  return withRoot(async (c) => {
    await c.cli("init");
    const mine = createReviewApi(c.dir);
    const theirs = createReviewApi(c.dir);
    let accepted = true;
    try {
      mine.setLanguage(tag);
    } catch {
      accepted = false;
    }
    const seen = theirs.snapshot().language;
    return { accepted, stored: c.config().language ?? "none", otherReviewerSees: seen.language, texts: seen.texts };
  });
}

// I-05: the CLI's errors in the project's language (none: no `language` key).
const PT_BR_ERRORS = { "no-proposal": "nenhuma proposta aberta", "unknown-command": "comando desconhecido", "bad-tag": "não é uma tag BCP 47" };
const EN_ERRORS = { "no-proposal": "no open proposal", "unknown-command": "unknown command", "bad-tag": "is not a BCP 47 tag" };
export async function languageCliMessages({ language, situation }) {
  return withRoot(async (c) => {
    await c.cli("init");
    if (language !== "none") await c.cli("config", "language", language);
    const r = situation === "no-proposal" ? await c.cli("prove") : situation === "unknown-command" ? await c.cli("frobnicate") : await c.cli("config", "language", "x y");
    const error = String(r.body.error ?? "");
    return { portuguese: error.includes(PT_BR_ERRORS[situation]), english: error.includes(EN_ERRORS[situation]), exit: r.code };
  });
}
