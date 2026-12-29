/**
 * Running the pairs of model and subject of a proof run from the CLI (Node only): several at once, each in its own
 * process, and reusing the result of a pair whose subject names its sources and in which nothing changed.
 */
import { fork, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { canonicalJson, hashOf } from "./artifact.js";
import { JOBS_ACCEPTS } from "./config.js";
import { isMachine, type MachineModel } from "./machine.js";
import type { PairResult, PairRunner, ProofPair, SubjectRow } from "./proposal.js";
import { sha256Hex } from "./sha256.js";
import { EXAMPLES_LIMIT, exampleInputs } from "./snapshots.js";
import type { ClauseVerdict, Env, Model, Subject } from "./types.js";

/** The code of one subject as a process can load it. */
export interface LoadableSubject {
  /** Absolute path. */
  module: string;
  export: string;
  /** How errors name the module. */
  label: string;
  sources?: string[];
  exclusive?: boolean;
}

/** Imports a subject's function; undefined when the module has no such function. */
export async function loadSubject(s: LoadableSubject): Promise<Subject | undefined> {
  const fn = ((await import(pathToFileURL(s.module).href)) as Record<string, unknown>)[s.export];
  return typeof fn === "function" ? (fn as Subject) : undefined;
}

/** Set in the processes that run pairs: a Lastro run inside one does not split the machine again by default. */
export const PAIR_PROCESS = "LASTRO_PAIR_PROCESS";

/** How many pairs run at once: --jobs, else proofs.jobs, else half the cores (at least 1). */
export function resolveJobs(flag: string | undefined, configured: number | undefined, cores: number = process.env[PAIR_PROCESS] ? 1 : availableParallelism()): number {
  if (flag !== undefined) {
    if (!/^[1-9]\d*$/.test(flag) || !Number.isSafeInteger(Number(flag))) throw new Error(`--jobs accepts ${JOBS_ACCEPTS}, not "${flag === "true" ? "" : flag}"`);
    return Number(flag);
  }
  return configured ?? Math.max(1, Math.floor(cores / 2));
}

/** What a pair's process receives. */
export interface PairJob {
  pair: ProofPair;
  model: Model | MachineModel;
  subject: LoadableSubject;
  smt?: { command?: string; timeoutMs?: number };
  wasm?: string;
}
export type PairReply = { ran: number } | { result: PairResult } | { error: string };

export interface PairOptions {
  jobs: number;
  models: Record<string, Model | MachineModel>;
  subjects: Record<string, LoadableSubject>;
  smt?: PairJob["smt"];
  /** The Rust prover's module, when it is there. */
  wasm?: string;
  /** Called with the number of times a pair's process ran the code since it last said. */
  onRuns?: (runs: number) => void;
  /** Where results are kept to reuse; absent, nothing is reused or kept. */
  reuse?: { file: string; root: string; fresh: boolean };
}

export function pairRunner(o: PairOptions): PairRunner {
  return {
    async run(pairs, here) {
      const store = o.reuse && reuseStore(o.reuse, o);
      const results: PairResult[] = new Array<PairResult>(pairs.length);
      const todo: number[] = [];
      pairs.forEach((p, i) => {
        const kept = store?.find(p); // also with --fresh: it notes what the pair depends on before the code runs
        if (kept && !o.reuse!.fresh) results[i] = kept;
        else todo.push(i);
      });
      const alone = todo.filter((i) => o.subjects[pairs[i]!.subject]?.exclusive);
      const shared = todo.filter((i) => !alone.includes(i));
      const jobs = Math.min(o.jobs, shared.length);
      if (jobs > 1) await inProcesses(shared, jobs, pairs, results, o);
      else for (const i of shared) results[i] = await here(pairs[i]!);
      for (const i of alone) results[i] = await here(pairs[i]!);
      store?.keep(todo.map((i) => [pairs[i]!, results[i]!]));
      return results;
    },
  };
}

async function inProcesses(queue: number[], jobs: number, pairs: ProofPair[], results: PairResult[], o: PairOptions): Promise<void> {
  const next = [...queue];
  let failed = false;
  const children: ChildProcess[] = [];
  const work = async (): Promise<void> => {
    // Its output goes to stderr: stdout belongs to the report.
    const child = fork(join(dirname(fileURLToPath(import.meta.url)), "pair-process.js"), [], {
      stdio: ["ignore", 2, 2, "ipc"],
      serialization: "advanced",
      execArgv: process.execArgv.filter((x) => !/^--(inspect|test)/.test(x)),
      env: { ...process.env, [PAIR_PROCESS]: "1" },
    });
    children.push(child);
    const left = new Promise<void>((done) => child.once("exit", () => done()));
    try {
      while (next.length && !failed) {
        const i = next.shift()!;
        const pair = pairs[i]!;
        results[i] = await new Promise<PairResult>((done, fail) => {
          const settle = (f: () => void) => {
            child.off("message", onMessage).off("exit", onExit).off("error", onError);
            f();
          };
          const onMessage = (m: PairReply) => {
            if ("ran" in m) o.onRuns?.(m.ran);
            else settle(() => ("result" in m ? done(m.result) : fail(new Error(m.error))));
          };
          const onExit = (code: number | null, signal: string | null) => settle(() => fail(new Error(`the process running ${pair.model}/${pair.subject} ended (${signal ?? `exit ${code}`}) before it answered`)));
          const onError = (e: Error) => settle(() => fail(e));
          child.on("message", onMessage).on("exit", onExit).on("error", onError);
          const job: PairJob = { pair, model: o.models[pair.model]!, subject: o.subjects[pair.subject]!, ...(o.smt ? { smt: o.smt } : {}), ...(o.wasm ? { wasm: o.wasm } : {}) };
          if (child.connected) child.send(job);
          else onExit(child.exitCode, child.signalCode);
        });
      }
    } catch (e) {
      failed = true;
      for (const c of children) c.kill();
      throw e;
    } finally {
      if (child.connected) child.disconnect();
      await left;
    }
  };
  const done = await Promise.allSettled(Array.from({ length: jobs }, work));
  const bad = done.find((x) => x.status === "rejected");
  if (bad) throw (bad as PromiseRejectedResult).reason;
}

// ---------------------------------------------------------------------------
// Reusing the pairs in which nothing changed
// ---------------------------------------------------------------------------

/** The files a pattern names, relative to root with "/", sorted: `*` and `?` stay in one folder, `**` crosses them. */
export function filesMatching(root: string, pattern: string): string[] {
  const parts = pattern.replace(/\\/g, "/").replace(/^\.\//, "").split("/").filter(Boolean);
  if (/^([A-Za-z]:|\/)/.test(pattern) || parts.includes("..")) return []; // only the repository's own files
  const seg = (s: string) => s.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*+/g, "[^/]*").replace(/\?/g, "[^/]");
  const re = new RegExp(`^${parts.map((s, i) => (s === "**" ? (i === parts.length - 1 ? ".+" : "(?:[^/]+/)*") : seg(s) + (i === parts.length - 1 ? "" : "/"))).join("")}$`);
  const fixed = parts.slice(0, -1);
  const wild = fixed.findIndex((s) => /[*?]/.test(s));
  const base = (wild < 0 ? fixed : fixed.slice(0, wild)).join("/");
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(join(root, dir))) return;
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = dir ? `${dir}/${e.name}` : e.name;
      // Installed packages and git's own files count only when the pattern names them.
      if (e.isDirectory()) {
        if ((e.name !== "node_modules" && e.name !== ".git") || parts.includes(e.name)) walk(path);
      } else if (re.test(path)) out.push(path);
    }
  };
  walk(base);
  return out.sort();
}

interface Kept {
  key: string;
  at: string;
  enginesAgree?: boolean;
  outcomes: { proof: string; verdict: ClauseVerdict; note?: string }[];
  /** The answers the example snapshots show: a reused pair does not run its code for them either. */
  rows: SubjectRow[];
}

/** The rows of a pair the snapshots read: its examples, or a state machine's steps. */
function exampleRows(p: ProofPair, model: Model | MachineModel, rows: SubjectRow[]): SubjectRow[] {
  if (isMachine(model)) return rows.length <= EXAMPLES_LIMIT ? rows : [];
  const wanted = new Set(exampleInputs(model, p.proofs.flatMap((x) => (x.check.kind === "scenario" ? [x.check.input as Env] : []))).inputs.map(canonicalJson));
  return rows.filter((r) => wanted.has(canonicalJson(r.input)));
}

/** This SDK's own build and its Rust prover: another build is another engine. */
function engineId(wasm: string | undefined): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const files = filesMatching(here, "**/*.js").map((f) => [f, sha256Hex(readFileSync(join(here, f)))]);
  return `typescript ${hashOf({ files, wasm: wasm ? sha256Hex(readFileSync(wasm)) : null })}`;
}

function reuseStore({ file, root }: { file: string; root: string }, o: PairOptions) {
  let kept: Record<string, Kept> = {};
  try {
    kept = (JSON.parse(readFileSync(file, "utf8")) as { pairs?: Record<string, Kept> }).pairs ?? {};
  } catch {
    /* no file yet, or not readable: nothing to reuse */
  }
  const hashes = new Map<string, string>();
  const listed = new Map<string, string[]>();
  let engine: string | undefined;
  const fileHash = (f: string) => hashes.get(f) ?? (hashes.set(f, sha256Hex(readFileSync(join(root, f)))), hashes.get(f)!);
  const files = (pattern: string) => listed.get(pattern) ?? (listed.set(pattern, filesMatching(root, pattern)), listed.get(pattern)!);
  const nameOf = (p: ProofPair) => `${p.model}/${p.subject}`;

  /** What the pair's result depends on; undefined when it must run: no sources, or one that names no file. */
  const keyOf = (p: ProofPair): string | undefined => {
    const s = o.subjects[p.subject];
    if (!s?.sources?.length) return undefined;
    const found = s.sources.map(files);
    if (found.some((x) => !x.length)) return undefined;
    return hashOf({
      engine: (engine ??= engineId(o.wasm)),
      smt: o.smt ?? null,
      subject: { module: s.label, export: s.export, code: existsSync(s.module) ? sha256Hex(readFileSync(s.module)) : null, sources: s.sources, exclusive: s.exclusive ?? false },
      sources: [...new Set(found.flat())].sort().map((f) => [f, fileHash(f)]),
      model: o.models[p.model],
      proofs: p.proofs.map((x) => ({ id: x.id, check: x.check })).sort((a, b) => (a.id < b.id ? -1 : 1)),
    });
  };
  // Read before the code runs: a file edited meanwhile must not be taken for the one that was proved.
  const keys = new Map<ProofPair, string | undefined>();

  return {
    find(p: ProofPair): PairResult | undefined {
      const key = keyOf(p);
      keys.set(p, key);
      const k = kept[nameOf(p)];
      if (!key || k?.key !== key) return undefined;
      return { outcomes: k.outcomes.map((x) => ({ ...x, passed: true })), ...(k.enginesAgree !== undefined ? { enginesAgree: k.enginesAgree } : {}), rows: k.rows, reusedFrom: k.at };
    },
    keep(ran: [ProofPair, PairResult][]) {
      let changed = false;
      for (const [p, r] of ran) {
        const key = keys.has(p) ? keys.get(p) : undefined;
        if (key && r.enginesAgree !== false && r.outcomes.length === p.proofs.length && r.outcomes.every((x) => x.passed))
          kept[nameOf(p)] = { key, at: new Date().toISOString(), ...(r.enginesAgree !== undefined ? { enginesAgree: r.enginesAgree } : {}), outcomes: r.outcomes.map((x) => ({ proof: x.proof, verdict: x.verdict, ...(x.note ? { note: x.note } : {}) })), rows: exampleRows(p, o.models[p.model]!, r.rows ?? []) };
        else if (kept[nameOf(p)]) delete kept[nameOf(p)];
        else continue;
        changed = true;
      }
      if (!changed) return;
      mkdirSync(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify({ lastro: "reuse/v1", pairs: kept }) + "\n");
      renameSync(tmp, file);
    },
  };
}

