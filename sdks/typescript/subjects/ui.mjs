// `lastro ui` (F-076, P-012) as subjects Lastro can prove: the real review server (dist/src/ui/server.js) and the
// real CLIs (TypeScript in process; Go and .NET as built binaries), on throwaway workspaces, with a stand-in for the
// built review app. The models are in .lastro/models/.
import { spawnSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { main } from "../dist/src/cli.js";
import { otherCli } from "./toolchain.mjs";
import { UI_PORT, UI_IDLE_MS, createReviewApi, createReviewHandler, idleExpired, serveReview, uiFile } from "../dist/src/ui/server.js";

const CLI = fileURLToPath(new URL("../dist/src/cli.js", import.meta.url));
const SDK = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(SDK, "..", "..");

function app() {
  const dir = mkdtempSync(join(tmpdir(), "lastro-ui-app-"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Lastro review</title>");
  return dir;
}

async function withWorkspace(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-ui-subject-"));
  const lastro = join(root, ".lastro");
  const saved = { app: process.env.LASTRO_REVIEW_APP, idle: process.env.LASTRO_UI_IDLE_MS };
  process.env.LASTRO_REVIEW_APP = app();
  process.env.LASTRO_UI_IDLE_MS = "60000";
  const pids = new Set();
  try {
    await main(["init", "--dir", lastro]);
    return await f(root, lastro, pids);
  } finally {
    for (const pid of pids) {
      try {
        process.kill(pid);
      } catch {
        /* stopped */
      }
    }
    if (saved.app === undefined) delete process.env.LASTRO_REVIEW_APP;
    else process.env.LASTRO_REVIEW_APP = saved.app;
    if (saved.idle === undefined) delete process.env.LASTRO_UI_IDLE_MS;
    else process.env.LASTRO_UI_IDLE_MS = saved.idle;
    removeTemp(root);
  }
}

// A killed server can hold its working folder for a moment on Windows; a leftover temp folder is harmless.
function removeTemp(dir) {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  } catch {
    // left in the temp folder
  }
}

const occupy = (port) =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(port, "127.0.0.1", () => ok(s));
  });

// I-02: the first free port, counted from 5175, on 127.0.0.1 only. The run counts from a high port, so a review server
// already open on this machine does not change the answer, and reports the port as counted from UI_PORT.
export async function uiPort({ taken }) {
  const from = 47175 + Math.floor(Math.random() * 100) * 60;
  const blockers = [];
  for (let i = 0; i < taken; i++) blockers.push(await occupy(from + i));
  const root = mkdtempSync(join(tmpdir(), "lastro-ui-port-"));
  try {
    const s = await serveReview({ dir: join(root, ".lastro"), app: app(), from, idleMs: 0 });
    const address = s.server.address();
    await s.close();
    return { port: UI_PORT + (s.port - from), loopback: address.address === "127.0.0.1" };
  } finally {
    for (const b of blockers) b.close();
    rmSync(root, { recursive: true, force: true });
  }
}

// I-02, I-03: `lastro ui` prints the page and the server's pid; a second one reuses the server ui.json names, when it answers.
export async function uiReuse({ recorded, answers }) {
  return withWorkspace(async (root, lastro, pids) => {
    if (recorded && answers) {
      const first = await main(["ui", "--dir", lastro]);
      pids.add(first.body.pid);
    } else if (recorded) {
      // ui.json names a live process (this one) on a port where nothing answers.
      const closed = await occupy(0);
      const port = closed.address().port;
      closed.close();
      mkdirSync(dirname(uiFile(lastro)), { recursive: true });
      writeFileSync(uiFile(lastro), JSON.stringify({ url: `http://127.0.0.1:${port}/#/proposals`, port, pid: process.pid, dir: lastro, startedAt: new Date(0).toISOString() }));
    }
    const r = await main(["ui", "--dir", lastro]);
    if (typeof r.body.pid === "number") pids.add(r.body.pid);
    const info = JSON.parse(readFileSync(uiFile(lastro), "utf8"));
    return {
      reused: r.body.reused === true,
      printsAddress: r.code === 0 && /^http:\/\/127\.0\.0\.1:\d+\/#\/proposals$/.test(r.body.url) && r.body.pid === info.pid && r.body.url.startsWith(`http://127.0.0.1:${info.port}/`),
    };
  });
}

// I-04: the server stops once it has gone 30 minutes without a request.
export function uiIdle({ minutes }) {
  return { stops: idleExpired(0, minutes * 60_000), idleMinutes: UI_IDLE_MS / 60_000 };
}

// I-01: the lastro package ships the built review app (npm's `files` in sdks/typescript/package.json).
export function packageFiles({ file }) {
  const pkg = JSON.parse(readFileSync(join(SDK, "package.json"), "utf8"));
  return { shipped: pkg.files.some((f) => file === f || file.startsWith(`${f}/`)) };
}

// I-10: the UI records each action with the reviewer's own name (by default LASTRO_REVIEWER), never an agent's.
const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const EXTRACTION = {
  name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: "Return the input unchanged.", replaces: [], views: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};
export async function uiReviewer({ name }) {
  return withWorkspace(async (root, lastro) => {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "prose.md"), "Return the input unchanged.\n");
    await main(["init", "--model", join(root, "model.json"), "--dir", lastro]);
    const first = await main(["propose", join(root, "prose.md"), "--as", "ana", "--dir", lastro, "--llm", "handoff"]);
    writeFileSync(first.body.answer, JSON.stringify(EXTRACTION));
    await main(["propose", join(root, "prose.md"), "--as", "ana", "--dir", lastro, "--llm", "handoff"]);
    const saved = process.env.LASTRO_REVIEWER;
    process.env.LASTRO_REVIEWER = name;
    try {
      const api = createReviewApi(lastro);
      const defaultFromEnv = api.snapshot().reviewer === name;
      let recorded = false;
      try {
        const r = await api.review("P-echo", api.snapshot().reviewer, { type: "approve", intent: "P-echo.I-01" });
        recorded = (r.proposal.intents[0].approvals ?? []).includes(name);
      } catch {
        recorded = false;
      }
      return { recorded, defaultFromEnv };
    } finally {
      if (saved === undefined) delete process.env.LASTRO_REVIEWER;
      else process.env.LASTRO_REVIEWER = saved;
    }
  });
}

// Runs a CLI's ui with its answer in a file: on Windows the server the TS CLI starts inherits the CLI's handles, so
// a pipe would stay open (and spawnSync wait) until that server stops.
function runUi(exe, args, opts) {
  const dir = mkdtempSync(join(tmpdir(), "lastro-ui-answer-"));
  const out = join(dir, "answer.json");
  const fd = openSync(out, "w");
  try {
    const { status } = spawnSync(exe, args, { ...opts, stdio: ["ignore", fd, "ignore"] });
    return { status, stdout: readFileSync(out, "utf8") };
  } finally {
    closeSync(fd);
    removeTemp(dir);
  }
}

// I-05: the Go and .NET CLIs start the server through the TypeScript CLI when Node.js is on the PATH, and otherwise say how.
export async function otherClis({ cli, node }) {
  return withWorkspace(async (root, lastro, pids) => {
    const [exe, pre] = otherCli(cli);
    const sep = process.platform === "win32" ? ";" : ":";
    // With Node: the folder that holds node first. Without: an empty folder, so `node` is not found.
    const PATH = node ? `${dirname(process.execPath)}${sep}${process.env.PATH}` : mkdtempSync(join(tmpdir(), "lastro-no-node-"));
    const env = { ...process.env, PATH, LASTRO_NODE_CLI: `"${process.execPath}" "${CLI}"` };
    const r = runUi(exe, [...pre, "ui", "--dir", lastro], { cwd: root, env });
    let body = {};
    try {
      body = JSON.parse(r.stdout);
    } catch {
      body = {};
    }
    if (typeof body.pid === "number") pids.add(body.pid);
    return {
      delegated: r.status === 0 && body.status === "ui" && /^http:\/\/127\.0\.0\.1:\d+\/#\/proposals$/.test(body.url ?? ""),
      hint: r.status === 2 && /needs Node\.js/.test(body.error ?? "") && (body.hint ?? "").startsWith("npx lastro ui --dir "),
    };
  });
}

// P-dotnet-ui-windows-quotes: the .NET and Go CLIs' ui hands its command line to the shell untouched, so a workspace and a
// LASTRO_NODE_CLI script in folders with spaces (and, on Windows, backslashes) reach node whole; a second ui reuses
// the server. The script is a wrapper that runs the real CLI.
export async function uiQuotes({ cli = "dotnet", spacedDir, spacedScript }) {
  const root = mkdtempSync(join(tmpdir(), spacedDir ? "lastro ui quotes-" : "lastro-ui-quotes-"));
  const lastro = join(root, ".lastro");
  const scripts = mkdtempSync(join(tmpdir(), spacedScript ? "lastro node cli-" : "lastro-node-cli-"));
  const script = join(scripts, "cli.mjs");
  writeFileSync(script, `process.argv[1] = ${JSON.stringify(CLI)};\nawait import(${JSON.stringify(pathToFileURL(CLI).href)});\n`);
  const sep = process.platform === "win32" ? ";" : ":";
  const env = { ...process.env, PATH: `${dirname(process.execPath)}${sep}${process.env.PATH}`, LASTRO_NODE_CLI: `"${process.execPath}" "${script}"`, LASTRO_REVIEW_APP: app(), LASTRO_UI_IDLE_MS: "60000" };
  const pids = new Set();
  const ui = () => {
    const [exe, pre] = otherCli(cli);
    const r = runUi(exe, [...pre, "ui", "--dir", lastro], { cwd: root, env });
    try {
      const body = JSON.parse(r.stdout);
      if (typeof body.pid === "number") pids.add(body.pid);
      return { ok: r.status === 0 && body.status === "ui" && /^http:\/\/127\.0\.0\.1:\d+\//.test(body.url ?? ""), body };
    } catch {
      return { ok: false, body: {} };
    }
  };
  try {
    await main(["init", "--dir", lastro]);
    const first = ui();
    const second = first.ok ? ui() : { ok: false, body: {} };
    return { delegated: first.ok, reused: second.ok && second.body.reused === true && second.body.pid === first.body.pid };
  } finally {
    for (const pid of pids) {
      try {
        process.kill(pid);
      } catch {
        // already gone
      }
    }
    removeTemp(root);
    removeTemp(scripts);
  }
}

// I-13: the tests that keep this true exist: the plugin's, through the real CLI, and the review app's, against `lastro ui`.
const TESTS = {
  "plugin-opens-once": [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /test\("a new proposal opens in the review UI once; another command does not open it again, a re-extraction does"/],
  "plugin-system-browser": [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /test\("without a browser of the agent's own, the hook opens the page in the system's browser"/],
  "plugin-falls-back": [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /test\("when the review UI cannot start, the review falls back to the chat/],
  "review-app-on-lastro-ui": [join(REPO, "apps", "review", "playwright.config.ts"), /command: `[^`]*dist\/src\/cli\.js ui --serve /],
};
export function uiTests({ test }) {
  const [file, pattern] = TESTS[test];
  return { present: existsSync(file) && pattern.test(readFileSync(file, "utf8")) };
}

// P-live-update-survives-recreated-folders: the review server's live updates (/api/events) on a real workspace. Each
// run starts the real handler, connects to the event stream, and counts the `change` events and when they arrive.
async function withLiveServer(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-ui-live-"));
  const lastro = join(root, ".lastro");
  await main(["init", "--dir", lastro]);
  const features = join(root, "docs", "features");
  const proofs = join(features, "f", "proofs");
  mkdirSync(proofs, { recursive: true });
  const proposals = join(lastro, "proposals");
  mkdirSync(proposals, { recursive: true });
  const handler = createReviewHandler(lastro);
  const server = http.createServer((req, res) => void handler.handle(req, res));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const events = [];
  const req = http.get({ host: "127.0.0.1", port: server.address().port, path: "/api/events" });
  const res = await new Promise((ok) => req.on("response", ok));
  res.setEncoding("utf8");
  res.on("data", (chunk) => {
    for (const _ of chunk.matchAll(/event: change/g)) events.push(performance.now());
  });
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  try {
    await wait(300);
    return await f({ features, proofs, proposals, events, wait });
  } finally {
    req.destroy();
    handler.close();
    await new Promise((ok) => server.close(ok));
    rmSync(root, { recursive: true, force: true });
  }
}

export async function uiLiveRewatch({ folder }) {
  return withLiveServer(async ({ features, proofs, events, wait }) => {
    if (folder === "deleted-and-recreated") {
      rmSync(join(features, "f"), { recursive: true, force: true });
      await wait(300);
      mkdirSync(proofs, { recursive: true });
    }
    await wait(500);
    events.length = 0;
    writeFileSync(join(proofs, "P-x.F-f.json"), "{}\n");
    for (let t = 0; t < 20 && !events.length; t++) await wait(100);
    return { changeSent: events.length > 0 };
  });
}

export async function uiLiveThrottle({ writes }) {
  return withLiveServer(async ({ proposals, events, wait }) => {
    const file = join(proposals, "P-x.runs.jsonl");
    events.length = 0;
    const start = performance.now();
    if (writes === "single") writeFileSync(file, "{}\n");
    else if (writes === "burst") for (let i = 0; i < 10; i++) appendFileSync(file, "{}\n");
    else for (let i = 0; i < 50; i++, await wait(30)) appendFileSync(file, "{}\n");
    await wait(800);
    const first = events[0];
    const spaced = events.every((t, i) => i === 0 || t - events[i - 1] >= 100);
    return { events: Math.min(events.length, 10), firstWithin: first !== undefined && first - start <= 270, spaced };
  });
}

// #90 I-05: the Go and .NET CLIs say when they do not find lastro-prove, and only then. Both are built outside the
// repository and run from a throwaway folder, so the only prover they can find is the one LASTRO_PROVE names.
let portBins;
function portCli(cli) {
  portBins ??= mkdtempSync(join(tmpdir(), "lastro-ports-"));
  if (cli === "go") {
    const exe = join(portBins, process.platform === "win32" ? "lastro-go.exe" : "lastro-go");
    if (!existsSync(exe)) {
      const b = spawnSync("go", ["build", "-o", exe, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go"), encoding: "utf8" });
      if (b.status !== 0) throw new Error(`go build failed: ${b.error?.message ?? b.stderr}`);
    }
    return [exe, []];
  }
  const dll = join(portBins, "dotnet", "Lastro.Cli.dll");
  if (!existsSync(dll)) {
    const b = spawnSync("dotnet", ["build", join(REPO, "sdks", "dotnet", "src", "Lastro.Cli"), "-c", "Release", "-o", join(portBins, "dotnet")], { encoding: "utf8" });
    if (b.status !== 0) throw new Error(`dotnet build failed: ${b.stdout}`);
  }
  return ["dotnet", [dll]];
}
function lastroProve() {
  const exe = join(REPO, "target", "release", process.platform === "win32" ? "lastro-prove.exe" : "lastro-prove");
  if (!existsSync(exe)) {
    const b = spawnSync("cargo", ["build", "--release", "-p", "lastro-core", "--bin", "lastro-prove"], { cwd: REPO, encoding: "utf8" });
    if (b.status !== 0) throw new Error(`cargo build failed: ${b.stderr}`);
  }
  return exe;
}
export async function portsWarning({ cli, command, prover }) {
  return withWorkspace(async (root, lastro) => {
    const [exe, pre] = portCli(cli);
    const { LASTRO_PROVE: _, ...rest } = process.env;
    const env = prover ? { ...rest, LASTRO_PROVE: lastroProve() } : rest;
    // No features, so no proof runs: the code under proof only has to resolve (an empty table, a static method).
    const table = join(root, "rows.json");
    writeFileSync(table, "[]");
    const code = cli === "go" ? ["--table", table] : [pre[0], "--export", "Lastro.Cli.Program.Main"];
    const argv = command === "regress" ? ["regress"] : ["prove", "--features"];
    const r = spawnSync(exe, [...pre, ...argv, ...code, "--dir", lastro], { cwd: root, encoding: "utf8", env });
    let body = {};
    try {
      body = JSON.parse(r.stdout);
    } catch {
      throw new Error(`${cli} ${argv.join(" ")} printed no JSON: ${r.stdout}${r.stderr}`);
    }
    const warnings = Array.isArray(body.warnings) ? body.warnings : [];
    return { warned: warnings.length > 0, namesFix: warnings.some((w) => w.includes("cargo build --release -p lastro-core --bin lastro-prove")) };
  });
}
