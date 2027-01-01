// Running the Go and .NET toolchains from subjects (parity-proofs-say-why-they-did-not-run). A toolchain missing on
// this machine throws the setup error (named LastroSetupError, aplicar-com-regressoes-de-ambiente), so the run reports
// the proof as not run here; any other failure throws the command and its output, so no build error is swallowed.
import "./commands.mjs";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { instructions } from "../dist/src/index.js";

export const REPO = fileURLToPath(new URL("../../../", import.meta.url));

/** Where Z3, cvc5 and Lean are on this machine, for the runs with another home folder: without it each `init` there downloads them again. */
export const toolsDir = process.env.LASTRO_TOOLS || join(homedir(), ".lastro", "tools");

/** What the engine tells the AI in a step: one text for every SDK. */
export const asked = (step) => instructions(step).system;

const SOURCES = { typescript: ["typescript/src", ".ts"], go: ["go", ".go"], dotnet: ["dotnet/src", ".cs"] };
/** Whether the sources of an SDK hold this text (as it is, or as it is written in a string). */
export function holdsText(sdk, text) {
  const [dir, ext] = SOURCES[sdk];
  const files = readdirSync(join(REPO, "sdks", dir), { recursive: true }).filter((f) => f.endsWith(ext) && !/[\\/](bin|obj)[\\/]/.test(f));
  return files.some((f) => [text, JSON.stringify(text).slice(1, -1)].some((t) => readFileSync(join(REPO, "sdks", dir, f), "utf8").includes(t)));
}

/** The error a subject throws when this machine cannot run its proof. */
export function setupError(message) {
  const e = new Error(message);
  e.name = "LastroSetupError";
  return e;
}

const tail = (s) => (s.length > 4000 ? `…${s.slice(-4000)}` : s);

/** Runs `cmd args` and returns its stdout; throws a setup error when `cmd` is not on PATH, an Error with the output otherwise. */
export function runTool(cmd, args, opts = {}) {
  const line = [cmd, ...args].join(" ");
  // A missing cwd also fails with ENOENT: say so instead of blaming the PATH.
  if (opts.cwd && !existsSync(opts.cwd)) throw new Error(`${line}: the folder ${opts.cwd} does not exist`);
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.error?.code === "ENOENT") throw setupError(`${cmd} is not on PATH: cannot run ${line}`);
  if (r.error) throw new Error(`${line} could not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${line} failed (exit ${r.status}): ${tail(`${r.stderr ?? ""}${r.stdout ?? ""}`.trim())}`);
  return r.stdout;
}

/** The absolute path of `exe` on PATH, or a setup error. */
function onPath(exe) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [exe], { encoding: "utf8" });
  const found = r.status === 0 ? r.stdout.trim().split(/\r?\n/)[0] : "";
  if (!found) throw setupError(`${exe} is not on PATH`);
  return found;
}

/** The lastro program of this checkout, built when it is missing. */
export function engineProgram() {
  const exe = join(REPO, "target", "release", process.platform === "win32" ? "lastro.exe" : "lastro");
  if (!existsSync(exe)) runTool("cargo", ["build", "--release", "-p", "lastro-core", "--bin", "lastro"], { cwd: REPO });
  return exe;
}

const alive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch (e) {
    return e.code !== "ESRCH";
  }
};

/**
 * Does `work` once per run of the proofs, in the first process that asks; the others wait for its end, and get its
 * error when it failed. The processes of a run share their parent, the engine, so its pid names the run in the folder
 * `at`. When the process at work is interrupted, the next claim takes its place: no process ever removes a claim of its run.
 * ponytail: a run whose engine got the pid of the run before it would reuse its work; a run id from the engine would end that.
 */
export function oncePerRun(at, work) {
  const run = join(at, String(process.ppid));
  const done = join(run, "done");
  mkdirSync(run, { recursive: true });
  for (const old of readdirSync(at)) if (!alive(Number(old))) rmSync(join(at, old), { recursive: true, force: true, maxRetries: 3 });
  for (let claim = join(run, "claim"); !existsSync(done); ) {
    try {
      writeFileSync(claim, String(process.pid), { flag: "wx" });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const owner = Number(readFileSync(claim, "utf8")); // 0 while the owner is still writing it
      if (owner && !alive(owner)) claim += "-next";
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      continue;
    }
    let error = "";
    try {
      work();
    } catch (e) {
      error = e.message;
    }
    writeFileSync(`${done}.part`, error);
    renameSync(`${done}.part`, done);
  }
  const error = readFileSync(done, "utf8");
  if (error) throw new Error(error);
}

const DOTNET = join(REPO, "sdks", "dotnet");
/**
 * The dotnet executable, once the .NET SDK, its CLI and its tests are built for this run. Two builds at the same time
 * break each other, so a subject never builds on its own: it runs what is built (otherCli, dotnetTests) or passes --no-build.
 */
export function builtDotnet() {
  const dotnet = onPath("dotnet");
  oncePerRun(join(REPO, "target", "dotnet-built"), () => runTool(dotnet, ["build", DOTNET]));
  return dotnet;
}

/** The .NET test assembly, which has the example subjects. */
export function dotnetTests() {
  builtDotnet();
  return join(DOTNET, "tests", "Lastro.Tests", "bin", "Debug", "net8.0", "Lastro.Tests.dll");
}

/** Runs the .NET tests that match filter. */
export const dotnetTest = (filter, opts) => runTool(builtDotnet(), ["test", DOTNET, "--no-build", "--filter", filter], opts);

/** The Go or .NET CLI as [executable, leading args], built once per run. */
let goBinary;
export function otherCli(cli) {
  // Run from a throwaway workspace, a CLI does not see this checkout.
  process.env.LASTRO_PROGRAM ||= engineProgram();
  if (cli === "go") {
    if (!goBinary) {
      const bin = join(mkdtempSync(join(tmpdir(), "lastro-go-")), process.platform === "win32" ? "lastro-go.exe" : "lastro-go");
      runTool("go", ["build", "-o", bin, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go") });
      goBinary = bin;
    }
    return [goBinary, []];
  }
  return [builtDotnet(), [join(DOTNET, "src", "Lastro.Cli", "bin", "Debug", "net8.0", "Lastro.Cli.dll")]];
}

// I1, I2: a tool that is not on PATH, and one that starts and exits with an error.
const MISSING = "lastro-no-such-tool";
export function toolErrors({ failure }) {
  const [cmd, args] =
    failure === "missing" ? [MISSING, ["build"]] : [process.execPath, ["-e", "process.stderr.write(['compiler', 'error'].join(' ')); process.exit(2)"]];
  try {
    runTool(cmd, args);
    return { setupError: false, namesCommand: false, showsCause: false };
  } catch (e) {
    const cause = failure === "missing" ? "not on PATH" : "compiler error";
    return { setupError: e.name === "LastroSetupError", namesCommand: e.message.includes([cmd, ...args].join(" ")), showsCause: e.message.includes(cause) };
  }
}

/** Runs the Go or .NET tests that match filter, once; a failure keeps its error (and output) to rethrow. */
export function sdkTests(sdk, filter) {
  try {
    if (sdk === "go") runTool("go", ["test", "-count=1", "-run", filter, "./..."], { cwd: join(REPO, "sdks", "go") });
    else dotnetTest(filter, { env: { ...process.env, LASTRO_REQUIRE_CROSSCHECK: "1" } });
    return {};
  } catch (error) {
    return { error };
  }
}

// compilar-o-dotnet-uma-vez I1: real processes that need the same work at the same time, as the proofs of a run do.
const WORKER = `const [toolchain, root, kind] = process.argv.slice(1);
const { appendFileSync, existsSync, writeFileSync } = await import("node:fs");
const { oncePerRun } = await import(toolchain);
let said = "";
try {
  oncePerRun(root + "/runs", () => {
    appendFileSync(root + "/builds", "x");
    if (kind === "interrupted") process.exit();
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    if (kind === "fails") throw new Error("compiler error");
    writeFileSync(root + "/result", "");
  });
  said = existsSync(root + "/result") ? "served" : "early";
} catch (e) {
  said = e.message === "compiler error" ? "error" : String(e);
}
appendFileSync(root + "/said", said + " ");`;
const ended = (child) => new Promise((done) => child.on("exit", done));
export async function oncePerRunAmong({ processes, start }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-once-"));
  const args = (kind) => ["--input-type=module", "-e", WORKER, import.meta.url, root, kind];
  const worker = (kind) => ended(spawn(process.execPath, args(kind), { stdio: ["ignore", "ignore", "inherit"] }));
  try {
    // Another run has another parent; an interrupted process is one of this run.
    if (start === "built-before") await ended(spawn(process.execPath, ["-e", `require("node:child_process").spawnSync(process.execPath, ${JSON.stringify(args("clean"))})`], { stdio: "ignore" }));
    if (start === "interrupted") await worker("interrupted");
    for (const f of ["builds", "said", "result"]) {
      if (start === "built-before" && !existsSync(join(root, f))) throw new Error("the run before did not build");
      rmSync(join(root, f), { force: true });
    }
    await Promise.all(Array.from({ length: processes }, () => worker(start === "fails" ? "fails" : "clean")));
    const said = readFileSync(join(root, "said"), "utf8").trim().split(" ");
    const count = (what) => said.filter((s) => s === what).length;
    return { builds: readFileSync(join(root, "builds"), "utf8").length, early: count("early"), served: count("served"), errors: count("error") };
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}

/** The places in this repository's subjects that run a dotnet command that builds, outside the shared build. */
export function sharedDotnetBuild({ command }) {
  const alone = new RegExp(`\\bdotnet["']?,\\s*\\[\\s*["']${command}["']`);
  const lines = ["sdks/typescript/subjects", "plugins/lastro/subjects", "apps/review/subjects"].flatMap((dir) =>
    readdirSync(join(REPO, dir)).filter((f) => f.endsWith(".mjs")).flatMap((f) => readFileSync(join(REPO, dir, f), "utf8").split("\n")));
  return { alone: lines.filter((l) => alone.test(l) && !l.includes("oncePerRun(")).length };
}
