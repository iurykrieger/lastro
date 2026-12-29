/**
 * The host side of the proof engine (`crates/lastro-core`, compiled to WASM).
 *
 * Every verdict is decided in Rust. The engine asks for what it cannot know, what the code answers for an input and
 * what Z3, cvc5 or Lean print for a script, and this file answers it until the engine reports. In Node the engine is read
 * from the package on first use; in a browser, call `loadEngine` once before proving.
 */
import { errorOf } from "./errors.js";
import { isSetupError, type Env } from "./types.js";

/** What `prove` and `regress` say when the engine is not there. */
export const ENGINE_MISSING =
  "the Lastro engine is missing (lastro_core.wasm): nothing was proved. In this repository, build it with `npm run wasm` (needs cargo and the wasm32-unknown-unknown target); in a browser, call loadEngine first.";

export class EngineError extends Error {}

/** A script for Z3, cvc5 or Lean. */
export interface ToolScript {
  tool: string;
  script: string;
}

/** Runs the scripts and returns everything each one printed. */
export type ToolRunner = (scripts: ToolScript[]) => Promise<string[]>;

/** The technologies the engine may ask for here: all of them in Node (see tools.ts), none in a browser. */
export const engineTools = (): string[] => (node() ? ["z3", "cvc5", "lean"] : []);

const inNode: ToolRunner = async (scripts) => (await import("./tools.js")).runTools(scripts);

interface Exports {
  memory: WebAssembly.Memory;
  lastro_alloc(len: number): number;
  lastro_free(ptr: number, len: number): void;
  lastro_handle(ptr: number, len: number): bigint;
}

interface Answer {
  need?: Env[];
  solve?: ToolScript[];
  report?: unknown;
  error?: string;
}

let engine: Exports | undefined;
let sessions = 0;

/** Loads the engine from its WASM bytes. Needed in a browser only. */
export async function loadEngine(wasm: BufferSource | WebAssembly.Module): Promise<void> {
  const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);
  engine = (await WebAssembly.instantiate(module, {})).exports as unknown as Exports;
}

const node = () => (typeof process === "undefined" ? undefined : process.getBuiltinModule);

/** The folder of this package, whether this file runs compiled (dist/src) or as it is (src). */
export function packageDir(): string {
  const builtin = node()!;
  const { dirname, basename } = builtin("node:path");
  const above = dirname(dirname(builtin("node:url").fileURLToPath(import.meta.url)));
  return basename(above) === "dist" ? dirname(above) : above;
}

/** Where Node reads the engine from: LASTRO_WASM, or the package's own copy. */
export const engineFile = (): string => process.env.LASTRO_WASM || node()!("node:path").join(packageDir(), "wasm", "lastro_core.wasm");

/** The engine, loaded; throws ENGINE_MISSING when there is none. */
export function requireEngine(): Exports {
  if (engine) return engine;
  let bytes: Uint8Array;
  try {
    bytes = node()!("node:fs").readFileSync(engineFile());
  } catch {
    throw new EngineError(ENGINE_MISSING);
  }
  return (engine = new WebAssembly.Instance(new WebAssembly.Module(bytes as BufferSource), {}).exports as unknown as Exports);
}

/** One message to the engine, and its answer. */
function sendRaw(message: string): Answer {
  const ex = requireEngine();
  const bytes = new TextEncoder().encode(message);
  const ptr = ex.lastro_alloc(bytes.length);
  new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
  const packed = ex.lastro_handle(ptr, bytes.length);
  ex.lastro_free(ptr, bytes.length);
  const outPtr = Number(packed >> 32n);
  const outLen = Number(packed & 0xffffffffn);
  const text = new TextDecoder().decode(new Uint8Array(ex.memory.buffer, outPtr, outLen).slice());
  ex.lastro_free(outPtr, outLen);
  return JSON.parse(text) as Answer;
}

/** The same, where an error means that the request itself is wrong. */
function send(message: string): Answer {
  const answer = sendRaw(message);
  if (answer.error) throw new EngineError(`lastro-core: ${answer.error}`);
  return answer;
}

/**
 * Calls one of the engine's functions (`pipeline/calls.rs`), which are what this SDK's functions do. An argument left out
 * goes as null, and a result that is null means there is none.
 */
export function call<T>(name: string, ...args: unknown[]): T {
  const answer = sendRaw(JSON.stringify({ call: name, args: args.map((a) => a ?? null) }));
  if (answer.error) throw errorOf(answer.error);
  return (answer.report ?? undefined) as T;
}

/** A question the engine answers without running anything. */
export function askEngine<T>(request: Record<string, unknown>): T {
  return send(JSON.stringify(request)).report as T;
}

/** Runs the code on the inputs, in order, and says what happened on each; stops when it cannot run on this machine. */
async function rowsFor(inputs: Env[], code: (input: Env) => unknown): Promise<string[]> {
  const rows: string[] = [];
  for (const input of inputs) {
    try {
      rows.push(JSON.stringify({ input, output: (await code({ ...input })) ?? null }));
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      rows.push(JSON.stringify({ input, [isSetupError(e) ? "setup" : "error"]: message }));
      if (isSetupError(e)) break;
    }
  }
  return rows;
}

/** Sends a request and answers what the engine asks until it reports. */
export async function runEngine<T>(request: Record<string, unknown>, code?: (input: Env) => unknown, tools: ToolRunner = inNode): Promise<T> {
  const session = ++sessions;
  let answer = send(JSON.stringify({ session, ...request }));
  while (!("report" in answer)) {
    if (answer.solve) {
      answer = send(JSON.stringify({ session, solved: await tools(answer.solve) }));
    } else {
      const rows = await rowsFor(answer.need ?? [], code!);
      answer = send(`{"session":${session},"rows":[${rows.join(",")}]}`);
    }
  }
  return answer.report as T;
}
