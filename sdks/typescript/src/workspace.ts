/**
 * The `.lastro/` workspace on disk (Node only): config, use cases and proposals.
 *
 *   .lastro/config.json                       models, subjects, the review policy and the language
 *   .lastro/usecases/<id>-<slug>.json         one file per use case (id, slug, name, description, history)
 *   .lastro/proof/<proof-id>-<slug>.json      one file per proof of a use case, found by its `useCase`
 *   .lastro/proposals/<id>-<slug>.md          a proposal's prose
 *   .lastro/proposals/<id>-<slug>.json        a proposal
 *   .lastro/proposals/<id>-<slug>.receipt.md  its last receipt
 *   .lastro/proposals/<id>-<slug>.runs.jsonl  every prove run, one JSON line each (time, commit, outcomes)
 *   .lastro/llm/                              LLM handoff requests and answers
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileNameOf, nextId, readPolicy, type ProofEntry, type Proposal, type ProposalPolicy, type ProposalRun, type UseCase } from "./proposal.js";
import type { Model } from "./types.js";
import { isLanguageTag, normalizeLanguage, resolveLanguage, type LanguageChoice } from "./language.js";
import type { MachineModel } from "./machine.js";
import type { DriverConfig } from "./drive.js";

export interface SubjectRef {
  /** Module path, relative to the folder that holds the workspace. */
  module: string;
  /** Export name (default "default"). */
  export?: string;
}

export interface WorkspaceConfig {
  models: Record<string, Model | MachineModel>;
  subjects: Record<string, SubjectRef>;
  review: ProposalPolicy;
  /** How the application is driven through its surfaces (see drive.ts). */
  drivers?: DriverConfig;
  /** The SMT solver for spaces too large to enumerate (see solver.ts): a command reading SMT-LIB 2 on stdin. */
  smt?: { command?: string; timeoutMs?: number };
  /** The project's language as a BCP 47 tag (en-US when unset). See language.ts. */
  language?: string;
}

/** Files of the intent-artifact/v0 workspace, which proposal/v1 refuses. */
export const LEGACY_FILES = ["intents.json", "spec.json", "proof.json"];

export class WorkspaceError extends Error {}

/** One line of `<id>-<slug>.runs.jsonl`: a prove run, when it happened and on which commit. */
export interface RunRecord extends ProposalRun {
  /** 1-based, in the order the runs happened. */
  run: number;
  /** ISO time. */
  at: string;
  /** git HEAD of the workspace's repository, when there is one. */
  commit?: string;
  /** True when the tree had uncommitted changes. */
  dirty?: boolean;
}

function git(cwd: string, ...args: string[]): string | undefined {
  try {
    return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
export const writeJson = (p: string, v: unknown) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
};

export function openWorkspace(dir: string) {
  const file = (...parts: string[]) => join(dir, ...parts);
  const listJson = (sub: string) => (existsSync(file(sub)) ? readdirSync(file(sub)).filter((f) => f.endsWith(".json")).sort() : []);

  const ws = {
    dir,
    file,
    /** The folder module paths in the config are relative to. */
    root: dirname(dir),

    exists: () => existsSync(file("config.json")),

    /** intents.json, spec.json or proof.json from the old workspace format. */
    legacy: () => LEGACY_FILES.filter((f) => existsSync(file(f))),

    config(): WorkspaceConfig {
      if (!existsSync(file("config.json"))) throw new WorkspaceError(`no workspace at ${dir}: run \`lastro init --model model.json\``);
      const raw = readJson<{ models?: Record<string, Model | MachineModel>; model?: Model; subjects?: Record<string, SubjectRef>; review?: Partial<ProposalPolicy>; requiredApprovals?: number; drivers?: DriverConfig; smt?: WorkspaceConfig["smt"]; language?: string }>(file("config.json"));
      const models = { ...(raw.models ?? {}) };
      if (raw.model && !models[raw.model.name]) models[raw.model.name] = raw.model; // the v0 `model` key is still read
      return { models, subjects: raw.subjects ?? {}, review: readPolicy(raw), ...(raw.drivers ? { drivers: raw.drivers } : {}), ...(raw.smt ? { smt: raw.smt } : {}), ...(typeof raw.language === "string" && raw.language ? { language: raw.language } : {}) };
    },

    writeConfig(c: WorkspaceConfig) {
      writeJson(file("config.json"), c);
    },

    /** The project's language and what it gives (en-US when there is no workspace or no setting). */
    language(): LanguageChoice {
      if (!existsSync(file("config.json"))) return resolveLanguage();
      try {
        return resolveLanguage(ws.config().language);
      } catch {
        return resolveLanguage();
      }
    },

    /** Write the project's language to config.json, keeping every other key as it is. */
    setLanguage(tag: string): LanguageChoice {
      if (!isLanguageTag(tag)) throw new WorkspaceError(`${tag} is not a BCP 47 tag, such as en-US or pt-BR`);
      const path = file("config.json");
      const raw = existsSync(path) ? readJson<Record<string, unknown>>(path) : { models: {}, subjects: {}, review: { approvals: 1, submitterCanApprove: true } };
      raw.language = normalizeLanguage(tag);
      writeJson(path, raw);
      return resolveLanguage(raw.language as string);
    },

    /** Every proof file in .lastro/proof/, with the file it came from. */
    proofFiles(): { file: string; proof: ProofEntry }[] {
      return listJson("proof").map((f) => ({ file: file("proof", f), proof: readJson<ProofEntry>(file("proof", f)) }));
    },

    /**
     * The use cases, each with its proofs from .lastro/proof/. A use case file that still carries a `proofs` list
     * (written before proofs had their own files) is read as before; a proof file with the same id wins.
     */
    useCases(): UseCase[] {
      const files = ws.proofFiles().map((x) => x.proof);
      return listJson("usecases").map((f) => {
        const { proofs: embedded, ...u } = readJson<UseCase & { proofs?: ProofEntry[] }>(file("usecases", f));
        const own = files.filter((x) => x.useCase === u.id);
        const ids = new Set(own.map((x) => x.id));
        return { ...u, proofs: [...(embedded ?? []).filter((x) => !ids.has(x.id)), ...own] } as UseCase;
      });
    },

    /** Write a use case without its proofs, each proof to its own file, and delete the files of proofs it no longer has. */
    writeUseCase(u: UseCase) {
      const { proofs, ...rest } = u;
      writeJson(file("usecases", fileNameOf(u)), rest);
      const keep = new Set<string>();
      for (const pr of proofs) {
        const path = file("proof", fileNameOf(pr));
        keep.add(path);
        writeJson(path, pr);
      }
      for (const x of ws.proofFiles()) if (x.proof.useCase === u.id && !keep.has(x.file)) unlinkSync(x.file);
    },

    removeUseCase(u: { id: string; slug: string }) {
      const p = file("usecases", fileNameOf(u));
      if (existsSync(p)) unlinkSync(p);
      for (const x of ws.proofFiles()) if (x.proof.useCase === u.id) unlinkSync(x.file);
    },

    proposals(): Proposal[] {
      return listJson("proposals").map((f) => readJson<Proposal>(file("proposals", f)));
    },

    nextProposalId(): string {
      const ids = existsSync(file("proposals")) ? readdirSync(file("proposals")).map((f) => f.match(/^(P-\d+)-/)?.[1]).filter((x): x is string => !!x) : [];
      return nextId("P", ids);
    },

    /** A proposal by id ("P-001", "1") or slug; without one, the latest that is not applied or closed. */
    proposal(ref?: string): Proposal {
      const all = ws.proposals();
      if (!ref) {
        const open = all.filter((p) => p.status !== "applied" && p.status !== "closed");
        const last = open[open.length - 1];
        if (!last) throw new WorkspaceError("no open proposal: run `lastro propose <prose-file>`");
        return last;
      }
      const id = /^\d+$/.test(ref) ? `P-${ref.padStart(3, "0")}` : ref;
      const p = all.find((x) => x.id === id || x.slug === ref);
      if (!p) throw new WorkspaceError(`no proposal ${ref}`);
      return p;
    },

    proposalPath: (p: { id: string; slug: string }, ext = ".json") => file("proposals", `${p.id}-${p.slug}${ext}`),

    writeProposal(p: Proposal) {
      writeJson(ws.proposalPath(p), p);
    },

    /** Every prove run of a proposal, oldest first. */
    runs(p: { id: string; slug: string }): RunRecord[] {
      const path = ws.proposalPath(p, ".runs.jsonl");
      if (!existsSync(path)) return [];
      return readFileSync(path, "utf8")
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as RunRecord);
    },

    /** Append a prove run, stamped with the time and the git commit. Timestamps live only here, never in hashed files. */
    appendRun(p: { id: string; slug: string }, run: ProposalRun): RunRecord {
      const commit = git(ws.root, "rev-parse", "HEAD");
      const dirty = commit !== undefined && !!git(ws.root, "status", "--porcelain");
      const record: RunRecord = {
        run: ws.runs(p).length + 1,
        at: new Date().toISOString(),
        ...(commit ? { commit } : {}),
        ...(dirty ? { dirty: true } : {}),
        ok: run.ok,
        outcomes: run.outcomes,
        regressions: run.regressions,
        replacedStillPass: run.replacedStillPass,
        unproved: run.unproved,
        ...(run.enginesAgree !== undefined ? { enginesAgree: run.enginesAgree } : {}),
      };
      mkdirSync(dirname(ws.proposalPath(p)), { recursive: true });
      appendFileSync(ws.proposalPath(p, ".runs.jsonl"), JSON.stringify(record) + "\n");
      return record;
    },
  };
  return ws;
}

export type Workspace = ReturnType<typeof openWorkspace>;
