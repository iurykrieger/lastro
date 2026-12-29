/**
 * The `lastro` program in Node: the command line, and the engine as a process, which installs Z3, cvc5 and Lean 4
 * (`lastro init`) and runs them. The engine in this package, compiled to WASM, only writes their scripts.
 */
import { errorOf } from "./errors.js";
import { EngineError, packageDir, type ToolScript } from "./engine.js";

// Browser bundles hold this file too, though they never run it: it imports nothing of Node by name.
const builtin: typeof process.getBuiltinModule = (id: string) => process.getBuiltinModule(id) as never;

/** The platforms this package has the program for, one folder each in `engine/`. */
export const PLATFORMS = ["win32-x64", "linux-x64", "linux-arm64", "darwin-x64", "darwin-arm64"];

export const PROGRAM_MISSING =
  "the Lastro engine is missing (lastro): nothing was proved. In this repository, build it with `cargo build --release -p lastro-core`; elsewhere, install the lastro package again, or set LASTRO_PROGRAM to its path.";

/** Where the program is: LASTRO_PROGRAM, then this package, then the cargo target folders above it. */
export function programPath(): string {
  const { dirname, join } = builtin("node:path");
  const platform = `${process.platform}-${process.arch}`;
  const name = process.platform === "win32" ? "lastro.exe" : "lastro";
  const above = (dir: string): string[] => (dirname(dir) === dir ? [dir] : [dir, ...above(dirname(dir))]);
  const given = process.env.LASTRO_PROGRAM;
  const places = given ? [given] : [join(packageDir(), "engine", platform, name), ...above(packageDir()).flatMap((d) => ["release", "debug"].map((p) => join(d, "target", p, name)))];
  const found = places.find((p) => builtin("node:fs").existsSync(p));
  if (found) return found;
  if (!given && !PLATFORMS.includes(platform)) throw new EngineError(`Lastro has no engine for ${platform}: it runs on ${PLATFORMS.join(", ")}.`);
  throw new EngineError(PROGRAM_MISSING);
}

/** What the program runs with: the review app this package ships, unless another one is named. */
export const programEnv = (): NodeJS.ProcessEnv => ({ LASTRO_REVIEW_APP: builtin("node:path").join(packageDir(), "review"), LASTRO_NODE: process.execPath, ...process.env });

/** Calls a function that needs the machine (the workspace's files, the scan of a repository): the program runs it and answers. */
export function native<T>(name: string, ...args: unknown[]): T {
  const input = JSON.stringify({ call: name, args: args.map((a) => a ?? null) }) + "\n";
  const r = builtin("node:child_process").spawnSync(programPath(), ["engine"], { input, env: programEnv(), encoding: "utf8", maxBuffer: 1 << 30, windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new EngineError(r.stderr.trim() || `the engine ended with ${r.status}`);
  const answer = JSON.parse(r.stdout) as { report?: T; error?: string };
  if (answer.error) throw errorOf(answer.error);
  return (answer.report ?? undefined) as T;
}

/** Runs the program once; `say` gets each line it writes to stderr as it comes. */
async function run<T>(command: string, input = "", say?: (line: string) => void): Promise<T> {
  const child = builtin("node:child_process").spawn(programPath(), ["engine", command], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let out = "";
  let err = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
  child.stderr.setEncoding("utf8").on("data", (d: string) => {
    err += d;
    if (say) for (const line of d.split("\n")) if (line.trim()) say(line.trim());
  });
  child.stdin.on("error", () => undefined);
  child.stdin.end(input);
  const code = await new Promise<number | null>((resolve, reject) => child.on("error", reject).on("close", resolve));
  if (code !== 0) throw new EngineError(err.trim() || `lastro engine ${command} ended with ${code}`);
  return JSON.parse(out) as T;
}

/** What each script printed, in order. */
export const runTools = (scripts: ToolScript[]): Promise<string[]> => run("solve", JSON.stringify(scripts));

export interface ToolRelease {
  tool: string;
  version: string;
  url: string;
  sha256: string;
}

/** Stops with what to do when Z3, cvc5 or Lean is not on this machine: nothing is proved without them. */
export async function requireTools(): Promise<void> {
  const { message } = await run<{ message: string | null }>("tools");
  if (message) throw new EngineError(message);
}

/** Installs the ones this machine lacks, in the exact versions Lastro pins, and returns them. */
export const installTools = async (say?: (line: string) => void): Promise<ToolRelease[]> => (await run<{ installed: ToolRelease[] }>("install", "", say)).installed;
