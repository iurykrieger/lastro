// The single Rust engine as each package brings it (P-motor-unico-em-rust, I-05 and I-07 to I-13), as subjects Lastro can
// prove. Each export takes the inputs of its model (docs/models/M-<name>.json) and runs the real SDKs and CLIs; engine.mjs
// has the verdicts and the technologies.
import { execFile, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { PLATFORMS } from "../dist/src/tools.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { cliFlow, COMMANDS, filesOf, writeFiles } from "./cli-flow.mjs";
import { BY_INDUCTION, clause, dotnetCode, holds, k, one, op, proof, realTool, session, steps, STEPS, TOOLS, v, verifyOne, withWorkspace } from "./engine.mjs";
import { timeless } from "./pieces.mjs";
import { engineProgram, otherCli, REPO, runTool, toolsDir } from "./toolchain.mjs";

const SDK = join(REPO, "sdks", "typescript");
const EXE = process.platform === "win32" ? ".exe" : "";
const fixture = (name) => JSON.parse(readFileSync(join(SDK, "test", `${name}.fixture.json`), "utf8"));
const memo = (make) => {
  const made = new Map();
  return (key) => (made.has(key) ? made.get(key) : made.set(key, make(key)).get(key));
};
/** Runs f in a new folder of the temp folder, whose name starts with `name`. */
async function inTemp(name, f) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), name)));
  try {
    return await f(root);
  } finally {
    try {
      rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch {
      // A program that ended a moment ago can still hold the folder on Windows; a leftover temp folder is harmless.
    }
  }
}

/** What one test of an SDK writes to LASTRO_OBSERVE. */
function observed(sdk, tests, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "lastro-observe-"));
  const to = join(dir, "seen.json");
  const opts = { env: { ...process.env, ...env, LASTRO_OBSERVE: to } };
  try {
    if (sdk === "typescript") runTool(process.execPath, tests.typescript, opts);
    else if (sdk === "go") runTool("go", ["test", "-count=1", "-run", `^${tests.go}$`, "."], { cwd: join(REPO, "sdks", "go"), ...opts });
    else runTool("dotnet", ["test", join(REPO, "sdks", "dotnet"), "--filter", `FullyQualifiedName~${tests.dotnet}`], opts);
    return JSON.parse(readFileSync(to, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// I-12, I-13: proofs in the application's tests, and its test cases as inputs
// ---------------------------------------------------------------------------

const appTests = memo((sdk) => observed(sdk, { typescript: ["--test", join(SDK, "dist", "test", "app-test.test.js")], go: "TestCheckProofInAnAppTest", dotnet: "AppTestTests" }));
export function appTest({ sdk, asks, result }) {
  const { passes, counterexample, reason, filesChanged } = appTests(sdk).find((r) => r.asks === asks && r.result === result);
  return { passes, counterexample, reason, filesChanged };
}

export async function testCases({ space, only, cases: count, bug, fits }) {
  const max = space === "small" ? 9 : 1_000_000;
  const model = { name: "echo", inputs: { x: { type: "int", min: 0, max } }, outputs: { y: { type: "int", min: 0, max: max + 1 } } };
  const cases = [2, 5, 7].slice(0, count).map((x) => ({ x }));
  if (!fits) cases[count - 1] = { x: -1 };
  const wrong = (x) => (bug === "in-a-case" ? x === 2 : bug === "elsewhere" && (space === "small" ? x === 9 : x > 10));
  const asked = [];
  const code = ({ x }) => (asked.push(x), { y: wrong(x) ? x + 1 : x });
  try {
    const c = (await verifyOne({ ensures: op("eq", v("out.y"), v("in.x")) }, code, model, { cases, onlyCases: only })).clauses[0];
    return { verdict: c.verdict, casesFirst: cases.every((k, i) => asked[i] === k.x), saysCount: new RegExp(`\\b${count} test cases? `).test(c.note ?? ""), namesCase: false };
  } catch (e) {
    return { verdict: "refused", casesFirst: false, saysCount: false, namesCase: e.message.includes(`test case ${count} does not fit the model echo: x is outside its domain`) };
  }
}

// ---------------------------------------------------------------------------
// I-05, I-07, I-08: the proof the AI writes, and the notation
// ---------------------------------------------------------------------------

export function deriveLean({ answer }) {
  const f = fixture("pieces");
  const extracted = Lastro.proposalFromExtraction({ prose: f.prose, submittedBy: "ana", features: [], policy: f.policy }, f.extraction);
  const approved = Lastro.approveProposal(Lastro.reviewProposal(extracted, "bruno").approveAll().done(), []);
  const lean = { "with-lean": "simp", "without-lean": "", "broken-lean": "exact nothing_like_this" }[answer];
  const out = { ...f.derivation, proofs: f.derivation.proofs.map((p) => ({ ...p, lean })) };
  const p = Lastro.proofsFromDerivation(approved, [], { models: { echo: f.model }, subjects: ["echo"] }, out);
  return { derived: p.proofs.length === 1, keptWithProof: lean !== "" && p.proofs[0].lean === lean };
}

export function listDomain({ items, max }) {
  const of = { bool: { type: "bool" }, "int-0-2": { type: "int", min: 0, max: 2 }, decimal: { type: "decimal", min: 0, max: 1, places: 1 } }[items];
  const size = Lastro.domainSize({ type: "list", items: of, ...(max === "none" ? {} : { max: Number(max) }) });
  return { finite: Number.isFinite(size), size: Number.isFinite(size) ? size : -1 };
}

export function lslDivision({ a, b }) {
  const of = (o) => Lastro.evaluate(op(o, v("in.a"), v("in.b")), { input: { a, b }, output: {} });
  try {
    return { quotient: of("div"), rest: of("mod"), error: false };
  } catch {
    return { quotient: 0, rest: 0, error: true };
  }
}

/** What each construct of test/pieces.fixture.json means, said in JavaScript, and inputs to try it on. */
const text = (s) => [...s];
const TEXTS = ["", "a", "ba", "abc", "xaya"];
const LISTS = [[], [3], [9, 3, 6], [1, 2]];
const NUMBERS = [0, 6, 7, 13, 1_000_000];
const MEANS = {
  div: [NUMBERS, (x) => Math.floor(x / 7)],
  mod: [NUMBERS, (x) => x % 7],
  decimal: [NUMBERS, (x) => x / 2],
  length: [TEXTS, (s) => text(s).length],
  concat: [TEXTS, (s) => `${s}!`],
  substring: [TEXTS, (s) => text(s).slice(1, 3).join("")],
  "starts-with": [TEXTS, (s) => s.startsWith("a")],
  "ends-with": [TEXTS, (s) => s.endsWith("a")],
  contains: [TEXTS, (s) => s.includes("a")],
  "list-length": [LISTS, (l) => l.length],
  "list-item": [LISTS, (l) => l[0] ?? 0],
  "list-in": [LISTS, (l) => l.includes(3)],
  forall: [LISTS, (l) => l.every((n) => n <= 5)],
  exists: [LISTS, (l) => l.some((n) => n > 5)],
  recursion: [NUMBERS.slice(0, 4).concat(600), (x) => steps(x)],
};
export function lslNewConstructs({ construct }) {
  const f = fixture("pieces");
  const { model, check } = f.constructs[construct];
  const [input] = Object.keys(model.inputs);
  const [values, means] = MEANS[construct];
  const evaluated = values.every((x) => Lastro.canonicalJson(Lastro.evaluate(model.defines.y, { input: { [input]: x }, output: {}, defs: model.defs })) === JSON.stringify(means(x)));
  // Only Lean 4 proves a recursion, by induction.
  const c = construct === "recursion" ? { ensures: op("ge", v("out.y"), k(0)), lean: BY_INDUCTION } : { ensures: check.ensures };
  const r = session(one(model, c), (i) => ({ y: means(i[input]) }), realTool).clauses[0];
  if (process.env.ENGINE_SHOW) console.error(construct, JSON.stringify(r));
  const texts = ["typescript", "go", "dotnet"].map((sdk) => pieces(sdk).notation[construct]);
  return { evaluated, translated: TOOLS.includes(r.method), renderedTheSame: texts.every((t) => t === f.expected.notation[construct]) };
}

/** The proofs of test/old-proofs.fixture.json, as the engine of before the Rust one left them. */
export async function lslUnchanged({ part }) {
  const { models, proofs } = fixture("old-proofs");
  if (part === "hashes")
    return { same: proofs.every((o) => Lastro.hashOf(o.proof) === o.hash && Lastro.hashOf(models[o.proof.model]) === o.modelHash && Lastro.renderProof(o.proof, models[o.proof.model]).text === o.text) };
  const verdict = async ({ proof: p }, rows) => {
    const answers = new Map(rows.map((r) => [Lastro.canonicalJson(r.input), r.output]));
    const run = await Lastro.runProofs([{ proof: p, role: "regression" }], { models: { [p.model]: models[p.model] }, subjects: { [p.subject]: (i) => answers.get(Lastro.canonicalJson(i)) } });
    return run.outcomes[0];
  };
  for (const o of proofs) {
    const [first, ...rest] = o.rows;
    const [right, wrong] = [await verdict(o, o.rows), await verdict(o, [{ ...first, output: o.wrong.first }, ...rest])];
    const same = right.verdict === o.right && wrong.verdict === o.wrong.verdict && Lastro.canonicalJson(wrong.counterexample?.input ?? null) === Lastro.canonicalJson(o.wrong.counterexample);
    if (!same && process.env.ENGINE_SHOW) console.error(o.proof.id, o.right, JSON.stringify(right), JSON.stringify(o.wrong), JSON.stringify(wrong));
    if (!same) return { same };
  }
  return { same: true };
}

// ---------------------------------------------------------------------------
// I-09: the SDKs are thin
// ---------------------------------------------------------------------------

const PIECES = { typescript: ["--input-type=module", "-e", `
import { readFileSync, writeFileSync } from "node:fs";
const { pieces } = await import(${JSON.stringify(pathToFileURL(join(SDK, "subjects", "pieces.mjs")).href)});
writeFileSync(process.env.LASTRO_OBSERVE, JSON.stringify(pieces(JSON.parse(readFileSync(${JSON.stringify(join(SDK, "test", "pieces.fixture.json"))}, "utf8")))));
`], go: "TestPieces", dotnet: "PiecesTests" };
const missing = join(tmpdir(), "no-lastro-engine-here");
const pieces = memo((sdk) => observed(sdk, PIECES));
const piecesWithoutEngine = memo((sdk) => observed(sdk, PIECES, { LASTRO_PROGRAM: missing, LASTRO_WASM: missing }));
export function thinSdks({ sdk, piece }) {
  const [mine, without] = [pieces(sdk).pieces[piece], piecesWithoutEngine(sdk).pieces[piece]];
  const expected = piece === "instructions" ? pieces("typescript").pieces.instructions : fixture("pieces").expected.pieces[piece];
  const plain = (x) => Lastro.canonicalJson(JSON.parse(timeless(x)));
  if (process.env.ENGINE_SHOW) console.error(sdk, piece, JSON.stringify(without).slice(0, 200));
  return { fromRust: /engine (program )?is missing/i.test(without.error ?? ""), same: !mine.error && plain(mine) === plain(expected) };
}

export async function oldWorkspace({ part }) {
  const { approved } = fixture("cli-flow");
  return inTemp("lastro-old-", async (root) => {
    writeFiles(root, approved);
    const ws = openWorkspace(join(root, ".lastro"));
    const p = ws.proposal("P-echo");
    if (part === "files") {
      ws.writeProposal(p);
      // The features and proofs of this repository, which older versions wrote.
      cpSync(join(REPO, "docs", "features"), join(root, "docs", "features"), { recursive: true });
      const lines = (files) => JSON.stringify(Object.entries(files).filter(([f]) => f.endsWith(".json")).map(([f, t]) => [f, t.replaceAll("\r\n", "\n")]));
      const before = lines(filesOf(join(root, "docs")));
      for (const f of ws.features()) ws.writeFeature(f);
      const after = filesOf(root);
      return { valid: lines(filesOf(join(root, "docs"))) === before && Object.keys(approved).filter((f) => f.includes("P-echo")).every((f) => after[f] === approved[f]) };
    }
    if (part === "hashes") return { valid: Lastro.approveProposal({ ...p, status: "open", hash: undefined }, []).hash === p.hash };
    // Approved still: derive goes on to ask the AI instead of asking for a new review.
    const { ANTHROPIC_API_KEY: _, ...env } = process.env;
    const r = spawnSync(engineProgram(), ["derive", "P-echo", "--llm", "handoff"], { cwd: root, encoding: "utf8", env });
    return { valid: Lastro.isProposalApproved(p) && r.status === 3 && JSON.parse(r.stdout).status === "needs-llm" };
  });
}

// ---------------------------------------------------------------------------
// I-10: one CLI, and a small runner for each language
// ---------------------------------------------------------------------------

/** A package's CLI as [executable, leading args]. */
const packageCli = (name) => (name === "npm" ? [process.execPath, [join(SDK, "dist", "src", "cli.js")]] : otherCli({ nuget: "dotnet", go: "go" }[name]));

const flows = memo((name) => {
  const [exe, pre] = packageCli(name);
  return cliFlow(exe, pre, { ...process.env, LASTRO_PROGRAM: engineProgram() }).out;
});
const withoutProgram = memo((name) =>
  inTemp("lastro-no-program-", (root) => {
    const [exe, pre] = packageCli(name);
    const env = { ...process.env, LASTRO_PROGRAM: missing };
    return Promise.all(COMMANDS.map((c) => new Promise((ok) => execFile(exe, [...pre, c], { cwd: root, env, encoding: "utf8" }, (e, stdout) => ok([c, !!e && /engine (program )?is missing/.test(stdout)])))));
  }),
);
export async function oneCli({ package: name, command }) {
  const [mine, before] = [flows(name)[command], fixture("cli-flow").out[command]];
  if (process.env.ENGINE_SHOW && JSON.stringify(mine) !== JSON.stringify(before)) console.error(name, command, JSON.stringify(mine), JSON.stringify(before));
  return { sameProgram: Object.fromEntries(await withoutProgram(name))[command], sameOutput: JSON.stringify(mine) === JSON.stringify(before) };
}

// Code that answers at 0, throws at 1 and has nothing for 2, for each runner.
const RUNNER_CODE = {
  typescript: (root) => {
    writeFileSync(join(root, "three.mjs"), 'export function answer({ x }) {\n  if (x === 1) throw new Error("boom");\n  if (x !== 2) return { y: true, z: true };\n}\n');
    return { module: "./three.mjs", export: "answer" };
  },
  dotnet: () => ({ module: dotnetCode(), export: "Lastro.Tests.EngineExample.Answer" }),
  go: (root) => {
    const sdk = join(REPO, "sdks", "go");
    const dir = join(root, "gocode");
    mkdirSync(dir);
    const mod = readFileSync(join(sdk, "go.mod"), "utf8").replace(/^module .*/m, "module gocode");
    writeFileSync(join(dir, "go.mod"), `${mod}\nrequire github.com/iurykrieger/lastro/sdks/go v0.0.0\n\nreplace github.com/iurykrieger/lastro/sdks/go => ${sdk.replaceAll("\\", "/")}\n`);
    copyFileSync(join(sdk, "go.sum"), join(dir, "go.sum"));
    writeFileSync(join(dir, "main.go"), `package main

import (
	"errors"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

func answer(in lastro.Env) (lastro.Env, error) {
	switch in["x"] {
	case 1.0:
		return nil, errors.New("boom")
	case 2.0:
		return nil, nil
	}
	return lastro.Env{"y": true, "z": true}, nil
}

func main() { lastro.Serve(map[string]lastro.Subject{"Answer": answer}) }
`);
    return { module: "./gocode", export: "Answer" };
  },
  process: (root) => {
    writeFileSync(join(root, "three.cjs"), `require("node:readline").createInterface({ input: process.stdin }).on("line", (l) => console.log(JSON.stringify([{ y: true, z: true }, { lastro: "error", message: "boom" }, null][JSON.parse(l).x])));\n`);
    return { command: ["--cmd", "node three.cjs"] };
  },
  table: (root) => {
    writeFileSync(join(root, "three.json"), JSON.stringify([{ input: { x: 0 }, output: { y: true, z: true } }, { input: { x: 1 }, error: "boom" }]));
    return { module: "./three.json" };
  },
};
const ranBy = memo((language) => {
  if (language === "dotnet") process.env.LASTRO_DOTNET = otherCli("dotnet")[1][0]; // the .NET package's runner
  return withWorkspace({ sdk: "typescript", rows: [{ input: { x: 0 }, output: { y: true, z: true } }, { input: { x: 1 }, output: "boom" }] }, async ({ root, ws, cli }) => {
    const model = { name: "toy", inputs: { x: { type: "int", min: 0, max: 2 } }, outputs: { y: { type: "bool" }, z: { type: "bool" } } };
    const { command = [], ...subject } = RUNNER_CODE[language](root);
    ws.writeConfig({ models: { toy: model }, subjects: { toy: command.length ? { module: "./three.cjs" } : subject } });
    const proofs = [0, 1, 2].map((x) => proof(`at-${x}`, clause(holds("out.y"), op("eq", v("in.x"), k(x)))));
    ws.writeFeature({ id: "F-checkout", slug: "checkout", name: "Checkout", description: "What checkout does.", proofs, history: [] });
    const { body } = await cli("regress", ...command);
    if (process.env.ENGINE_SHOW) console.error(language, JSON.stringify(body));
    if (body.error) throw new Error(body.error);
    return [0, 1, 2].map((x) => body.failures.find((f) => f.proof.includes(`at-${x}`)));
  });
});
export async function codeRunner({ language, row }) {
  const failure = (await ranBy(language))[{ answers: 0, throws: 1, absent: 2 }[row]];
  return { answered: !failure, error: !!failure && failure.verdict === "violated" };
}

// ---------------------------------------------------------------------------
// I-10: the review UI without Node
// ---------------------------------------------------------------------------

const PATH = Object.keys(process.env).find((n) => n.toUpperCase() === "PATH") ?? "PATH";
/** The PATH without the folders that have this program. */
const pathWithout = (exe) => (process.env[PATH] ?? "").split(delimiter).filter((d) => d && ![exe, `${exe}.exe`, `${exe}.cmd`].some((n) => existsSync(join(d, n)))).join(delimiter);

/** Runs `lastro ui` twice in a new workspace; `space` puts a space in its folder, `env` is what the CLI sees. */
async function uiTwice(cli, { env, space = false, before = true }) {
  return inTemp(space ? "lastro ui " : "lastro-ui-", async (root) => {
    writeFiles(root, { "app/index.html": "<!doctype html><title>Lastro review</title>", ".lastro.yaml": "language: en-US\n" });
    const pids = new Set();
    const ui = () =>
      new Promise((ok, fail) =>
        execFile(cli[0], [...cli[1], "ui"], { cwd: root, encoding: "utf8", timeout: 30_000, env: { ...env, LASTRO_REVIEW_APP: join(root, "app"), LASTRO_UI_IDLE_MS: "60000" } }, (e, stdout, stderr) => {
          if (e) return fail(new Error(`lastro ui failed: ${e.message}${stdout}${stderr}`));
          const body = JSON.parse(stdout);
          pids.add(body.pid);
          ok(body);
        }),
      );
    try {
      const first = before ? await ui() : undefined;
      const body = await ui();
      const page = await fetch(body.url.replace(/#.*/, ""));
      return { serves: page.ok && (await page.text()).includes("Lastro review"), returns: true, reused: body.reused === true && body.pid === first?.pid };
    } finally {
      for (const pid of pids) {
        try {
          process.kill(pid);
        } catch {
          // it stopped
        }
      }
    }
  });
}

export function uiWithoutNode({ package: name, node, running }) {
  const env = { ...process.env, LASTRO_PROGRAM: engineProgram() };
  delete env.LASTRO_NODE;
  const cli = packageCli(name);
  return uiTwice(cli, { env: node ? env : { ...env, [PATH]: pathWithout("node") }, before: running });
}

export async function uiQuotes({ cli, spacedDir, spacedScript }) {
  return inTemp("lastro-program-", async (dir) => {
    const program = join(dir, spacedScript ? "a program" : "program", `lastro${EXE}`);
    mkdirSync(dirname(program));
    copyFileSync(engineProgram(), program);
    const { reused } = await uiTwice(otherCli(cli), { env: { ...process.env, LASTRO_PROGRAM: program }, space: spacedDir });
    return { delegated: false, reused }; // no CLI hands `ui` over to another one any more
  });
}

// ---------------------------------------------------------------------------
// I-11: the engine comes ready
// ---------------------------------------------------------------------------

const OS = { windows: "win32", linux: "linux", macos: "darwin" };
/** The packages as whoever installs them gets them, without this checkout around: [executable, args], or the error for a platform with no engine. */
const INSTALLED = {
  npm: (root) => {
    const at = join(root, "node_modules", "lastro");
    for (const f of ["package.json", "dist", "wasm"]) cpSync(join(SDK, f), join(at, f), { recursive: true });
    place(join(at, "engine", `${process.platform}-${process.arch}`));
    return [process.execPath, [join(at, "dist", "src", "cli.js")]];
  },
  nuget: (root) => {
    const [dotnet, [dll]] = otherCli("dotnet");
    cpSync(dirname(dll), join(root, "tool"), { recursive: true });
    place(join(root, "tool", "runtimes", `${{ win32: "win", darwin: "osx" }[process.platform] ?? "linux"}-${process.arch}`, "native"));
    return [dotnet, [join(root, "tool", "Lastro.Cli.dll")]];
  },
  go: (root) => {
    const cli = join(root, `lastro-go${EXE}`);
    runTool("go", ["build", "-ldflags", "-X github.com/iurykrieger/lastro/sdks/go.engineVersion=0.0.1", "-o", cli, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go") });
    place(join(root, ".lastro", "program", "0.0.1")); // where the SDK leaves the release it downloads (TestReleasedProgram)
    return [cli, []];
  },
};
function place(dir) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(engineProgram(), join(dir, `lastro${EXE}`));
  chmodSync(join(dir, `lastro${EXE}`), 0o755);
}
/** The environment of a machine without Rust and without this checkout. */
function machine(root) {
  const { LASTRO_PROGRAM: _, LASTRO_WASM: _w, CARGO_HOME: _c, RUSTUP_HOME: _r, ...env } = process.env;
  return { ...env, [PATH]: pathWithout("cargo"), HOME: root, USERPROFILE: root, LASTRO_TOOLS: toolsDir };
}
const installed = memo((name) =>
  inTemp("lastro-installed-", (root) => {
    const [exe, pre] = INSTALLED[name](root);
    const r = spawnSync(exe, [...pre, "whoami"], { cwd: root, encoding: "utf8", env: { ...machine(root), LASTRO_REVIEWER: "ana" } });
    if (process.env.ENGINE_SHOW) console.error(name, r.status, r.stdout, r.stderr);
    return r.status === 0 && JSON.parse(r.stdout).reviewer === "ana";
  }),
);
/** What each package says on a platform it has no engine for. */
const elsewhere = memo((name) =>
  inTemp("lastro-elsewhere-", (root) => {
    if (name === "npm") {
      const [exe, [cli]] = INSTALLED.npm(root);
      const code = `Object.defineProperty(process, "platform", { value: "sunos" }); const { programPath } = await import(${JSON.stringify(pathToFileURL(join(dirname(cli), "tools.js")).href)}); try { programPath() } catch (e) { console.log(e.message) }`;
      return spawnSync(exe, ["--input-type=module", "-e", code], { cwd: root, encoding: "utf8", env: machine(root) }).stdout;
    }
    // Their own tests say they are on another platform: a failure throws here.
    if (name === "go") runTool("go", ["test", "-count=1", "-run", "^TestReleasedProgram$", "."], { cwd: join(REPO, "sdks", "go") });
    else runTool("dotnet", ["test", join(REPO, "sdks", "dotnet"), "--filter", "FullyQualifiedName~APlatformWithoutEngineIsNamed"]);
    return "Lastro has no engine for plan9-x64";
  }),
);
export async function prebuiltEngine({ package: name, platform }) {
  if (platform === "other") {
    const said = await elsewhere(name);
    return { runs: false, needsRust: /cargo|rust/i.test(said), namesPlatform: /no engine for (sunos|plan9)-/.test(said) };
  }
  // Every platform is built by the workflow, and packed by the package; the one of this machine also runs here.
  const built = readFileSync(join(REPO, ".github", "workflows", "engine.yml"), "utf8");
  const mine = PLATFORMS.filter((p) => p.startsWith(`${OS[platform]}-`));
  const packs = {
    npm: () => JSON.parse(readFileSync(join(SDK, "package.json"), "utf8")).files.includes("engine"),
    nuget: (p) => readFileSync(join(REPO, "sdks", "dotnet", "src", "Lastro", "Lastro.csproj"), "utf8").includes(`engine\\${p}\\lastro`),
    go: (p) => readFileSync(join(REPO, "sdks", "go", "release.go"), "utf8").includes(`"${p}"`),
  }[name];
  const ships = mine.length > 0 && mine.every((p) => built.includes(`platform: ${p},`) && packs(p));
  const runs = ships && (process.platform !== OS[platform] || (await installed(name)));
  return { runs, needsRust: ships && !runs, namesPlatform: false };
}
