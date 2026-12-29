#!/usr/bin/env node
/**
 * `lastro`, from npm. The command line is one program, written in Rust and shipped with every SDK
 * (`crates/lastro-core/src/host/cli.rs`); this file only starts it.
 */
import { spawn, spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { programEnv, programPath } from "./tools.js";

export type Emit = (event: Record<string, unknown>) => void;

/** Runs one command and returns its exit code and the JSON it answered. With `--stream`, `emit` gets each event as it comes. */
export async function main(argv: string[], emit?: Emit): Promise<{ code: number; body: Record<string, unknown> }> {
  let program: string;
  try {
    program = programPath();
  } catch (e) {
    return { code: 2, body: { error: (e as Error).message } };
  }
  // `show` and `help` print a text for people unless they are asked for JSON.
  const child = spawn(program, argv.includes("--json") ? argv : [...argv, "--json"], { env: programEnv(), stdio: ["inherit", "pipe", "inherit"], windowsHide: true });
  const streaming = argv.includes("--stream");
  let out = "";
  let result: Record<string, unknown> | undefined;
  child.stdout.setEncoding("utf8").on("data", (d: string) => {
    out += d;
    if (!streaming) return;
    const lines = out.split("\n");
    out = lines.pop()!;
    for (const { event, ...rest } of lines.filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>)) {
      if (event === "result") result = rest;
      else emit?.({ event, ...rest });
    }
  });
  const code = await new Promise<number | null>((resolve, reject) => child.on("error", reject).on("close", resolve));
  const body = result ?? (JSON.parse(out) as Record<string, unknown>);
  if (body.status === "show" && !argv.includes("--json")) delete body.lines;
  return { code: code ?? 2, body };
}

const invoked = (() => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invoked) {
  try {
    // Where the system can, the program takes this process's place, so signals reach it.
    const { execve } = process as { execve?: (file: string, args: string[], env: NodeJS.ProcessEnv) => never };
    if (process.platform !== "win32") execve?.(programPath(), ["lastro", ...process.argv.slice(2)], programEnv());
    const { status, error } = spawnSync(programPath(), process.argv.slice(2), { env: programEnv(), stdio: "inherit", windowsHide: true });
    if (error) throw error;
    process.exitCode = status ?? 2;
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: (e as Error).message }, null, 2) + "\n");
    process.exitCode = 2;
  }
}
