// Running the Go and .NET toolchains from subjects (parity-proofs-say-why-they-did-not-run). A toolchain missing on
// this machine throws the setup error (named LastroSetupError, aplicar-com-regressoes-de-ambiente), so the run reports
// the proof as not run here; any other failure throws the command and its output, so no build error is swallowed.
import "./commands.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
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
  const dotnet = onPath("dotnet");
  const dll = join(REPO, "sdks", "dotnet", "src", "Lastro.Cli", "bin", "Debug", "net8.0", "Lastro.Cli.dll");
  if (!existsSync(dll)) runTool(dotnet, ["build", join(REPO, "sdks", "dotnet", "src", "Lastro.Cli")]);
  return [dotnet, [dll]];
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
    else runTool("dotnet", ["test", join(REPO, "sdks", "dotnet"), "--filter", filter], { env: { ...process.env, LASTRO_REQUIRE_CROSSCHECK: "1" } });
    return {};
  } catch (error) {
    return { error };
  }
}
