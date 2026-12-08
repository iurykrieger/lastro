/**
 * The `.lastro/` workspace on disk (Node only): config, features and proposals.
 *
 *   .lastro/config.json                       models, subjects and the review policy
 *   .lastro/features/<id>-<slug>/feature.json                 one folder per feature: id, slug, name, description, history
 *   .lastro/features/<id>-<slug>/proofs/<proof-id>-<slug>.json one file per regression proof of that feature
 *   .lastro/proposals/<id>-<slug>.md          a proposal's prose
 *   .lastro/proposals/<id>-<slug>.json        a proposal
 *   .lastro/proposals/<id>-<slug>.receipt.md  its last receipt
 *   .lastro/proposals/<id>-<slug>.runs.jsonl  every prove run, one JSON line each (time, commit, outcomes)
 *   .lastro/proposals/<id>-<slug>.stages.jsonl  every change of stage, one JSON line each (stage, time)
 *   .lastro/llm/                              LLM handoff requests and answers
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PROPOSAL_STAGES, fileNameOf, nextId, proposalStage, readPolicy, type ProposalStage, type ProofEntry, type Proposal, type ProposalPolicy, type ProposalRun, type Feature } from "./proposal.js";
import type { Model } from "./types.js";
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
}

/** Files of the intent-artifact/v0 workspace, which proposal/v1 refuses. */
export const LEGACY_FILES = ["intents.json", "spec.json", "proof.json"];

export class WorkspaceError extends Error {}

/** A feature folder's name: `<id>-<slug>`. */
const FEATURE_DIR = /^F-\d+-[a-z0-9]+(-[a-z0-9]+)*$/;

/** A feature's feature.json: every field but its proofs, which live in proofs/, in the same order in every SDK. */
export function featureFile(u: Feature): Omit<Feature, "proofs"> {
  return {
    id: u.id,
    slug: u.slug,
    name: u.name,
    description: u.description,
    history: u.history ?? [],
    ...(u.surfaces?.length ? { surfaces: u.surfaces } : {}),
    ...(u.dependsOn?.length ? { dependsOn: u.dependsOn } : {}),
  };
}

/** A proof as its feature folder stores it: the folder names the feature, so the file does not. */
export function proofFile(pr: ProofEntry): Omit<ProofEntry, "feature"> {
  const o: Record<string, unknown> = { id: pr.id, slug: pr.slug, name: pr.name, description: pr.description };
  if (pr.intent) o.intent = pr.intent;
  Object.assign(o, { model: pr.model, subject: pr.subject, check: pr.check });
  if (pr.because?.length) o.because = pr.because;
  if (pr.replaces?.length) o.replaces = pr.replaces;
  o.status = pr.status;
  if (pr.verdict) o.verdict = pr.verdict;
  if (pr.evidence) o.evidence = pr.evidence;
  return o as Omit<ProofEntry, "feature">;
}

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

/** One line of `<id>-<slug>.stages.jsonl`: the proposal entered a stage (P-017). */
export interface StageRecord extends ProposalStage {
  /** ISO time. */
  at: string;
  /** True when it came back from a later stage (intents sent back to review). */
  back?: boolean;
}

/**
 * The stage record to append when a proposal is written: one for a new proposal and one for each change of stage,
 * none when the stage is the same. Pure, so the three SDKs keep the same log.
 */
export function stageRecord(before: Proposal | undefined, after: Proposal, at: string): StageRecord | undefined {
  const next = proposalStage(after);
  if (before) {
    const prev = proposalStage(before);
    if (prev.stage === next.stage && prev.outcome === next.outcome && prev.closed === next.closed) return undefined;
    if (PROPOSAL_STAGES.indexOf(next.stage) < PROPOSAL_STAGES.indexOf(prev.stage)) return { ...next, at, back: true };
  }
  return { ...next, at };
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
      const raw = readJson<{ models?: Record<string, Model | MachineModel>; model?: Model; subjects?: Record<string, SubjectRef>; review?: Partial<ProposalPolicy>; requiredApprovals?: number; drivers?: DriverConfig; smt?: WorkspaceConfig["smt"] }>(file("config.json"));
      const models = { ...(raw.models ?? {}) };
      if (raw.model && !models[raw.model.name]) models[raw.model.name] = raw.model; // the v0 `model` key is still read
      return { models, subjects: raw.subjects ?? {}, review: readPolicy(raw), ...(raw.drivers ? { drivers: raw.drivers } : {}), ...(raw.smt ? { smt: raw.smt } : {}) };
    },

    writeConfig(c: WorkspaceConfig) {
      writeJson(file("config.json"), c);
    },

    /** The folder of a feature: `.lastro/features/<id>-<slug>/`. */
    featureDir: (u: { id: string; slug: string }) => file("features", `${u.id}-${u.slug}`),

    /** The feature folders, in name order. Features are flat: only `<id>-<slug>/feature.json` directly under features/ counts. */
    featureDirs(): string[] {
      if (!existsSync(file("features"))) return [];
      return readdirSync(file("features"))
        .filter((d) => FEATURE_DIR.test(d) && statSync(file("features", d)).isDirectory() && existsSync(file("features", d, "feature.json")))
        .sort();
    },

    /** Every proof file of every feature, with the file it came from. A proof belongs to the feature whose folder holds it. */
    proofFiles(): { file: string; proof: ProofEntry }[] {
      return ws.featureDirs().flatMap((d) => {
        const u = readJson<{ id: string }>(file("features", d, "feature.json"));
        const dir = file("features", d, "proofs");
        const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];
        return names.map((f) => ({ file: join(dir, f), proof: { ...readJson<Omit<ProofEntry, "feature">>(join(dir, f)), feature: u.id } as ProofEntry }));
      });
    },

    /** The features, each with the proofs in its folder's proofs/. */
    features(): Feature[] {
      const files = ws.proofFiles();
      return ws.featureDirs().map((d) => {
        const u = readJson<Omit<Feature, "proofs">>(file("features", d, "feature.json"));
        return { ...u, proofs: files.filter((x) => x.proof.feature === u.id).map((x) => x.proof) } as Feature;
      });
    },

    /** Write a feature's folder: feature.json without its proofs, each proof to proofs/, and delete the proof files it no longer has. */
    writeFeature(u: Feature) {
      const { proofs } = u;
      const dir = ws.featureDir(u);
      writeJson(join(dir, "feature.json"), featureFile(u));
      const keep = new Set<string>();
      for (const pr of proofs) {
        const path = join(dir, "proofs", fileNameOf(pr));
        keep.add(path);
        writeJson(path, proofFile(pr));
      }
      const proofsDir = join(dir, "proofs");
      if (existsSync(proofsDir)) for (const f of readdirSync(proofsDir)) if (f.endsWith(".json") && !keep.has(join(proofsDir, f))) unlinkSync(join(proofsDir, f));
    },

    /** Delete a feature's whole folder, its proofs with it. */
    removeFeature(u: { id: string; slug: string }) {
      rmSync(ws.featureDir(u), { recursive: true, force: true });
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

    /** Write a proposal, and log its stage in `<id>-<slug>.stages.jsonl` when the stage changed. */
    writeProposal(p: Proposal) {
      const path = ws.proposalPath(p);
      const before = existsSync(path) ? readJson<Proposal>(path) : undefined;
      writeJson(path, p);
      const record = stageRecord(before, p, new Date().toISOString());
      if (record) appendFileSync(ws.proposalPath(p, ".stages.jsonl"), JSON.stringify(record) + "\n");
    },

    /** Every stage a proposal entered since its stages were logged, oldest first. */
    stages(p: { id: string; slug: string }): StageRecord[] {
      const path = ws.proposalPath(p, ".stages.jsonl");
      if (!existsSync(path)) return [];
      return readFileSync(path, "utf8")
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as StageRecord);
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
