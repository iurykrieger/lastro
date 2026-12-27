/**
 * The workspace on disk (Node only). What is versioned is `.lastro/config.json` and the `docs/` folder next to
 * `.lastro/` (`docs` in config.json names another); the rest of `.lastro/` is each machine's work in progress.
 *
 *   .lastro/config.json                                   subjects, the review policy, the docs folder and the language (versioned)
 *   docs/features/index.json                              the feature map: each feature, its surfaces and dependencies
 *   docs/features/<feature-slug>/F-<feature-slug>.json    a feature: id, slug, name, description, history
 *   docs/features/<feature-slug>/demonstrations/          the demonstrations of its current state
 *   docs/features/<feature-slug>/proofs/P-<proof-slug>.F-<feature-slug>.json   one file per regression proof
 *   docs/proposals/P-<proposal-slug>.md                   a proposal's prose and intents, and what it changed once applied
 *   docs/demonstrations/D-<kind>.md                       how this repository demonstrates one kind (its guide)
 *   docs/models/M-<model-name>.json                       one model per file
 *   .lastro/proposals/P-<proposal-slug>.json              a proposal's record: intents, review, proofs (local)
 *   .lastro/proposals/P-<proposal-slug>.receipt.md        its last receipt (local)
 *   .lastro/proposals/P-<proposal-slug>.runs.jsonl        every prove run, one JSON line each (local)
 *   .lastro/proposals/P-<proposal-slug>.stages.jsonl      every change of stage, one JSON line each (local)
 *   .lastro/proposals/P-<proposal-slug>.demonstrations.json  its demonstrations and the steps tried (local, demonstrate.ts)
 *   .lastro/demonstrations/setup.json                     the repository's demonstration tools and their status (local)
 *   .lastro/demonstrations/<P>/                           the files of a proposal's demonstrations (local)
 *   .lastro/docs/                                         before and after snapshots (local)
 *   (`lastro export` bundles one proposal's local files into P-<proposal-slug>.lastro-bundle.json; `lastro import` writes them back)
 *   .lastro/llm/                                          LLM handoff requests and answers (local)
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { PROPOSAL_STAGES, fileNameOf, proposalStage, readPolicy, type ProposalStage, type ProofEntry, type Proposal, type ProposalPolicy, type ProposalRun, type Feature } from "./proposal.js";
import type { Model } from "./types.js";
import { isLanguageTag, normalizeLanguage, resolveLanguage, type LanguageChoice } from "./language.js";
import { proposalMarkdown } from "./proposal-doc.js";
import type { MachineModel } from "./machine.js";
import type { DriverConfig } from "./drive.js";
import type { DemonstrationSet, DemonstrationSetup } from "./demonstrate.js";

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
  /** The versioned documentation folder, relative to the folder that holds the workspace (default "docs"). */
  docs?: string;
  /** Demonstrations (P-025): the folder of the repository's guides, relative to its root (default docs/demonstrations). */
  demonstrations?: { guides?: string };
}

/** Files of the intent-artifact/v0 workspace, which proposal/v1 refuses. */
export const LEGACY_FILES = ["intents.json", "spec.json", "proof.json"];

export class WorkspaceError extends Error {}

/** A feature folder's name: its slug. */
const FEATURE_DIR = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The lines `lastro init` puts in .gitignore: everything in the workspace but config.json stays local. */
export const GITIGNORE_LINES = (ws: string) => [`${ws}/*`, `!${ws}/config.json`];

/** A feature's F-<slug>.json: every field but its proofs (in proofs/) and its links (in the map), in the same order in every SDK. */
export function featureFile(u: Feature): Omit<Feature, "proofs" | "surfaces" | "dependsOn"> {
  return { id: u.id, slug: u.slug, name: u.name, description: u.description, history: u.history ?? [], ...(u.language ? { language: u.language } : {}) };
}

/** One feature in docs/features/index.json, the feature map. */
export interface FeatureMapEntry {
  id: string;
  slug: string;
  name: string;
  surfaces: NonNullable<Feature["surfaces"]>;
  dependsOn: string[];
}

/** The feature index (docs/features/index.json): every feature in id order with its surfaces and dependencies. */
export function featureIndex(features: Pick<Feature, "id" | "slug" | "name" | "surfaces" | "dependsOn">[]): { features: FeatureMapEntry[] } {
  return {
    features: [...features]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((u) => ({ id: u.id, slug: u.slug, name: u.name, surfaces: u.surfaces ?? [], dependsOn: u.dependsOn ?? [] })),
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
  if (pr.language) o.language = pr.language; // what it was written in, when not en-US (P-022)
  return o as Omit<ProofEntry, "feature">;
}

/** One line of `P-<slug>.runs.jsonl`: a prove run, when it happened and on which commit. */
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

/** One line of `P-<slug>.stages.jsonl`: the proposal entered a stage (P-017). */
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
    const order: string[] = ["draft", ...PROPOSAL_STAGES];
    if (order.indexOf(next.stage) < order.indexOf(prev.stage)) return { ...next, at, back: true };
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
  const root = dirname(dir);
  // The last docs folder read: a config.json caught half-written (another process saving it) keeps the one before.
  let lastDocs = "docs";
  const docsName = (): string => {
    if (!existsSync(file("config.json"))) return "docs";
    try {
      lastDocs = readJson<{ docs?: string }>(file("config.json")).docs ?? "docs";
    } catch {
      /* half-written: keep lastDocs */
    }
    return lastDocs;
  };
  /** A path inside the versioned docs folder. */
  const doc = (...parts: string[]) => join(root, docsName(), ...parts);
  const listDoc = (sub: string, re: RegExp) => (existsSync(doc(sub)) ? readdirSync(doc(sub)).filter((f) => re.test(f)).sort() : []);

  const ws = {
    dir,
    file,
    doc,
    /** The folder module paths in the config are relative to. */
    root,

    exists: () => existsSync(file("config.json")),

    /** intents.json, spec.json or proof.json from the old workspace format. */
    legacy: () => LEGACY_FILES.filter((f) => existsSync(file(f))),

    /** The models, one per file in docs/models/M-<name>.json. */
    models(): Record<string, Model | MachineModel> {
      const out: Record<string, Model | MachineModel> = {};
      for (const f of listDoc("models", /^M-.+\.json$/)) {
        const m = readJson<Model | MachineModel>(doc("models", f));
        out[m.name] = m;
      }
      return out;
    },

    config(): WorkspaceConfig {
      if (!existsSync(file("config.json"))) throw new WorkspaceError(`no workspace at ${dir}: run \`lastro init --model model.json\``);
      const raw = readJson<{ subjects?: Record<string, SubjectRef>; review?: Partial<ProposalPolicy>; requiredApprovals?: number; drivers?: DriverConfig; smt?: WorkspaceConfig["smt"]; docs?: string; demonstrations?: WorkspaceConfig["demonstrations"]; language?: string }>(file("config.json"));
      return {
        models: ws.models(),
        subjects: raw.subjects ?? {},
        review: readPolicy(raw),
        ...(raw.drivers ? { drivers: raw.drivers } : {}),
        ...(raw.smt ? { smt: raw.smt } : {}),
        ...(raw.docs ? { docs: raw.docs } : {}),
        ...(raw.demonstrations ? { demonstrations: raw.demonstrations } : {}),
        ...(typeof raw.language === "string" && raw.language ? { language: raw.language } : {}),
      };
    },

    /** Write config.json (without the models) and each model to docs/models/M-<name>.json, deleting the model files it no longer has. */
    writeConfig(c: WorkspaceConfig) {
      const { models, ...rest } = c;
      writeJson(file("config.json"), rest);
      const keep = new Set<string>();
      for (const m of Object.values(models)) {
        const f = `M-${m.name}.json`;
        keep.add(f);
        writeJson(doc("models", f), m);
      }
      for (const f of listDoc("models", /^M-.+\.json$/)) if (!keep.has(f)) unlinkSync(doc("models", f));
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
      const raw = existsSync(path) ? readJson<Record<string, unknown>>(path) : { subjects: {}, review: { approvals: 1, submitterCanApprove: true } };
      raw.language = normalizeLanguage(tag);
      writeJson(path, raw);
      return resolveLanguage(raw.language as string);
    },

    /** The folder of a feature: `docs/features/<slug>/`. */
    featureDir: (u: { slug: string }) => doc("features", u.slug),

    /** The feature folders, in name order. Features are flat: only `<slug>/F-<slug>.json` directly under features/ counts. */
    featureDirs(): string[] {
      if (!existsSync(doc("features"))) return [];
      return readdirSync(doc("features"))
        .filter((d) => FEATURE_DIR.test(d) && statSync(doc("features", d)).isDirectory() && existsSync(doc("features", d, `F-${d}.json`)))
        .sort();
    },

    /** The feature map, docs/features/index.json, by feature id. */
    map(): Map<string, FeatureMapEntry> {
      const path = doc("features", "index.json");
      const m = existsSync(path) ? readJson<{ features?: FeatureMapEntry[] }>(path) : {};
      return new Map((m.features ?? []).map((e) => [e.id, e]));
    },

    /** Every proof file of every feature, with the file it came from. A proof belongs to the feature whose folder holds it. */
    proofFiles(): { file: string; proof: ProofEntry }[] {
      return ws.featureDirs().flatMap((d) => {
        const u = readJson<{ id: string }>(doc("features", d, `F-${d}.json`));
        const pdir = doc("features", d, "proofs");
        const names = existsSync(pdir) ? readdirSync(pdir).filter((f) => f.endsWith(".json")).sort() : [];
        return names.map((f) => ({ file: join(pdir, f), proof: { ...readJson<Omit<ProofEntry, "feature">>(join(pdir, f)), feature: u.id } as ProofEntry }));
      });
    },

    /** The features, each with the proofs in its folder's proofs/ and its surfaces and dependencies from the map. */
    features(): Feature[] {
      const files = ws.proofFiles();
      const map = ws.map();
      return ws.featureDirs().map((d) => {
        const u = readJson<Omit<Feature, "proofs">>(doc("features", d, `F-${d}.json`));
        const links = map.get(u.id);
        return {
          ...u,
          ...(links?.surfaces.length ? { surfaces: links.surfaces } : {}),
          ...(links?.dependsOn.length ? { dependsOn: links.dependsOn } : {}),
          proofs: files.filter((x) => x.proof.feature === u.id).map((x) => x.proof),
        } as Feature;
      });
    },

    /** Rewrite docs/features/index.json from the features on disk. */
    writeMap() {
      writeJson(doc("features", "index.json"), featureIndex(ws.features()));
    },

    /** Write a feature's folder: F-<slug>.json, each proof to proofs/, deleting the proof files it no longer has; then the map. */
    writeFeature(u: Feature) {
      const { proofs } = u;
      const fdir = ws.featureDir(u);
      writeJson(join(fdir, `F-${u.slug}.json`), featureFile(u));
      const keep = new Set<string>();
      for (const pr of proofs) {
        const path = join(fdir, "proofs", fileNameOf(pr));
        keep.add(path);
        writeJson(path, proofFile(pr));
      }
      const proofsDir = join(fdir, "proofs");
      if (existsSync(proofsDir)) for (const f of readdirSync(proofsDir)) if (f.endsWith(".json") && !keep.has(join(proofsDir, f))) unlinkSync(join(proofsDir, f));
      const map = ws.map();
      map.set(u.id, { id: u.id, slug: u.slug, name: u.name, surfaces: u.surfaces ?? [], dependsOn: u.dependsOn ?? [] });
      writeJson(doc("features", "index.json"), featureIndex([...map.values()]));
    },

    /** Delete a feature's whole folder, its proofs and demonstrations with it, and its entry in the map. */
    removeFeature(u: { id: string; slug: string }) {
      rmSync(ws.featureDir(u), { recursive: true, force: true });
      const map = ws.map();
      map.delete(u.id);
      writeJson(doc("features", "index.json"), featureIndex([...map.values()]));
    },

    /** Replace a feature's demonstrations/ with these files (the after of the proposal that changed it). */
    writeDemonstrations(u: { slug: string }, files: string[]) {
      const ddir = join(ws.featureDir(u), "demonstrations");
      rmSync(ddir, { recursive: true, force: true });
      for (const f of files) {
        mkdirSync(ddir, { recursive: true });
        copyFileSync(f, join(ddir, f.split(/[\\/]/).pop()!));
      }
    },

    /** Start the docs folder (an empty feature map) and keep the rest of the workspace out of git: config.json stays versioned. */
    initDocs() {
      if (!existsSync(doc("features", "index.json"))) writeJson(doc("features", "index.json"), featureIndex([]));
      for (const sub of ["proposals", "models", "demonstrations"]) mkdirSync(doc(sub), { recursive: true });
      const path = join(root, ".gitignore");
      const have = existsSync(path) ? readFileSync(path, "utf8") : "";
      const lines = have.split(/\r?\n/);
      const missing = GITIGNORE_LINES(basename(dir)).filter((l) => !lines.includes(l));
      if (missing.length) writeFileSync(path, have + (have && !have.endsWith("\n") ? "\n" : "") + missing.join("\n") + "\n");
    },

    /**
     * The folder of the demonstration guides, relative to the repository root: `demonstrations.guides` in config.json,
     * else `<docs>/demonstrations` (P-025, P-026).
     */
    guidesFolder(): string {
      if (!existsSync(file("config.json"))) return `${docsName()}/demonstrations`;
      return readJson<{ demonstrations?: { guides?: string } }>(file("config.json")).demonstrations?.guides ?? `${docsName()}/demonstrations`;
    },

    /** The demonstration guides, `<guides folder>/D-<kind>.md`, by kind. */
    guides(): Record<string, string> {
      const folder = join(root, ws.guidesFolder());
      const names = existsSync(folder) ? readdirSync(folder).filter((f) => /^D-.+\.md$/.test(f)).sort() : [];
      return Object.fromEntries(names.map((f) => [f.slice(2, -3), readFileSync(join(folder, f), "utf8")]));
    },

    proposals(): Proposal[] {
      // A proposal is P-<slug>.json; P-<slug>.demonstrations.json beside it is not one.
      return listJson("proposals")
        .filter((f) => !f.endsWith(".demonstrations.json"))
        .map((f) => readJson<Proposal>(file("proposals", f)));
    },

    /** A proposal by id (`P-<slug>`) or slug; without one, the latest that is not applied or closed. */
    proposal(ref?: string): Proposal {
      const all = ws.proposals();
      if (!ref) {
        const open = all.filter((p) => p.status !== "applied" && p.status !== "closed");
        const last = open[open.length - 1];
        if (!last) throw new WorkspaceError("no open proposal: run `lastro propose <prose-file>`");
        return last;
      }
      const p = all.find((x) => x.id === ref || x.slug === ref);
      if (!p) throw new WorkspaceError(`no proposal ${ref}`);
      return p;
    },

    /** A proposal's local file (`.lastro/proposals/P-<slug><ext>`); its prose, `.md`, is the versioned `docs/proposals/P-<slug>.md`. */
    proposalPath: (p: { id: string }, ext = ".json") => (ext === ".md" ? doc("proposals", `${p.id}.md`) : file("proposals", `${p.id}${ext}`)),

    /** Write a proposal, and log its stage in `P-<slug>.stages.jsonl` when the stage changed. */
    writeProposal(p: Proposal) {
      const path = ws.proposalPath(p);
      const before = existsSync(path) ? readJson<Proposal>(path) : undefined;
      writeJson(path, p);
      const md = ws.proposalPath(p, ".md");
      mkdirSync(dirname(md), { recursive: true });
      writeFileSync(md, proposalMarkdown(p));
      const record = stageRecord(before, p, new Date().toISOString());
      if (record) appendFileSync(ws.proposalPath(p, ".stages.jsonl"), JSON.stringify(record) + "\n");
    },

    /** A proposal's local files (record, logs, receipt, snapshots), by their path inside the workspace folder. */
    proposalFiles(p: { id: string }): { path: string; bytes: Uint8Array }[] {
      const out: { path: string; bytes: Uint8Array }[] = [];
      for (const ext of [".json", ".runs.jsonl", ".stages.jsonl", ".receipt.md"]) {
        const f = ws.proposalPath(p, ext);
        if (existsSync(f)) out.push({ path: `proposals/${p.id}${ext}`, bytes: readFileSync(f) });
      }
      const walk = (rel: string) => {
        for (const name of readdirSync(file(rel)).sort()) {
          const r = `${rel}/${name}`;
          if (statSync(file(r)).isDirectory()) walk(r);
          else out.push({ path: r, bytes: readFileSync(file(r)) });
        }
      };
      if (existsSync(file("docs", p.id))) walk(`docs/${p.id}`);
      return out;
    },

    /** Replace a proposal's local files with these (paths inside the workspace folder), then regenerate its prose. */
    replaceProposalFiles(p: Proposal, files: { path: string; bytes: Uint8Array }[]) {
      for (const ext of [".json", ".runs.jsonl", ".stages.jsonl", ".receipt.md"]) rmSync(ws.proposalPath(p, ext), { force: true });
      rmSync(file("docs", p.id), { recursive: true, force: true });
      for (const f of files) {
        mkdirSync(dirname(file(f.path)), { recursive: true });
        writeFileSync(file(f.path), f.bytes);
      }
      const md = ws.proposalPath(p, ".md");
      mkdirSync(dirname(md), { recursive: true });
      writeFileSync(md, proposalMarkdown(p));
    },

    /** Every stage a proposal entered since its stages were logged, oldest first. */
    stages(p: { id: string }): StageRecord[] {
      const path = ws.proposalPath(p, ".stages.jsonl");
      if (!existsSync(path)) return [];
      return readFileSync(path, "utf8")
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as StageRecord);
    },

    /** A proposal's demonstrations (none yet: an empty set). */
    demonstrationSet(p: { id: string }): DemonstrationSet {
      const path = ws.proposalPath(p, ".demonstrations.json");
      return existsSync(path) ? readJson<DemonstrationSet>(path) : { proposal: p.id, demonstrations: [] };
    },
    writeDemonstrationSet(p: { id: string }, set: DemonstrationSet) {
      writeJson(ws.proposalPath(p, ".demonstrations.json"), set);
    },
    /** The repository's demonstration tools and their status. */
    demonstrationSetup(): DemonstrationSetup {
      const path = file("demonstrations", "setup.json");
      return existsSync(path) ? readJson<DemonstrationSetup>(path) : { tools: [] };
    },
    writeDemonstrationSetup(setup: DemonstrationSetup) {
      writeJson(file("demonstrations", "setup.json"), setup);
    },

    /** Every prove run of a proposal, oldest first. */
    runs(p: { id: string }): RunRecord[] {
      const path = ws.proposalPath(p, ".runs.jsonl");
      if (!existsSync(path)) return [];
      return readFileSync(path, "utf8")
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as RunRecord);
    },

    /** Append a prove run, stamped with the time and the git commit. Timestamps live only here, never in hashed files. */
    appendRun(p: { id: string }, run: ProposalRun): RunRecord {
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
        notRun: run.notRun ?? [],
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
