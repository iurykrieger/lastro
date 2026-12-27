// The TypeScript CLI's decision cores (F-030, F-031, F-032, F-037, F-043) as subjects Lastro can prove: each
// export takes a model's inputs and runs the real CLI (dist/src/cli.js, in process) on a throwaway workspace, answering
// the LLM steps by handoff. The models are in .lastro/models/.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { readProjectConfig } from "../dist/src/config.js";

const CLI = fileURLToPath(new URL("../dist/src/cli.js", import.meta.url));

const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const PROSE = "Return the input unchanged.";
const EXTRACTION = {
  name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: PROSE, replaces: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};
const PROOF = (intent) => ({
  intent, slug: "y-is-x", name: "y is x", description: "y is always x.", model: "toy", subject: "toy", kind: "clause",
  requires: "", ensures: JSON.stringify({ op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }), assumptions: [], inputJson: "", expect: "", replaces: [],
});

async function withRoot(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-cli-subject-"));
  try {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\nexport const named = ({ x }) => ({ y: x });\n");
    writeFileSync(join(root, "broken.mjs"), "export default ({ x }) => ({ y: x === 3 ? 4 : x });\n");
    writeFileSync(join(root, "prose.md"), PROSE + "\n");
    const dir = join(root, ".lastro");
    const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
    return await f({ root, dir, cli });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Runs a CLI command, answering each LLM handoff with `answer(step)` until it stops asking. */
async function answering(cli, argv, answer) {
  for (let k = 0; k < 5; k++) {
    const r = await cli(...argv);
    if (r.code !== 3) return r;
    writeFileSync(r.body.answer, JSON.stringify(answer(r.body.step)));
  }
  throw new Error("the CLI kept asking");
}

/** A workspace with P-echo proposed, reviewed by ana, and its proof derived. */
async function derived(c) {
  await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs");
  await answering(c.cli, ["propose", join(c.root, "prose.md"), "--as", "ana"], () => EXTRACTION);
  await c.cli("review", "P-echo", "--as", "ana", "approve-all");
  const r = await answering(c.cli, ["derive", "P-echo"], () => ({ proofs: [PROOF("P-echo.I-01")], decisions: [] }));
  if (r.code !== 0) throw new Error(`derive failed: ${JSON.stringify(r.body)}`);
}

// F-030: one JSON object per command, and the exit code says what happened.
export async function cliExits({ situation }) {
  return withRoot(async (c) => {
    let r;
    if (situation === "no-command") r = await main(["--dir", c.dir]);
    else if (situation === "unknown-command") r = await c.cli("frobnicate");
    else {
      await c.cli("init", "--model", join(c.root, "model.json"), "--approvals", "2");
      if (situation === "status-empty") r = await c.cli("status");
      else if (situation === "propose-unanswered") r = await c.cli("propose", join(c.root, "prose.md"), "--as", "ana");
      else {
        await answering(c.cli, ["propose", join(c.root, "prose.md"), "--as", "ana"], () => EXTRACTION);
        if (situation === "review-without-as") r = await c.cli("review", "P-echo", "approve-all");
        else if (situation === "derive-pending") r = await c.cli("derive", "P-echo");
        else r = await c.cli("status");
      }
    }
    const yaml = join(c.root, ".lastro.yaml");
    const config = existsSync(yaml) ? readProjectConfig(readFileSync(yaml, "utf8")).config : undefined;
    return {
      exit: r.code,
      json: !!r.body && typeof r.body === "object" && !Array.isArray(r.body),
      refusedPending: r.body?.status === "review-pending",
      approvalsWritten: !config || config.review?.approvals === 2,
    };
  });
}

// F-031: LLM steps handed to the calling agent through request and answer files.
export async function handoff({ answered, rerun }) {
  return withRoot(async (c) => {
    await c.cli("init", "--model", join(c.root, "model.json"));
    const first = await c.cli("propose", join(c.root, "prose.md"), "--as", "ana");
    const request = first.code === 3 ? JSON.parse(readFileSync(first.body.request, "utf8")) : {};
    let sameId = true;
    if (rerun) sameId = (await c.cli("propose", join(c.root, "prose.md"), "--as", "ana")).body.answer === first.body.answer;
    let after = first;
    if (answered) {
      writeFileSync(first.body.answer, JSON.stringify(EXTRACTION));
      after = await c.cli("propose", join(c.root, "prose.md"), "--as", "ana");
    }
    return {
      exit: after.code,
      requestFile: first.code === 3 && existsSync(first.body.request) && first.body.request.endsWith(".request.json"),
      requestComplete: ["instructions", "system", "user", "schema"].every((k) => k in request),
      answerNamed: first.code === 3 && String(first.body.answer).endsWith(".answer.json"),
      sameId,
    };
  });
}

// F-032: extracting from one section of a document.
export async function section({ heading, nested }) {
  return withRoot(async (c) => {
    await c.cli("init", "--model", join(c.root, "model.json"));
    const doc = ["# Doc", "", "Intro text.", "", "## Fee", "", "Fee body.", "", ...(nested ? ["### Detail", "", "Sub body.", ""] : []), "## Other", "", "Other body.", ""].join("\n");
    writeFileSync(join(c.root, "doc.md"), doc);
    const name = { exact: "Fee", "other-case": "fEE", unknown: "Nope" }[heading];
    const r = await c.cli("propose", join(c.root, "doc.md"), "--section", name, "--as", "ana");
    const user = r.code === 3 ? JSON.parse(readFileSync(r.body.request, "utf8")).user : "";
    return { exit: r.code, body: user.includes("Fee body."), sub: user.includes("Sub body."), other: user.includes("Other body.") || user.includes("Intro text.") };
  });
}

// F-037: the code under proof is a JavaScript module export.
export async function subjectModule({ exportName }) {
  return withRoot(async (c) => {
    await derived(c);
    const extra = { default: [], named: ["--export", "named"], missing: ["--export", "nothere"] }[exportName];
    const r = await c.cli("prove", "P-echo", join(c.root, "echo.mjs"), ...extra);
    return { exit: r.code, proved: r.body.ok === true };
  });
}

// F-043: prove --stream prints one event per line and ends with the same result.
export async function stream({ codeOk }) {
  return withRoot(async (c) => {
    await derived(c);
    const code = join(c.root, codeOk ? "echo.mjs" : "broken.mjs");
    const run = (...extra) => spawnSync(process.execPath, [CLI, "prove", "P-echo", code, ...extra, "--dir", c.dir, "--llm", "handoff"], { encoding: "utf8" });
    const plain = run();
    const streamed = run("--stream");
    const events = streamed.stdout.trim().split("\n").map((l) => JSON.parse(l));
    const names = events.map((e) => e.event);
    const { event, ...result } = events.at(-1);
    return {
      sameExit: plain.status === streamed.status,
      oneObjectPerLine: events.every((e) => typeof e.event === "string"),
      startFirst: names[0] === "start",
      resultLast: event === "result",
      sameResult: JSON.stringify(result) === JSON.stringify(JSON.parse(plain.stdout)),
      clauseEvents: names.filter((n) => n === "clause").length,
      proofEvents: events.filter((e) => e.event === "proof" && e.role === "proposal").length,
      startNamesProofs: events[0]?.proposal === "P-echo" && JSON.stringify(events[0]?.proofs) === JSON.stringify(["P-y-is-x.F-echo"]),
      proofs: 1,
    };
  });
}

// #90: without the WASM prover, prove, prove --features and regress say so in their final object (never in a --stream
// event) and name `npm run wasm`; with it, no warning and the engines are compared. LASTRO_WASM points the CLI at the
// real prover or at a file that does not exist.
export async function proverWarning({ command, prover, stream }) {
  return withRoot(async (c) => {
    await derived(c);
    const code = join(c.root, "echo.mjs");
    const env = { ...process.env, LASTRO_WASM: prover ? fileURLToPath(new URL("../wasm/lastro_core.wasm", import.meta.url)) : join(c.root, "missing.wasm") };
    const run = (...argv) => spawnSync(process.execPath, [CLI, ...argv, "--dir", c.dir, "--llm", "handoff"], { encoding: "utf8", env });
    if (command !== "prove") {
      // A feature with a proof, so prove --features and regress have something to cross-check.
      run("prove", "P-echo", code);
      const applied = await c.cli("apply", "P-echo");
      if (applied.code !== 0) throw new Error(`apply failed: ${JSON.stringify(applied.body)}`);
    }
    const argv = { prove: ["prove", "P-echo", code], "prove-features": ["prove", "--features", code], regress: ["regress", code] }[command];
    const streamed = stream && command === "prove";
    const r = run(...argv, ...(streamed ? ["--stream"] : []));
    const events = streamed ? r.stdout.trim().split("\n").map((l) => JSON.parse(l)) : [];
    const body = streamed ? events.at(-1) : JSON.parse(r.stdout);
    const warnings = Array.isArray(body.warnings) ? body.warnings : [];
    return {
      warned: warnings.length > 0,
      namesFix: warnings.some((w) => w.includes("npm run wasm")),
      streamWarns: events.slice(0, -1).some((e) => "warnings" in e),
      crosschecked: body.enginesAgree === true || body.enginesAgree === false,
    };
  });
}

// P-cli-help: --help and -h print the usage (whole, or one command's) and change nothing, in the three CLIs.
const REPO = fileURLToPath(new URL("../../..", import.meta.url));
let goBinary;
let dotnetBuilt = false;
function cliExe(cli) {
  if (cli === "ts") return [process.execPath, [CLI]];
  if (cli === "go") {
    if (!goBinary) {
      goBinary = join(mkdtempSync(join(tmpdir(), "lastro-go-")), process.platform === "win32" ? "lastro-go.exe" : "lastro-go");
      const b = spawnSync("go", ["build", "-o", goBinary, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go"), encoding: "utf8" });
      if (b.status !== 0) throw new Error(`go build failed: ${b.stderr}`);
    }
    return [goBinary, []];
  }
  if (!dotnetBuilt) {
    const b = spawnSync("dotnet", ["build", join(REPO, "sdks", "dotnet", "src", "Lastro.Cli")], { encoding: "utf8" });
    if (b.status !== 0) throw new Error(`dotnet build failed: ${b.stdout}`);
    dotnetBuilt = true;
  }
  return ["dotnet", [join(REPO, "sdks", "dotnet", "src", "Lastro.Cli", "bin", "Debug", "net8.0", "Lastro.Cli.dll")]];
}

/** Every path under root with its size and content hash: equal trees mean nothing was created or changed. */
function tree(root, rel = "") {
  if (!existsSync(join(root, rel))) return [];
  return readdirSync(join(root, rel), { withFileTypes: true }).flatMap((e) => {
    const p = join(rel, e.name);
    return e.isDirectory() ? [p + "/", ...tree(root, p)] : [`${p}:${readFileSync(join(root, p), "utf8")}`];
  }).sort();
}

const VARIANTS = { apply: 1, derive: 3 };
const tsUsage = new Map();

function helpArgv({ flag, command, position }) {
  if (command === "none") return [flag];
  const name = command === "unknown" ? "frobnicate" : command;
  return { first: [flag, name, "P-1"], between: [name, flag, "P-1"], last: [name, "P-1", flag] }[position];
}

function runHelp(cli, argv, root) {
  const [exe, pre] = cliExe(cli);
  const r = spawnSync(exe, [...pre, ...argv], { cwd: root, encoding: "utf8" });
  let body;
  try {
    body = JSON.parse(r.stdout);
  } catch {
    body = undefined;
  }
  const usage = body ? (typeof body.usage === "string" && body.status === "help" ? body.usage : "") : r.stdout.trimEnd();
  return { code: r.status, stdout: r.stdout, body, usage };
}

export async function cliHelp({ cli, flag, command, position, workspace, json }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-help-subject-"));
  try {
    const dir = join(root, ".lastro");
    if (workspace !== "missing") await main(["init", "--dir", dir]);
    if (workspace === "legacy") writeFileSync(join(dir, "intents.json"), "{}");
    const argv = [...helpArgv({ flag, command, position }), "--dir", dir, ...(json ? ["--json"] : [])];
    const before = tree(root);
    const r = runHelp(cli, argv, root);
    const unchanged = JSON.stringify(tree(root)) === JSON.stringify(before);
    const entries = r.usage.split("\n").filter((l) => /^ {2}[a-z]/.test(l));
    const mine = entries.filter((l) => l.startsWith(`  ${command} `) || l === `  ${command}`);
    const key = JSON.stringify({ flag, command, position, json });
    if (!tsUsage.has(key)) tsUsage.set(key, cli === "ts" ? r : runHelp("ts", argv, root));
    const ts = tsUsage.get(key);
    // An entry's syntax: the command, its variants and its arguments (the left column), without the explanation.
    const syntax = (u) => u.split("\n").filter((l) => /^ {2}[a-z]/.test(l)).map((l) => l.slice(0, 48).trim());
    const form = (x) => (x.body ? (x.body.status === "help" ? "json" : "error") : "plain");
    const docs = readFileSync(join(REPO, "apps", "docs", "src", "pages", "cli.tsx"), "utf8");
    return {
      code: r.code ?? 3,
      full: r.usage.includes("  init [") && r.usage.includes("  ui [<P>]"),
      onlyCommand: command in VARIANTS && entries.length > 0 && entries.length === mine.length,
      allVariants: command in VARIANTS ? mine.length === VARIANTS[command] : r.usage.includes("  init ["),
      generalOptions: r.usage.includes("<P> is a proposal id") && r.usage.includes("--dir <path>") && r.usage.includes("--llm anthropic|handoff"),
      unknownError: r.code === 2 && typeof r.body?.error === "string" && r.body.error.includes("unknown command frobnicate"),
      unchanged,
      plainText: !r.body && r.usage.includes("--dir <path>"),
      jsonHelp: !!r.body && r.body.status === "help" && typeof r.body.usage === "string" && (command === "none" ? r.body.command === undefined : r.body.command === command),
      documentsHelp: r.usage.includes("--help, -h"),
      sameAsTs: r.code === ts.code && form(r) === form(ts) && (r.body?.command ?? null) === (ts.body?.command ?? null) &&
        (command === "none" || JSON.stringify(syntax(r.usage)) === JSON.stringify(syntax(ts.usage))),
      docsHelp: docs.includes("--help, -h") && /\[<C>0<\/C>, "[^"]*--help/.test(docs),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
