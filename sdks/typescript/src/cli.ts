#!/usr/bin/env node
/**
 * `lastro`: the SDK as a command line, for people and for any agent harness
 * (Claude Code, Codex, a CI job, a shell script). Every command prints one
 * JSON object on stdout and keeps its state as JSON files in `.lastro/`.
 *
 * Exit codes: 0 done/ok · 1 not ok (pending review, contradictions, failing
 * proofs) · 2 usage or error · 3 an LLM answer is needed (see "handoff").
 *
 * The two AI steps (extracting intents, deriving proofs) run on:
 *   --llm anthropic  the Anthropic API (ANTHROPIC_API_KEY, `@anthropic-ai/sdk` installed)
 *   --llm handoff    the calling agent's own model: lastro writes the request
 *                    (instructions, data, JSON Schema) to a file and exits 3;
 *                    the agent writes its JSON answer to the named path and
 *                    runs the same command again.
 * The default is anthropic when ANTHROPIC_API_KEY is set, handoff otherwise.
 *
 * `demonstrate` is no AI step of Lastro: it always hands the work to the calling agent, which builds each intent's
 * demonstrations with the repository's tools; Lastro checks and keeps what it built (see demonstrate.ts).
 */
import { findReviewer } from "./reviewer.js";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RUST_PROVER_MISSING, loadRustProver, type RustProver } from "./rust.js";
import { sha256Hex } from "./sha256.js";
import type { AskJson } from "./llm/llm.js";
import { deriveProofs, deriveFeatureProofs, extractProposal, quoteProofs, recombineAfter } from "./llm/proposal.js";
import { renderProof } from "./spec/notation.js";
import { renderProposalSummary } from "./summary.js";
import { oncePerInput, reusedOf, type ProofEntry, type ProofOutcome } from "./proposal.js";
import { loadSubject, pairRunner, resolveJobs, type LoadableSubject } from "./pairs.js";
import { isFeatureList, proveFeatures } from "./feature-proofs.js";
import { surveyProposal } from "./llm/bootstrap.js";
import { BOOTSTRAP_FEEDBACK_NOTE, isBootstrap, setupOf, suggestScopes } from "./bootstrap.js";
import { DEFAULT_MAX_COMMITS, excerptsOf, scanRepo, type ScanOptions } from "./bootstrap/scan.js";
import {
  ProposalError,
  applyProposal,
  waiveNotRun,
  blockingOf,
  approveProposal,
  baselineOf,
  carryProposalReview,
  passedProofs,
  pendingProposal,
  proposalFeedback,
  proposalStage,
  proveProposal,
  regress,
  correctProblem,
  reviewProposal,
  type Proposal,
  type ProposalRun,
  type Feature,
} from "./proposal.js";
import { hubUrl, runningHub, serveHub } from "./ui/hub.js";
import { recordChatAnswer } from "./chat.js";
import { recordDocument, shareBase, shareDocument, shareLink, shareSummaries, type Drawer } from "./share.js";
import { findBrowser, openBrowser } from "./ui/capture.js";
import { UI_IDLE_MS, UI_PORT, UI_PORTS, forgetUi, reviewAppDir, runningUi, serveReview, uiFile, uiUrl, type UiInfo } from "./ui/server.js";
import { CONFIG_FILE, ENFORCEMENT_LEVELS, initialYaml, type EnforcementLevel } from "./config.js";
import { GITIGNORE_LINES, LEGACY_FILES, WorkspaceError, openWorkspace, writeJson, type Workspace, type WorkspaceConfig } from "./workspace.js";
import { proseOf } from "./proposal-doc.js";
import { affectedBy, featureMap, renderFeatureMap, FeatureMapError } from "./features.js";
import { driveRunner, takeSnapshots } from "./evidence.js";
import { proposalFromSurfaces, SURFACES_SCHEMA, SURFACES_SYSTEM, surfacesUserPrompt, featuresWithoutSurfaces, type SurfacesOut } from "./surfaces.js";
import { copyFileSync, mkdirSync } from "node:fs";
import { affectsOf, dueOf, judgmentIntents, slugOfId, withStatus } from "./proposal.js";
import type { Env, Model, Subject } from "./types.js";
import { DEFAULT_LANGUAGE, SHIPPED_LANGUAGES, isLanguageTag, languageAsk, localizeBody, normalizeLanguage, resolveLanguage, withLanguage } from "./language.js";
import { exploreMachine, mermaidStatechart, statechart, tableStep, type MachineClause, type MachineEvent, type MachineModel } from "./machine.js";
import { commandSolver } from "./solver.js";
import { buildBundle, bundleFileName, bundleText, checkBundle, type ProposalBundle } from "./bundle.js";
import { demonstrate, demonstrationFolder, skipDemonstrations } from "./demonstrate.js";
import { draftProposal, draftSlug, isSealed, linkPullRequests, revisionOf, unapplyProposal, withRevision } from "./lifecycle.js";

class Exit extends Error {
  constructor(
    public readonly code: number,
    public readonly body: Record<string, unknown>,
  ) {
    super(String(body.error ?? body.status ?? code));
  }
}

const USAGE = `lastro <command> [options]

  init [--model <model.json>] [--subject <module.js>[#export]] [--approvals N] [--submitter-cannot-approve] [--language <tag>]
                                                write .lastro.yaml and start the workspace (or add a model to it)
  config [<key> [<value>]]                      print the configuration of .lastro.yaml, or one key, or set one:
                                                language (BCP 47: en-US, pt-BR...), review.approvals, review.submitterCanApprove,
                                                proofs.enforcement (required, warn, none)
  draft <prose-file> [--as <submitter>]         keep an idea still being discussed as a draft: its prose only, no
                                                intents and no review; again on the same file updates its prose
  propose <prose-file> [--section <heading>] [--as <submitter>] [--proposal <P>]
                                                create a proposal (or make a draft ready) and extract its intents
                                                against the features; --proposal re-extracts an existing one and
                                                keeps its review. A proposal stays open to amendments until it is
                                                sealed; amending an applied one takes its apply back first
  link <P> <url>... [--state open|merged|closed]
                                                link the pull requests that carry the proposal's work, in stack
                                                order; --state sets their state. Merged, with none open: sealed
  scan [--scope <paths>] [--max-commits N] [--since <date>]
                                                read the repository (files, tests, commits) without an LLM:
                                                its size, areas and the scopes a bootstrap can be split into
  bootstrap [--scope <paths>] [--max-commits N] [--since <date>] [--budget <chars>] [--as <name>] [--proposal <P>]
                                                for an existing repository: survey the code and its history into
                                                a bootstrap proposal of the features it implements today, to
                                                review, derive, prove against the code as it is, and apply
  bootstrap --surfaces [--as <name>]            survey how each feature without surfaces is reached (screens, routes,
                                                commands, apis) and what it depends on, into a bootstrap proposal
  map [<P>]                                     the feature map: surfaces, dependencies and dependents; with a
                                                proposal, as it would be after it, with the affected features
  snapshot <P> [before|after]                   take the before (or after) snapshots of the intents' features
  explore [<request.json>]                      explore a state machine over a recorded step table (stdin without a
                                                file), as the Rust prover does: the engines' cross-check
  status [<P>]                                  proposals with their status and stage, or one proposal's intents and pending items
  review <P> --as <name> <action> ...           approve <I..> | approve-all | amend <I> <text> [--kinds ui,logic] [--drop F-a,F-b] | reject <I> <note>
                                                answer <D> <option> | comment <I|PF|F|prose> <text> | reply <T> <text>
                                                resolve <T> | rewrite <F> <after> | recombine <F> [instructions]
                                                problem <text>: correct the problem it solves; no approval is lost
                                                after the proof run: signoff <I> [<screenshot>..] | request-changes <I> <note>
                                                accept <U> | reference <screenshot>
                                                --said "<phrase>": the reviewer answered in the chat; their exact
                                                words, which must cite the intent or the decision, or approve everything
  share <P> [--intents I-05,I-07 | --at <url>]  the proposal as one Markdown document to publish, with its images: where it is,
                                                the open decisions and every intent with its demonstrations (drawn with an
                                                installed Chrome, Edge or Chromium), its proofs and its link. --at records where it
                                                was published, to update it there. --intents gives the summary of those intents
                                                instead. LASTRO_REVIEW_URL is the review app's address outside this computer
  demonstrate <P> [--intents I-05,I-07] [--setup] [--skip I-05,..]
                                                ask the calling agent (always by handoff) to build each intent's
                                                demonstrations and each feature's global one under
                                                .lastro/demonstrations/<P>/, with the steps it tried; --intents tries
                                                those again, --setup sets the repository's tools up first, --skip
                                                marks failed ones as skipped
  derive <P>                                    derive the pending proofs of the approved intents
  derive --features [F-003,F-016]               derive proofs straight from the established features (default:
                                                every feature with no passed proof) into each feature's proofs/
  prove <P> [<module.js>] [--export name] [--stream] [--jobs <n>] [--fresh]
                                                run its proofs and every feature's proofs (regression);
                                                writes its summary (P-<slug>.summary.md), for a pull request; --jobs runs n pairs of model
                                                and subject at once (default: proofs.jobs, else half the cores), and
                                                --fresh runs every proof instead of reusing the unchanged ones that
                                                passed (apply needs a run that reused nothing)
  prove --features [<module.js>] [--export name] [--jobs <n>] [--fresh]
                                                run the features' pending proofs with every passed one; a pending
                                                proof that passes becomes a regression test
  feedback <P>                                  the last run's failures, as a brief for whoever writes the code
  derive --quotes                               link every established proof with no quotes to the words it checks
                                                (only the quotes change; checks and verdicts stay)
  show <proof-id> [--json]                      print one proof in the readable notation (from a proposal or
                                                from a feature's proofs/); --json adds each line's quote
  waive <proof> --reason <text> [--as <name>] [--proposal <P>]
                                                waive a regression that could not run on this machine (not-run in
                                                the last run), so apply can go through; --as defaults to whoami
  export [<P>] [--out <file>]                   bundle the proposal's local files (record, runs, stages, summary,
                                                snapshots) into one self-checking P-<slug>.lastro-bundle.json
  import <bundle> [--force]                     check a bundle (hashes, paths, approval, baseline) and write the
                                                proposal here; --force replaces a different local copy
  apply <P>                                     sync .lastro/features/ and write the proofs into each feature's proofs/
  regress [<module.js>] [--export name] [--jobs <n>] [--fresh]
                                                run every feature's passed proofs alone
  whoami                                        the reviewer Lastro would use on this machine: name, avatar and source
                                                (env, claude, codex, git or none), as JSON
  ui [<P>] [--port N]                           serve the review UI on 127.0.0.1 (first free port from 5175, or
                                                the running one: .lastro/plugin/ui.json) and print the proposal's
                                                page as { url, pid }; it stops after 30 minutes without a request.
                                                When the repository's persistent server answers on 5170, it prints
                                                the page there instead ({ url, pid, hub: true })
  ui --hub [--port N]                           the repository's persistent server, in the foreground: 127.0.0.1:5170,
                                                every git worktree with a .lastro/ at /w/<folder>/, never idles

  <P> is a proposal id (P-001, or 1) or slug; without it, the latest open proposal.
  --dir <path>          workspace (default .lastro)
  --llm anthropic|handoff
  --help, -h            print this usage (or one command's) and exit 0; changes nothing`;

/**
 * The usage `--help` prints: the whole of it without a command; for one, every entry of that command and the general
 * options (the lines after the last blank one); undefined for a command the usage does not list.
 */
export function usageFor(usage: string, cmd?: string): string | undefined {
  if (!cmd) return usage;
  const lines = usage.split("\n");
  const end = lines.lastIndexOf("");
  const entries: string[] = [];
  let mine = false;
  for (const l of lines.slice(0, end)) {
    if (/^ {2}[a-z]/.test(l)) mine = l === `  ${cmd}` || l.startsWith(`  ${cmd} `);
    else if (!l.startsWith("   ")) mine = false;
    if (mine) entries.push(l);
  }
  return entries.length ? [...entries, ...lines.slice(end)].join("\n") : undefined;
}

/** `--help` or `-h` anywhere: the usage, before anything reads or writes the workspace. */
function help(argv: string[]): { code: number; body: Record<string, unknown> } | undefined {
  if (!argv.includes("--help") && !argv.includes("-h")) return undefined;
  const cmd = parse(argv.filter((a) => a !== "-h"))._[0];
  const usage = usageFor(USAGE, cmd);
  if (usage === undefined) return { code: 2, body: { error: `unknown command ${cmd}`, usage: USAGE } };
  return { code: 0, body: { status: "help", usage, ...(cmd ? { command: cmd } : {}) } };
}

interface Args {
  _: string[];
  flags: Record<string, string>;
}

/** Flags that never take a value. */
const BOOLEAN_FLAGS = new Set(["help", "stream", "fresh", "force", "submitter-cannot-approve", "quotes", "json", "surfaces", "serve", "hub"]);

function parse(argv: string[]): Args {
  const out: Args = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--") || BOOLEAN_FLAGS.has(k)) out.flags[k] = "true";
      else {
        out.flags[k] = v;
        i++;
      }
    } else out._.push(a);
  }
  return out;
}

const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

/** handoff: a deterministic request file per question; the answer file next to it. */
function handoffAsk(dir: string): AskJson {
  return async (req) => {
    const id = `${req.step}-${sha256Hex(JSON.stringify(req)).slice(0, 12)}`;
    const answer = join(dir, "llm", `${id}.answer.json`);
    if (existsSync(answer)) return readJson<unknown>(answer);
    const request = join(dir, "llm", `${id}.request.json`);
    writeJson(request, {
      instructions: `Act as the system described in "system". Read "user". Write ONLY a JSON value matching "schema" to ${answer}, then run the same lastro command again.`,
      ...req,
    });
    throw new Exit(3, { status: "needs-llm", step: req.step, request, answer });
  };
}

async function anthropicAsk(): Promise<AskJson> {
  try {
    const { claudeAsk } = await import("./llm/claude.js");
    return claudeAsk();
  } catch (e) {
    throw new Exit(2, { error: `--llm anthropic needs @anthropic-ai/sdk installed: ${(e as Error).message}` });
  }
}

async function pickAsk(args: Args, dir: string): Promise<AskJson> {
  const mode = args.flags.llm ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "handoff");
  // Every AI step writes in the project's language (P-013): the system prompt names it.
  const language = openWorkspace(dir).language().ai;
  if (mode === "anthropic") return languageAsk(await anthropicAsk(), language);
  if (mode === "handoff") return languageAsk(handoffAsk(dir), language);
  throw new Exit(2, { error: `unknown --llm ${mode}` });
}

/** The WASM prover (LASTRO_WASM overrides its path), or the warning that it is not built. */
async function rustProver(): Promise<{ rust?: RustProver; wasm?: string; warnings?: string[] }> {
  const wasm = process.env.LASTRO_WASM || join(dirname(fileURLToPath(import.meta.url)), "..", "..", "wasm", "lastro_core.wasm");
  if (!existsSync(wasm)) return { warnings: [RUST_PROVER_MISSING] };
  return { rust: await loadRustProver(readFileSync(wasm)), wasm };
}

/** The body of the Markdown section whose heading is `title`, up to the next heading of the same or a higher level. */
export function section(markdown: string, title: string): string {
  const lines = markdown.split("\n");
  const norm = (s: string) => s.trim().toLowerCase();
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && norm(l.replace(/^#+/, "")) === norm(title));
  if (start < 0) throw new Exit(2, { error: `no section "${title}"` });
  const level = lines[start]!.match(/^#+/)![0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i]!.match(/^(#{1,6})\s/);
    if (m && m[1]!.length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join("\n");
}

/** Feature proofs that are not regression tests yet, when there are any. */
function pendingFeatureProofs(features: Feature[]) {
  const all = features.flatMap((u) => u.proofs);
  const pending = all.filter((x) => x.status === "pending").map((x) => x.id);
  const failed = all.filter((x) => x.status === "failed").map((x) => x.id);
  return { ...(pending.length ? { pendingProofs: pending } : {}), ...(failed.length ? { failedProofs: failed } : {}) };
}

/** One proposal as the CLI prints it: what a reviewer needs, nothing more. */
export function summary(p: Proposal, features: Feature[]) {
  const proofs = features.flatMap((u) => u.proofs);
  const pending = pendingProposal(p);
  return {
    proposal: { id: p.id, slug: p.slug, name: p.name, status: p.status, stage: proposalStage(p), submittedBy: p.submittedBy, policy: p.policy, approved: !!p.hash },
    features: p.features.map((c) => ({ feature: c.feature, slug: c.slug, change: c.change, name: c.name, ...(c.renamedFrom ? { renamedFrom: c.renamedFrom } : {}), ...(c.stale ? { stale: true } : {}), intents: c.intents })),
    intents: p.intents.map((i) => ({
      id: i.id,
      change: i.change,
      feature: i.feature,
      ...(i.also ? { also: i.also.map((a) => ({ change: a.change, feature: a.feature })) } : {}),
      status: i.status,
      approvals: i.approvals,
      name: i.name,
      description: i.description,
      provability: i.provability,
      replaces: affectsOf(i).flatMap((a) => a.replaces).map((r) => ({ ...r, description: proofs.find((x) => x.id === r.proof)?.description ?? null })),
      ...(i.grounds ? { grounds: i.grounds } : {}),
      ...(i.previous ? { previous: i.previous } : {}),
      ...(i.views?.length ? { views: i.views.map((v) => ({ kind: v.kind, title: v.title })) } : {}),
    })),
    decisions: p.decisions.map((d) => ({ id: d.id, origin: d.origin, question: d.question, options: d.options.map((o) => o.label), chosen: d.chosen ?? null, recommended: d.recommended })),
    threads: p.threads.filter((t) => !t.resolved).map((t) => ({ id: t.id, on: t.on, by: t.by, comments: t.comments })),
    supersedes: p.supersedes,
    proofs: p.proofs.map((x) => ({ id: x.id, intent: x.intent, feature: x.feature, kind: x.check.kind, description: x.description, status: x.status, ...(x.replaces ? { replaces: x.replaces } : {}) })),
    pending,
    ready: p.status !== "draft" && pending.length === 0,
    revision: revisionOf(p),
    ...(p.revisions?.length ? { lastRevision: { added: p.revisions.at(-1)!.added, changed: p.revisions.at(-1)!.changed, removed: p.revisions.at(-1)!.removed } } : {}),
    pullRequests: p.pullRequests ?? [],
    sealed: isSealed(p),
    ...evidenceOf(p),
  };
}

/** A proposal's demonstrations as the CLI prints them. */
function demoSummary(set: { demonstrations: { intent: string; feature: string; kind: string; status: string; stale?: boolean }[] }) {
  return { demonstrations: set.demonstrations.map((d) => ({ intent: d.intent || null, feature: d.feature, kind: d.kind, status: d.status, ...(d.stale ? { stale: true } : {}) })) };
}

/** After a proof run: the snapshots taken, the sign-offs still due and the unexpected changes to accept. */
function evidenceOf(p: Proposal) {
  if (!p.snapshots?.length && !p.lastRun) return {};
  const due = dueOf(p);
  return {
    evidence: {
      snapshots: (p.snapshots ?? []).map((x) => x.path),
      signoffsDue: due.signoffs,
      unexpected: (p.unexpected ?? []).map((u) => ({ id: u.id, intent: u.intent, input: u.input, before: u.before ?? null, after: u.after ?? null, acceptedBy: u.acceptedBy })),
      changesRequested: due.changesRequested,
      judgment: judgmentIntents(p),
    },
  };
}

function runBody(run: ProposalRun) {
  return {
    ok: run.ok,
    enginesAgree: run.enginesAgree ?? null,
    failures: run.outcomes.filter((x) => x.role !== "superseded" && !x.passed && x.verdict !== "not-run"),
    notRun: run.outcomes.filter((x) => x.role !== "superseded" && x.verdict === "not-run"),
    regressions: run.regressions,
    replacedStillPass: run.replacedStillPass,
    unproved: run.unproved,
    ...reusedBody(run.outcomes),
  };
}

/** The results reused from earlier runs, when there are any: each proof with the date of the run it comes from. */
const reusedBody = (outcomes: ProofOutcome[]) => (reusedOf(outcomes).length ? { reused: reusedOf(outcomes) } : {});

/**
 * `prove --stream`: one compact JSON object per line, in this order, the same in every Lastro CLI:
 *   {"event":"start","proposal":..,"proofs":[ids]}
 *   {"event":"progress","runs":n}                       every 100 runs of the code under proof
 *   {"event":"proof","proof":..,"role":..,"verdict":..,"passed":bool[,"counterexample":{input,output}]}
 *   {"event":"crosscheck","enginesAgree":bool}          when the Rust prover ran
 *   {"event":"result", ...the body prove prints without --stream}
 */
export const STREAM_PROGRESS_EVERY = 100;

export type Emit = (event: Record<string, unknown>) => void;

/** Scan options from the command line. --scope takes comma-separated paths. */
function scanOptions(args: Args): ScanOptions {
  return {
    ...(args.flags.scope ? { scope: args.flags.scope.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
    maxCommits: args.flags["max-commits"] !== undefined ? Math.max(0, Number(args.flags["max-commits"])) : DEFAULT_MAX_COMMITS,
    ...(args.flags.since ? { since: args.flags.since } : {}),
  };
}

/** The config, or an empty one for a repository that has none yet (bootstrap starts there). */
function configOrEmpty(ws: Workspace): WorkspaceConfig {
  return ws.exists() ? ws.config() : { models: ws.models(), subjects: ws.subjects(), review: { approvals: 1, submitterCanApprove: true }, enforcement: "required" };
}

/** A run's exit code: 1 when a proof failed under `required`, else 0. The verdicts (`ok`) never change. */
const exitFor = (ok: boolean, level: EnforcementLevel) => (ok || level !== "required" ? 0 : 1);

/** The config with the models and subjects a proposal brings (a bootstrap's reviewed setup). */
function withSetup(cfg: WorkspaceConfig, p: Proposal): WorkspaceConfig {
  return { ...cfg, ...setupOf(p, cfg) };
}

/** The code under proof, by subject name: the config's subjects, or one module given on the command line. */
function loadableSubjects(ws: Workspace, cfg: WorkspaceConfig, args: Args, module: string | undefined): Record<string, LoadableSubject> {
  const names = Object.keys(cfg.subjects);
  if (module) {
    if (names.length > 1) throw new Exit(2, { error: `the workspace declares ${names.length} subjects (${names.join(", ")}); a module on the command line needs exactly one` });
    const { sources, exclusive } = cfg.subjects[names[0] ?? ""] ?? {};
    return { [names[0] ?? Object.keys(cfg.models)[0] ?? "default"]: { module: resolve(module), export: args.flags.export ?? "default", label: module, ...(sources ? { sources } : {}), ...(exclusive ? { exclusive } : {}) } };
  }
  const out: Record<string, LoadableSubject> = {};
  for (const [n, ref] of Object.entries(cfg.subjects)) out[n] = { module: resolve(ws.root, ref.module), export: ref.export ?? "default", label: ref.module, ...(ref.sources ? { sources: ref.sources } : {}), ...(ref.exclusive ? { exclusive: true } : {}) };
  if (!names.length) throw new Exit(2, { error: "no subject: pass the module under proof, or declare subjects in docs/subjects (lastro init --subject)" });
  return out;
}

async function loadSubjects(ws: Workspace, cfg: WorkspaceConfig, args: Args, module: string | undefined): Promise<Record<string, Subject>> {
  const out: Record<string, Subject> = {};
  for (const [n, s] of Object.entries(loadableSubjects(ws, cfg, args, module))) {
    const fn = await loadSubject(s);
    if (!fn) throw new Exit(2, { error: `${s.label} has no function export "${s.export}"` });
    out[n] = fn;
  }
  return out;
}

/** What prove and regress run with: the code, once per input; the pairs, --jobs at a time; the unchanged ones reused unless --fresh. */
async function runOptions(ws: Workspace, cfg: WorkspaceConfig, args: Args, module: string | undefined, stream?: Emit) {
  const jobs = resolveJobs(args.flags.jobs, cfg.jobs);
  const progress = progressOf(stream);
  const subjects = Object.fromEntries(Object.entries(await loadSubjects(ws, cfg, args, module)).map(([k, fn]) => [k, oncePerInput(stream ? (input) => (progress(1), fn(input)) : fn)]));
  const { rust, wasm, warnings } = await rustProver();
  const pairs = pairRunner({ jobs, models: cfg.models, subjects: loadableSubjects(ws, cfg, args, module), onRuns: progress, reuse: { file: ws.file("reuse.json"), root: ws.root, fresh: args.flags.fresh === "true" }, ...(cfg.smt ? { smt: cfg.smt } : {}), ...(wasm ? { wasm } : {}) });
  return { warnings, options: { subjects, models: cfg.models, pairs, ...(rust ? { rust } : {}), ...(cfg.smt ? { smt: commandSolver(cfg.smt.command, cfg.smt.timeoutMs) } : {}) } };
}

/** Counts the runs of the code under proof and says so every STREAM_PROGRESS_EVERY of them. */
function progressOf(stream: Emit | undefined): (n: number) => void {
  let runs = 0;
  return (n) => {
    const said = Math.floor(runs / STREAM_PROGRESS_EVERY);
    runs += n;
    for (let i = said + 1; i <= Math.floor(runs / STREAM_PROGRESS_EVERY); i++) stream?.({ event: "progress", runs: i * STREAM_PROGRESS_EVERY });
  };
}

/** The implementer's brief; for a bootstrap, a reminder that the code is the reference. */
/** `lastro ui --serve`: the server itself, in the foreground, until it has gone UI_IDLE_MS (or --idle ms) without a request. */
async function serveUi(dir: string, args: Args): Promise<{ code: number; body: Record<string, unknown> }> {
  let stopped!: () => void;
  const done = new Promise<void>((ok) => (stopped = ok));
  const idleMs = args.flags.idle !== undefined ? Number(args.flags.idle) : process.env.LASTRO_UI_IDLE_MS ? Number(process.env.LASTRO_UI_IDLE_MS) : UI_IDLE_MS;
  let s: Awaited<ReturnType<typeof serveReview>>;
  try {
    s = await serveReview({ dir, idleMs, onIdle: stopped, ...(args.flags.port ? { port: Number(args.flags.port) } : {}) });
  } catch (e) {
    throw new Exit(2, { error: `the review UI cannot start: ${(e as Error).message}` });
  }
  const info: UiInfo = { url: s.url(), port: s.port, pid: process.pid, dir, startedAt: new Date().toISOString() };
  writeJson(uiFile(dir), info);
  const stop = () => void s.close().then(stopped);
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  await done;
  forgetUi(dir, process.pid);
  return { code: 0, body: { status: "stopped", port: s.port } };
}

/** `lastro ui --hub`: the repository's persistent server, in the foreground, until stopped (it never stops by itself). */
async function serveHubUi(root: string, args: Args): Promise<{ code: number; body: Record<string, unknown> }> {
  let s: Awaited<ReturnType<typeof serveHub>>;
  try {
    s = await serveHub({ root, ...(args.flags.port ? { port: Number(args.flags.port) } : {}) });
  } catch (e) {
    throw new Exit(2, { error: `the review UI cannot start: ${(e as Error).message}` });
  }
  process.stderr.write(`${JSON.stringify({ status: "hub", url: `http://127.0.0.1:${s.port}/`, port: s.port, pid: process.pid })}\n`);
  await new Promise<void>((ok) => {
    const stop = () => void s.close().then(ok);
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  });
  return { code: 0, body: { status: "stopped", port: s.port } };
}

const healthy = async (info: UiInfo, dir: string) => {
  try {
    const r = await fetch(`http://127.0.0.1:${info.port}/api/health`, { signal: AbortSignal.timeout(2000) });
    return r.ok && ((await r.json()) as { dir?: string }).dir === dir;
  } catch {
    return false;
  }
};

/** The workspace's review UI: the running server (ui.json) when it answers, else a new one started in the background. */
/** Draws with the installed browser: the review app draws its own images, from a server of this run that ends with it. */
async function drawer(exe: string, dir: string, proposal: string): Promise<Drawer> {
  const app = await serveReview({ dir, idleMs: 0 });
  // A server left open would keep this command running.
  const browser = await openBrowser(exe).catch(async (e) => {
    await app.close();
    throw e;
  });
  return {
    draw: (n, out, side) => browser.shot(`http://127.0.0.1:${app.port}/#/share/${encodeURIComponent(proposal)}/${n}${side ? `/${side}` : ""}`, out),
    async close() {
      await browser.close();
      await app.close();
    },
  };
}

async function startUi(dir: string, args: Args): Promise<{ port: number; pid: number; reused: boolean }> {
  const running = runningUi(dir);
  if (running && (await healthy(running, dir))) return { port: running.port, pid: running.pid, reused: true };
  if (!existsSync(join(reviewAppDir(), "index.html")))
    throw new Exit(2, { error: `the review UI cannot start: the review app is not built in ${reviewAppDir()} (npm run build:ui -w @lastro/review)` });
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "ui", "--serve", "--dir", dir, ...(args.flags.port ? ["--port", args.flags.port] : []), ...(args.flags.idle ? ["--idle", args.flags.idle] : [])], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  let exited: number | null = null;
  child.on("exit", (code) => (exited = code ?? 1));
  child.unref();
  for (let waited = 0; waited < 15_000; waited += 100) {
    await new Promise((ok) => setTimeout(ok, 100));
    if (exited !== null) break;
    const info = runningUi(dir);
    if (info && info.pid === child.pid && (await healthy(info, dir))) return { port: info.port, pid: info.pid, reused: false };
  }
  if (exited === null) child.kill();
  throw new Exit(2, { error: args.flags.port ? `the review UI cannot start on port ${args.flags.port}` : `the review UI cannot start: no free port from ${UI_PORT} to ${UI_PORT + UI_PORTS - 1}, or the server failed` });
}

function feedbackOf(p: Proposal, features: Feature[]): string {
  const text = proposalFeedback(p, features);
  return isBootstrap(p) && p.lastRun && !p.lastRun.ok ? `${BOOTSTRAP_FEEDBACK_NOTE}\n\n${text}` : text;
}

/**
 * Take one side's snapshots. At extraction and at the proof run they are taken whenever the workspace has models or
 * drivers; a failure to take them never fails the command (the proposal records what was taken). `strict` reports it.
 */
async function snapshotSide(ws: Workspace, cfg: WorkspaceConfig, args: Args, p: Proposal, features: Feature[], side: "before" | "after", strict = false, loaded?: Record<string, Subject>): Promise<Proposal> {
  if (!strict && !cfg.drivers && !Object.keys(cfg.subjects).length) return p;
  try {
    const subjects = loaded ?? (Object.keys(cfg.subjects).length ? await loadSubjects(ws, cfg, args, undefined) : {});
    return withStatus(await takeSnapshots(p, side, { ws, models: cfg.models, subjects, ...(cfg.drivers ? { drivers: cfg.drivers } : {}), features }));
  } catch (e) {
    if (strict) throw e;
    return p;
  }
}

/** Keep the summary true after a review action: written again, only when `prove` already wrote it. */
function refreshSummary(ws: Workspace, p: Proposal, features: Feature[]) {
  if (existsSync(ws.proposalPath(p, ".summary.md"))) writeSummary(ws, p, features);
}

function writeSummary(ws: Workspace, p: Proposal, features: Feature[]): string {
  const path = ws.proposalPath(p, ".summary.md");
  writeFileSync(path, renderProposalSummary(p, features, ws.language().language));
  return path;
}

/**
 * Run one command. The human-readable fields of the answer (error, note, warnings, pending) come in the project's
 * language; everything else (statuses, ids, keys) is the same in every language. A language Lastro does not ship
 * adds a warning saying its texts fell back to en-US.
 */
export async function main(argv: string[], emit?: Emit): Promise<{ code: number; body: Record<string, unknown> }> {
  const asked = help(argv);
  if (asked) return asked;
  const { code, body } = await run(argv, emit);
  const ws = openWorkspace(resolve(parse(argv).flags.dir ?? ".lastro"));
  const lang = ws.language();
  // Each unknown key of .lastro.yaml, then the language fallback, join the answer's warnings.
  const extra = [...ws.configWarnings(), ...(lang.warning ? [lang.warning] : [])];
  const warned = extra.length ? { ...body, warnings: [...(Array.isArray(body.warnings) ? (body.warnings as unknown[]) : []), ...extra] } : body;
  return { code, body: localizeBody(lang.texts, warned) };
}

async function run(argv: string[], emit?: Emit): Promise<{ code: number; body: Record<string, unknown> }> {
  const args = parse(argv);
  const [cmd, ...rest] = args._;
  const ws = openWorkspace(resolve(args.flags.dir ?? ".lastro"));

  try {
    if (cmd && cmd !== "init" && ws.legacy().length)
      throw new Exit(2, {
        error: `${ws.dir} holds ${ws.legacy().join(", ")} from the old workspace format, which this version does not read. Delete them and run \`lastro propose <prose-file>\` again.`,
        legacy: ws.legacy(),
      });
    // A .lastro.yaml that is not valid stops every command (exit 2), naming the key and what it accepts.
    ws.project();
    if (["plan", "spec"].includes(cmd ?? "")) throw new Exit(2, { error: `\`lastro ${cmd}\` was replaced: use \`lastro propose\`, \`lastro review\` and \`lastro derive\``, usage: USAGE });

    switch (cmd) {
      case "init": {
        // Without --model the workspace starts empty: proposals can be written and reviewed, and a bootstrap brings models later.
        const model = args.flags.model ? readJson<Model>(resolve(args.flags.model)) : undefined;
        if (args.flags.subject && !model) throw new Exit(2, { error: "--subject needs --model <model.json>" });
        const cfg: WorkspaceConfig = configOrEmpty(ws);
        if (model) cfg.models[model.name] = model;
        if (args.flags.subject && model) {
          const [module, exp] = args.flags.subject.split("#");
          const name = args.flags["subject-name"] ?? model.name;
          const { sources, exclusive } = cfg.subjects[name] ?? {};
          cfg.subjects[name] = { module: module!, ...(exp ? { export: exp } : {}), ...(sources ? { sources } : {}), ...(exclusive !== undefined ? { exclusive } : {}) };
        }
        let language: string | undefined;
        if (args.flags.language !== undefined) {
          if (!isLanguageTag(args.flags.language)) throw new Exit(2, { error: args.flags.language === "true" ? "language needs a BCP 47 tag, such as en-US or pt-BR" : `${args.flags.language} is not a BCP 47 tag, such as en-US or pt-BR` });
          language = normalizeLanguage(args.flags.language);
        }
        const approvals = args.flags.approvals ? Math.max(1, Number(args.flags.approvals)) : undefined;
        // A new project gets its .lastro.yaml with the language, the review policy and the enforcement level written;
        // in one that has it, init changes only the keys asked for.
        if (!ws.exists()) ws.writeYaml(initialYaml({ language: language ?? DEFAULT_LANGUAGE, approvals: approvals ?? 1, submitterCanApprove: !args.flags["submitter-cannot-approve"] }));
        else {
          if (language) ws.setConfigKey(["language"], language);
          if (approvals) ws.setConfigKey(["review", "approvals"], approvals);
          if (args.flags["submitter-cannot-approve"]) ws.setConfigKey(["review", "submitterCanApprove"], false);
        }
        ws.writeConfig(cfg);
        ws.initDocs();
        const after = ws.config();
        return { code: 0, body: { status: "initialized", dir: ws.dir, config: ws.configPath, docs: ws.doc(), models: Object.keys(after.models), subjects: Object.keys(after.subjects), review: after.review, enforcement: after.enforcement, language: resolveLanguage(after.language).language } };
      }
      case "config": {
        // lastro config [<key> [<value>]]: print the configuration, or one key, or change one key of .lastro.yaml.
        if (!ws.exists()) throw new Exit(2, { error: `no workspace at ${ws.root}: run \`lastro init\` first` });
        const [key, value] = rest;
        if (key === undefined) {
          const c = ws.config();
          return { code: 0, body: { status: "config", file: ws.configPath, language: resolveLanguage(c.language).language, review: c.review, proofs: { enforcement: c.enforcement }, docs: c.docs ?? "docs", demonstrations: { guides: ws.guidesFolder() }, ...(c.plugin ? { plugin: c.plugin } : {}) } };
        }
        if (key === "language") {
          const lang = value === undefined ? ws.language() : ws.setLanguage(value);
          return { code: 0, body: { status: value === undefined ? "config" : "configured", language: lang.language, texts: lang.texts, shipped: [...SHIPPED_LANGUAGES] } };
        }
        const settable: Record<string, [[string, string], (v: string) => string | number | boolean | undefined, string]> = {
          "review.approvals": [["review", "approvals"], (v) => (/^-?\d+$/.test(v) ? Math.max(1, Number(v)) : undefined), "a whole number"],
          "review.submitterCanApprove": [["review", "submitterCanApprove"], (v) => (v === "true" ? true : v === "false" ? false : undefined), "true or false"],
          "proofs.enforcement": [["proofs", "enforcement"], (v) => ((ENFORCEMENT_LEVELS as readonly string[]).includes(v) ? v : undefined), ENFORCEMENT_LEVELS.join(", ")],
        };
        const s = settable[key];
        if (!s) throw new Exit(2, { error: `unknown config key ${key}: use language, ${Object.keys(settable).join(", ")}`, usage: USAGE });
        const [path, read, accepts] = s;
        const c = ws.config();
        const current = path[0] === "review" ? c.review[path[1] as "approvals" | "submitterCanApprove"] : c.enforcement;
        if (value === undefined) return { code: 0, body: { status: "config", key, value: current } };
        const v = read(value);
        if (v === undefined) throw new Exit(2, { error: `${CONFIG_FILE}: ${key} accepts ${accepts}, not "${value}"` });
        ws.setConfigKey(path, v);
        return { code: 0, body: { status: "configured", key, value: v } };
      }
      case "propose": {
        const cfg = ws.config();
        if (!rest[0]) throw new Exit(2, { error: "propose needs a prose file" });
        const text = readFileSync(resolve(rest[0]), "utf8");
        const prose = proseOf(args.flags.section ? section(text, args.flags.section) : text);
        const features = ws.features();
        // A prose file in docs/proposals/ named P-<slug>.md names its proposal: re-extract it if it exists.
        const proseFile = resolve(rest[0]);
        const named = dirname(proseFile) === ws.doc("proposals") ? basename(proseFile).match(/^(P-[a-z0-9]+(?:-[a-z0-9]+)*)\.md$/) : null;
        const existing = named ? ws.proposals().find((p) => p.id === named[1]) : undefined;
        let previous = args.flags.proposal ? ws.proposal(args.flags.proposal) : existing;
        const id = previous?.id ?? named?.[1];
        const submittedBy = args.flags.as ?? previous?.submittedBy ?? process.env.LASTRO_USER ?? "submitter";
        const warnings: string[] = [];
        if (previous && isSealed(previous)) throw new Exit(1, { status: "sealed", error: `${previous.id} is sealed: its pull requests are merged. Write the next change as a new proposal`, pullRequests: previous.pullRequests });
        if (previous?.status === "closed") throw new Exit(1, { status: "closed", error: `${previous.id} is closed: write the next change as a new proposal` });
        // Amending an applied proposal: its apply is taken back first, so it is read against the features it changed.
        let takenBack: { written: string[]; removed: string[] } | undefined;
        if (previous?.status === "applied") {
          const back = unapplyProposal(previous, features);
          for (const fid of back.removed) {
            const u = features.find((x) => x.id === fid);
            if (u) ws.removeFeature(u);
          }
          for (const fid of back.written) ws.writeFeature(back.features.find((u) => u.id === fid)!);
          features.splice(0, features.length, ...back.features);
          takenBack = { written: back.written, removed: back.removed };
          // Written at once: if the extraction waits for an answer, the next run finds it taken back already.
          ws.writeProposal(back.proposal);
          previous = back.proposal;
        }
        // Extracting a draft is its first review: nothing of the draft is carried, its id and slug stay.
        const carried = previous?.status === "draft" ? undefined : previous;
        let p = await extractProposal(await pickAsk(args, ws.dir), { ...(id ? { id } : {}), prose, submittedBy, features, policy: cfg.review, previous: carried, models: cfg.models, warnings });
        if (!previous && ws.proposals().some((x) => x.id === p.id)) throw new Exit(2, { error: `${p.id} already exists: a proposal's slug is unique; re-extract it with --proposal ${p.id} or name this one differently` });
        if (carried) p = carryProposalReview(carried, p);
        // Every review carried over and nothing waits: the reviewer's approval stands, bound to the current features.
        if (carried && !pendingProposal(p).length && !p.hash) p = approveProposal(p, features);
        if (previous) p.slug = previous.slug; // slugs are stable
        if (previous?.document) p.document = { ...previous.document };
        if (previous?.pullRequests) p.pullRequests = structuredClone(previous.pullRequests);
        else if (named) p.slug = slugOfId(named[1]!); // the file's name is the proposal's slug
        p = withRevision(previous, p, new Date().toISOString());
        withLanguage(p, ws.language().ai); // what its texts were written in (P-022)
        ws.writeProposal(p);
        p = await snapshotSide(ws, cfg, args, p, features, "before");
        ws.writeProposal(p);
        const s = summary(p, features);
        return { code: s.ready ? 0 : 1, body: { status: "proposed", file: ws.proposalPath(p), ...s, ...(takenBack ? { takenBack } : {}), ...(warnings.length ? { warnings } : {}), ...(p.snapshots?.length ? { snapshots: p.snapshots.length } : {}) } };
      }
      case "draft": {
        const cfg = ws.config();
        if (!rest[0]) throw new Exit(2, { error: "draft needs a prose file" });
        const proseFile = resolve(rest[0]);
        const prose = proseOf(readFileSync(proseFile, "utf8"));
        const inDocs = dirname(proseFile) === ws.doc("proposals");
        const slug = draftSlug(prose, inDocs ? basename(proseFile) : undefined);
        const previous = ws.proposals().find((x) => x.slug === slug);
        const submittedBy = args.flags.as ?? previous?.submittedBy ?? process.env.LASTRO_USER ?? "submitter";
        const p = draftProposal({ prose, slug, submittedBy, features: ws.features(), policy: cfg.review, ...(previous ? { previous } : {}) });
        withLanguage(p, ws.language().ai);
        ws.writeProposal(p);
        return { code: 0, body: { status: previous ? "draft-updated" : "drafted", file: ws.proposalPath(p), prose: ws.proposalPath(p, ".md"), proposal: { id: p.id, slug: p.slug, name: p.name, status: p.status, stage: proposalStage(p) }, next: `lastro propose ${ws.proposalPath(p, ".md")} once the plan is formal` } };
      }
      case "link": {
        const [ref, ...urls] = rest;
        if (!ref || !urls.length) throw new Exit(2, { error: "link needs a proposal and at least one pull request url", usage: USAGE });
        if (args.flags.state !== undefined && !["open", "merged", "closed"].includes(args.flags.state)) throw new Exit(2, { error: `unknown state ${args.flags.state}: open, merged or closed` });
        const p = linkPullRequests(ws.proposal(ref), urls, args.flags.state);
        ws.writeProposal(p);
        return { code: 0, body: { status: "linked", proposal: p.id, pullRequests: p.pullRequests, sealed: isSealed(p) } };
      }
      case "map": {
        const features = ws.features();
        const p = rest[0] ? ws.proposal(rest[0]) : undefined;
        const live = p ? p.features : [];
        const linked = [
          ...features.map((u) => {
            const c = live.find((x) => x.feature === u.id && x.change === "modify");
            return c ? { ...u, surfaces: c.surfaces, dependsOn: c.dependsOn } : u;
          }),
          ...live.filter((c) => c.change === "add").map((c) => ({ id: c.feature, slug: c.slug, name: c.name, surfaces: c.surfaces, dependsOn: c.dependsOn })),
        ];
        try {
          const map = featureMap(linked, live.filter((c) => c.change === "remove").map((c) => c.feature));
          const affected = p ? affectedBy(map, live.map((c) => c.feature)) : [];
          return { code: 0, body: { status: "map", ...(p ? { proposal: p.id, changed: live.map((c) => c.feature), affected } : {}), features: map.features, unreachable: map.features.filter((f) => !f.reachable).map((f) => f.id), text: renderFeatureMap(map, affected) } };
        } catch (e) {
          if (e instanceof FeatureMapError) return { code: 1, body: { status: "invalid-map", error: e.message, cycle: e.cycle } };
          throw e;
        }
      }
      case "explore": {
        // A state machine over a recorded step table, as the Rust prover takes it: the cross-check of the engines.
        const text = rest[0] ? readFileSync(rest[0], "utf8") : readFileSync(0, "utf8");
        let req: { machine: MachineModel; clauses?: MachineClause[]; table?: { input: Env; output: Env | null }[]; limit?: number; path?: MachineEvent[] };
        try {
          req = JSON.parse(text);
        } catch (e) {
          return { code: 2, body: { error: `explore needs {machine, clauses, table}: ${(e as Error).message}` } };
        }
        const step = tableStep(req.table ?? []);
        const limit = req.limit ? { limit: req.limit } : {};
        const report = await exploreMachine(req.machine, step, req.clauses ?? [], limit);
        const chart = await statechart(req.machine, step, req.clauses ?? [], req.path ?? [], limit);
        return { code: 0, body: { status: "explored", report, statechart: chart, mermaid: mermaidStatechart(chart) } };
      }
      case "snapshot": {
        const cfg = ws.config();
        const features = ws.features();
        const p0 = ws.proposal(rest[0]);
        const side = rest[1] === "after" ? "after" : "before";
        const p = await snapshotSide(ws, withSetup(cfg, p0), args, p0, features, side, true);
        ws.writeProposal(p);
        return { code: 0, body: { status: "snapshots", proposal: p.id, side, snapshots: (p.snapshots ?? []).filter((x) => x.side === side), ...(side === "after" ? { comparisons: p.comparisons ?? [], unexpected: p.unexpected ?? [] } : {}) } };
      }
      case "scan": {
        const digest = scanRepo(ws.root, scanOptions(args));
        return {
          code: 0,
          body: {
            status: "scanned",
            root: ws.root,
            head: digest.head,
            scope: digest.scope,
            totals: digest.totals,
            read: { files: digest.files.length, tests: digest.tests.length, commits: digest.commits.length },
            truncated: digest.truncated,
            manifests: digest.manifests.map((m) => ({ path: m.path, kind: m.kind, name: m.name ?? null })),
            areas: digest.areas,
            suggestedScopes: suggestScopes(digest),
            digest: digest.hash,
          },
        };
      }
      case "bootstrap": {
        if (args.flags.surfaces !== undefined) {
          const cfg = ws.config();
          const features = ws.features();
          if (!featuresWithoutSurfaces(features).length) return { code: 0, body: { status: "nothing-to-bootstrap", note: "every feature has surfaces" } };
          const digest = scanRepo(ws.root, scanOptions(args));
          const excerpts = excerptsOf(ws.root, digest, args.flags.budget ? Number(args.flags.budget) : undefined);
          const ask = await pickAsk(args, ws.dir);
          const out = (await ask({ step: "survey", system: SURFACES_SYSTEM, user: surfacesUserPrompt(digest, excerpts, features), schema: SURFACES_SCHEMA })) as SurfacesOut;
          const p = proposalFromSurfaces({ submittedBy: args.flags.as ?? process.env.LASTRO_USER ?? "submitter", features, policy: cfg.review, digest }, out);
          ws.writeProposal(p);
          const s = summary(p, features);
          return { code: s.ready ? 0 : 1, body: { status: "proposed", file: ws.proposalPath(p), ...s } };
        }
        const cfg = configOrEmpty(ws);
        // Like init, a bootstrap starts the workspace of a repository that has none.
        if (!ws.exists()) {
          ws.writeYaml(initialYaml({ language: DEFAULT_LANGUAGE, approvals: 1, submitterCanApprove: true }));
          ws.writeConfig(cfg);
        }
        const features = ws.features();
        const digest = scanRepo(ws.root, scanOptions(args));
        const previous = args.flags.proposal ? ws.proposal(args.flags.proposal) : undefined;
        if (previous && !isBootstrap(previous)) throw new Exit(2, { error: `${previous.id} was written from prose; re-extract it with \`lastro propose\`` });
        const id = previous?.id;
        const submittedBy = args.flags.as ?? previous?.submittedBy ?? process.env.LASTRO_USER ?? "submitter";
        const excerpts = excerptsOf(ws.root, digest, args.flags.budget ? Number(args.flags.budget) : undefined);
        let p = await surveyProposal(await pickAsk(args, ws.dir), { ...(id ? { id } : {}), digest, submittedBy, features, policy: cfg.review, config: cfg }, excerpts);
        if (previous) {
          p = carryProposalReview(previous, p);
          p.slug = previous.slug; // slugs are stable
        }
        withLanguage(p, ws.language().ai); // what its texts were written in (P-022)
        ws.writeProposal(p);
        const s = summary(p, features);
        const big = digest.truncated.files || digest.truncated.commits;
        return {
          code: s.ready ? 0 : 1,
          body: {
            status: "proposed",
            file: ws.proposalPath(p, ".json"),
            report: ws.proposalPath(p, ".md"),
            origin: p.origin,
            setup: p.setup ?? null,
            ...(big ? { note: "The repository was cut to fit (see truncated). Bootstrap it one area at a time with --scope.", suggestedScopes: suggestScopes(digest) } : {}),
            truncated: digest.truncated,
            ...s,
          },
        };
      }
      case "status": {
        const features = ws.features();
        if (!rest[0] && !args.flags.proposal) {
          const all = ws.proposals().map((p) => ({ id: p.id, slug: p.slug, name: p.name, status: p.status, stage: proposalStage(p), pending: pendingProposal(p).length }));
          const open = all.filter((p) => p.status !== "applied" && p.status !== "closed");
          return { code: open.length ? 1 : 0, body: { status: "status", features: features.length, proofs: features.reduce((n, u) => n + passedProofs(u).length, 0), ...pendingFeatureProofs(features), unproved: features.filter((u) => !passedProofs(u).length).map((u) => u.id), proposals: all } };
        }
        const p = ws.proposal(rest[0] ?? args.flags.proposal);
        const s = summary(p, features);
        return { code: s.ready ? 0 : 1, body: { status: "status", ...s } };
      }
      case "review": {
        const who = args.flags.as;
        if (!who) throw new Exit(2, { error: "review needs --as <name>" });
        const [ref, action, ...xs] = rest;
        if (!ref || !action) throw new Exit(2, { error: "review needs a proposal and an action", usage: USAGE });
        const features = ws.features();
        const before = ws.proposal(ref);
        // Outside what approval binds, so it is accepted at any stage, applied included.
        if (action === "problem") {
          const p = correctProblem(before, who, xs.join(" "));
          ws.writeProposal(p);
          refreshSummary(ws, p, features);
          return { code: 0, body: { status: "reviewed", reviewer: who, ...summary(p, features) } };
        }
        const r = reviewProposal(before, who);
        if (action === "approve") r.approve(...xs);
        else if (action === "approve-all") r.approveAll();
        else if (action === "amend") r.amend(xs[0]!, xs.slice(1).join(" "), {
          ...(args.flags.kinds ? { kinds: args.flags.kinds.split(",").map((k) => k.trim()).filter(Boolean) } : {}),
          ...(args.flags.drop ? { drop: args.flags.drop.split(",").map((f) => f.trim()).filter(Boolean) } : {}),
        });
        else if (action === "reject") r.reject(xs[0]!, xs.slice(1).join(" ") || "rejected");
        else if (action === "answer") r.answer(xs[0]!, Number(xs[1]));
        else if (action === "comment") r.comment(xs[0]!, xs.slice(1).join(" "));
        else if (action === "reply") r.reply(xs[0]!, xs.slice(1).join(" "));
        else if (action === "resolve") r.resolve(xs[0]!);
        else if (action === "rewrite") r.rewriteAfter(xs[0]!, xs.slice(1).join(" "));
        else if (action === "signoff") r.signOff(xs[0]!, xs.slice(1));
        else if (action === "request-changes") r.requestChanges(xs[0]!, xs.slice(1).join(" ") || "changes requested");
        else if (action === "accept") r.accept(xs[0]!);
        else if (action === "reference") r.reference(xs[0]!);
        else if (action === "recombine") {
          const out = await recombineAfter(await pickAsk(args, ws.dir), r.done(), xs[0]!, xs.slice(1).join(" ") || undefined);
          r.rewriteAfter(xs[0]!, out.after, out.name);
        } else throw new Exit(2, { error: `unknown review action ${action}`, usage: USAGE });
        let p = r.done();
        if (args.flags.said !== undefined) p = recordChatAnswer(p, { by: who, action, targets: action === "approve" ? xs : xs.slice(0, 1), phrase: args.flags.said, at: new Date().toISOString() });
        // A signed-off after screenshot is copied to the intent's reference/ folder: the step's reference from now on.
        if (action === "reference" || action === "signoff")
          for (const ref of action === "reference" ? xs.slice(0, 1) : xs.slice(1)) {
            const to = ref.replace("/after/", "/reference/");
            mkdirSync(dirname(ws.file(to)), { recursive: true });
            copyFileSync(ws.file(ref), ws.file(to));
          }
        // Fully reviewed: approve it, bound to the current features.
        if (!pendingProposal(p).length && !p.hash) {
          if (baselineOf(features) !== p.baseline) {
            ws.writeProposal(p);
            throw new Exit(1, { status: "stale", error: `the features changed since ${p.id} was extracted: run \`lastro propose <prose-file> --proposal ${p.id}\` again` });
          }
          p = approveProposal(p, features);
        }
        ws.writeProposal(p);
        refreshSummary(ws, p, features);
        return { code: 0, body: { status: "reviewed", reviewer: who, ...summary(p, features) } };
      }
      case "share": {
        const p = ws.proposal(rest[0]);
        if (args.flags.at !== undefined) {
          const q = recordDocument(p, args.flags.at);
          ws.writeProposal(q);
          return { code: 0, body: { status: "published", proposal: q.id, published: q.document!.url } };
        }
        const lang = ws.language().texts;
        const hub = await runningHub(ws.dir);
        const base = shareBase(hub ? `http://127.0.0.1:${hub.port}/w/${encodeURIComponent(hub.name)}/` : `http://127.0.0.1:${(await startUi(ws.dir, args)).port}/`);
        const head = { status: "share", proposal: p.id, name: p.name, link: shareLink(base, p) };
        if (args.flags.intents) return { code: 0, body: { ...head, intents: shareSummaries(p, args.flags.intents.split(",").map((x) => x.trim()).filter(Boolean), base, lang) } };
        const exe = findBrowser();
        const { document, files, note } = await shareDocument(ws, p, base, exe ? () => drawer(exe, ws.dir, p.id) : undefined);
        return { code: 0, body: { ...head, document, files, published: p.document?.url ?? null, ...(note ? { note } : {}) } };
      }
      case "demonstrate": {
        const p = ws.proposal(rest[0]);
        let set = ws.demonstrationSet(p);
        if (args.flags.skip) {
          set = skipDemonstrations(p, set, args.flags.skip.split(","));
          ws.writeDemonstrationSet(p, set);
          if (!args.flags.intents && !args.flags.setup) return { code: 0, body: { status: "skipped", proposal: p.id, ...demoSummary(set) } };
        }
        // The repository's guides (P-025, P-026): <root>/<guides folder>/D-<kind>.md, the folder from .lastro.yaml.
        const root = dirname(resolve(ws.dir));
        const guidesFolder = ws.guidesFolder();
        const readGuide = (path: string) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : undefined);
        const r = await demonstrate(handoffAsk(ws.dir), p, set, ws.demonstrationSetup(), { ...(args.flags.intents ? { only: args.flags.intents.split(",") } : {}), ...(args.flags.setup ? { task: "setup" as const } : {}), guidesFolder, readGuide });
        if (r.targets.length || args.flags.setup) {
          ws.writeDemonstrationSet(p, r.set);
          ws.writeDemonstrationSetup(r.setup);
        }
        const body = { proposal: p.id, folder: demonstrationFolder(p), ...demoSummary(r.set), tools: r.setup.tools };
        const failed = r.set.demonstrations.some((d) => d.status === "failed");
        return { code: failed ? 1 : 0, body: { status: failed ? "needs-setup" : "demonstrated", ...body, ...(failed ? { next: `lastro demonstrate ${p.id} --setup` } : {}) } };
      }
      case "derive": {
        if (args.flags.quotes !== undefined) {
          const cfg = ws.config();
          const features = ws.features();
          const d = await quoteProofs(await pickAsk(args, ws.dir), features, ws.proposals(), cfg.models);
          for (const u of d.features) ws.writeFeature(u);
          if (!d.quoted.length) return { code: 0, body: { status: "nothing-to-quote", note: "every established proof has its quotes" } };
          return { code: 0, body: { status: "quoted", proofs: d.quoted } };
        }
        if (args.flags.features !== undefined) {
          const cfg = ws.config();
          const features = ws.features();
          const ids = isFeatureList(args.flags.features) ? args.flags.features.split(",").map((x) => x.trim()) : undefined;
          const d = await deriveFeatureProofs(await pickAsk(args, ws.dir), features, ids, { models: cfg.models, subjects: Object.keys(cfg.subjects).length ? Object.keys(cfg.subjects) : Object.keys(cfg.models) });
          const had = new Set(features.flatMap((u) => u.proofs.map((x) => x.id)));
          for (const u of d.features) for (const x of u.proofs) if (!had.has(x.id)) withLanguage(x, ws.language().ai); // P-022
          for (const u of d.features) ws.writeFeature(u);
          if (!d.features.length) return { code: 0, body: { status: "nothing-to-derive", note: "every feature has passed proofs" } };
          return {
            code: 0,
            body: {
              status: "derived",
              features: d.features.map((u) => ({ id: u.id, name: u.name, proofs: d.derived.filter((x) => x.feature === u.id).map((x) => ({ id: x.id, description: x.description, kind: x.check.kind })) })).filter((u) => u.proofs.length),
              unprovable: d.unprovable,
              next: "lastro prove --features",
            },
          };
        }
        const cfg = ws.config();
        const features = ws.features();
        const p = ws.proposal(rest[0]);
        if (!p.hash) throw new Exit(1, { status: "review-pending", pending: pendingProposal(p) });
        const all = withSetup(cfg, p);
        const next = await deriveProofs(await pickAsk(args, ws.dir), p, features, { models: all.models, subjects: Object.keys(all.subjects).length ? Object.keys(all.subjects) : Object.keys(all.models) });
        // The proofs derived now are written in the project's language (P-022); earlier ones keep theirs.
        const had = new Set(p.proofs.map((x) => x.id));
        for (const x of next.proofs) if (!had.has(x.id)) withLanguage(x, ws.language().ai);
        ws.writeProposal(next);
        if (!next.hash)
          return { code: 1, body: { status: "back-to-review", note: `Derivation raised decisions. Answer them with \`lastro review ${next.id} --as <name> answer <D> <option>\`, review the intents they reopened, and run \`lastro derive ${next.id}\` again.`, ...summary(next, features) } };
        return { code: 0, body: { status: "derived", ...summary(next, features) } };
      }
      case "prove": {
        if (args.flags.features !== undefined) {
          const cfg = ws.config();
          const module = args.flags.features !== "true" && !isFeatureList(args.flags.features) ? args.flags.features : rest[0];
          const { options, warnings } = await runOptions(ws, cfg, args, module);
          const r = await proveFeatures(ws.features(), options);
          for (const u of r.features) ws.writeFeature(u);
          return {
            code: exitFor(r.run.ok, cfg.enforcement),
            body: {
              status: r.run.ok ? "passed" : "failed",
              ok: r.run.ok,
              enginesAgree: r.run.enginesAgree ?? null,
              passed: r.run.outcomes.filter((x) => x.role === "feature" && x.passed).map((x) => x.proof),
              failed: r.run.failed,
              regressions: r.run.regressions,
              failures: r.run.outcomes.filter((x) => !x.passed && x.verdict !== "not-run"),
              notRun: r.run.outcomes.filter((x) => x.verdict === "not-run"),
              unproved: r.run.unproved,
              ...reusedBody(r.run.outcomes),
              ...(r.run.note ? { note: r.run.note } : {}),
              ...(warnings ? { warnings } : {}),
            },
          };
        }
        const base = ws.config();
        const features = ws.features();
        const looksLikeModule = (x: string | undefined) => !!x && /\.(m?js|cjs|ts)$/.test(x);
        const ref = looksLikeModule(rest[0]) ? undefined : rest[0];
        const module = looksLikeModule(rest[0]) ? rest[0] : rest[1];
        const p = ws.proposal(ref);
        const cfg = withSetup(base, p);
        const stream = args.flags.stream === "true" && emit ? emit : undefined;
        const { options, warnings } = await runOptions(ws, cfg, args, module, stream);
        stream?.({ event: "start", proposal: p.id, proofs: p.proofs.map((x) => x.id) });
        const proved = await proveProposal(p, features, { ...options, drive: driveRunner(ws, cfg.drivers) });
        const run = proved.run;
        const proposal = await snapshotSide(ws, cfg, args, proved.proposal, features, "after", false, options.subjects);
        if (stream) {
          for (const o of run.outcomes) stream({ event: "proof", proof: o.proof, role: o.role, verdict: o.verdict, passed: o.passed, ...(o.counterexample ? { counterexample: o.counterexample } : {}), ...(o.reusedFrom ? { reusedFrom: o.reusedFrom } : {}) });
          if (run.enginesAgree !== undefined) stream({ event: "crosscheck", enginesAgree: run.enginesAgree });
        }
        ws.writeProposal(proposal);
        ws.appendRun(proposal, run);
        const summaryFile = writeSummary(ws, proposal, features);
        const due = dueOf(proposal);
        const waiting = { ...(due.signoffs.length ? { signoffsDue: due.signoffs } : {}), ...(due.unexpected.length ? { unexpected: (proposal.unexpected ?? []).filter((u) => due.unexpected.includes(u.id)) } : {}), ...(due.changesRequested.length ? { changesRequested: due.changesRequested } : {}) };
        return { code: exitFor(run.ok, cfg.enforcement), body: { status: run.ok ? (proposal.status === "proved" ? "proved" : "waiting-for-review") : "not-proved", proposal: proposal.id, enforcement: cfg.enforcement, ...runBody(run), ...waiting, summary: summaryFile, feedback: feedbackOf(proposal, features), ...(warnings ? { warnings } : {}) } };
      }
      case "show": {
        const id = rest[0];
        if (!id) throw new Exit(2, { error: "usage: lastro show <proof-id> [--json]" });
        const cfg = configOrEmpty(ws);
        let found: { proof: ProofEntry; models: Record<string, Model | MachineModel> } | undefined;
        for (const p of ws.proposals()) {
          const pr = p.proofs.find((x) => x.id === id);
          if (pr) found = { proof: pr, models: withSetup(cfg, p).models };
        }
        const established = ws.features().flatMap((u) => u.proofs).find((x) => x.id === id);
        if (established) found = { proof: established, models: cfg.models };
        if (!found) throw new Exit(1, { status: "not-found", error: `no proof ${id} in the open proposals or in docs/features` });
        const r = renderProof(found.proof, found.models[found.proof.model]);
        return { code: 0, body: { status: "show", proof: id, text: r.text, ...(args.flags.json ? { lines: r.lines } : {}) } };
      }
      case "feedback": {
        const p = ws.proposal(rest[0]);
        return { code: p.lastRun?.ok ? 0 : 1, body: { status: "feedback", proposal: p.id, feedback: feedbackOf(p, ws.features()) } };
      }
      case "waive": {
        const [proof] = rest;
        const reason = args.flags.reason;
        if (!proof || !reason || reason === "true") throw new Exit(2, { error: "usage: lastro waive <proof> --reason <text> [--as <name>] [--proposal <P>]" });
        const who = args.flags.as && args.flags.as !== "true" ? args.flags.as : findReviewer().reviewer;
        const candidates = args.flags.proposal
          ? [ws.proposal(args.flags.proposal)]
          : ws.proposals().filter((p) => p.status !== "applied" && p.status !== "closed" && p.lastRun?.outcomes.some((x) => x.proof === proof && x.role === "regression" && x.verdict === "not-run"));
        if (candidates.length !== 1) throw new Exit(2, { error: candidates.length ? `${proof} did not run in several proposals (${candidates.map((p) => p.id).join(", ")}): name one with --proposal` : `no open proposal has ${proof} as a regression that did not run: name one with --proposal` });
        const p = waiveNotRun(candidates[0]!, proof, who, reason);
        ws.writeProposal(p);
        refreshSummary(ws, p, ws.features());
        return { code: 0, body: { status: "waived", proposal: p.id, waiver: p.waivers!.find((w) => w.proof === proof), blocking: blockingOf(p).map((x) => x.proof) } };
      }
      case "apply": {
        const features = ws.features();
        const p = ws.proposal(rest[0]);
        const enforcement = configOrEmpty(ws).enforcement;
        const applied = applyProposal(p, features, enforcement);
        for (const id of applied.removed) {
          const u = features.find((x) => x.id === id);
          if (u) ws.removeFeature(u);
        }
        for (const id of applied.written) {
          const u = applied.features.find((x) => x.id === id)!;
          ws.writeFeature(u);
          // The after demonstrations become the feature's current ones: the before of its next change.
          const after = (p.snapshots ?? []).filter((x) => x.feature === id && x.side === "after").map((x) => ws.file(x.path)).filter((f) => existsSync(f));
          if (after.length) ws.writeDemonstrations(u, after);
        }
        if (applied.setup) {
          const cfg = configOrEmpty(ws);
          ws.writeConfig({ ...cfg, models: { ...cfg.models, ...applied.setup.models }, subjects: { ...cfg.subjects, ...applied.setup.subjects } });
        }
        ws.writeProposal(applied.proposal);
        const summaryFile = writeSummary(ws, applied.proposal, features);
        return { code: 0, body: { status: "applied", proposal: p.id, enforcement, written: applied.written, removed: applied.removed, baseline: applied.baseline, unproved: p.lastRun?.unproved ?? [], ...(applied.unpassed.length ? { unpassed: applied.unpassed } : {}), ...(applied.setup ? { config: { models: Object.keys(applied.setup.models), subjects: Object.keys(applied.setup.subjects) } } : {}), summary: summaryFile } };
      }
      case "export": {
        const p = ws.proposal(rest[0]);
        const bundle = buildBundle(p, ws.proposalFiles(p));
        const out = resolve(args.flags.out ?? bundleFileName(p.id));
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, bundleText(bundle));
        return { code: 0, body: { status: "exported", proposal: p.id, file: out, sha256: bundle.sha256, files: bundle.files.length } };
      }
      case "import": {
        const path = rest[0];
        if (!path) throw new Exit(2, { error: "usage: lastro import <bundle> [--force]" });
        if (!ws.exists()) throw new Exit(2, { error: `no workspace at ${ws.dir}: run \`lastro init\` first` });
        let bundle: ProposalBundle;
        try {
          bundle = JSON.parse(readFileSync(path, "utf8")) as ProposalBundle;
        } catch (e) {
          throw new Exit(2, { error: `cannot read the bundle ${path}: ${(e as Error).message}` });
        }
        const local = ws.proposals().find((x) => x.id === bundle.proposal);
        const { proposal, files } = checkBundle(bundle, ws.features(), local, !!args.flags.force);
        ws.replaceProposalFiles(proposal, files);
        return { code: 0, body: { status: "imported", proposal: proposal.id, stage: proposalStage(proposal), files: files.length, ...(local ? { replaced: true } : {}) } };
      }
      case "regress": {
        const cfg = ws.config();
        const features = ws.features();
        const { options, warnings } = await runOptions(ws, cfg, args, rest[0]);
        const run = await regress(features, options);
        return { code: exitFor(run.ok, cfg.enforcement), body: { status: run.ok ? "no-regressions" : "regressions", enforcement: cfg.enforcement, ...runBody(run), ...(warnings ? { warnings } : {}) } };
      }
      case "whoami":
        return { code: 0, body: { ...findReviewer() } };
      case "ui": {
        if (!ws.exists()) throw new Exit(2, { error: `no workspace at ${ws.dir}: run \`lastro init\` first` });
        if (args.flags.serve) return await serveUi(ws.dir, args);
        if (args.flags.hub) return await serveHubUi(dirname(ws.dir), args);
        // The proposal's page: the one named, else the latest open proposal, else the list.
        const open = ws.proposals().filter((p) => p.status !== "applied" && p.status !== "closed");
        const pid = rest[0] ? ws.proposal(rest[0]).id : open.at(-1)?.id;
        // The repository's persistent server, when it answers (and no port was asked for), has every worktree's page.
        const hub = args.flags.port ? undefined : await runningHub(ws.dir);
        if (hub) return { code: 0, body: { status: "ui", url: hubUrl(hub.port, hub.name, pid), pid: hub.pid, port: hub.port, reused: true, hub: true, ...(pid ? { proposal: pid } : {}) } };
        const ui = await startUi(ws.dir, args);
        return { code: 0, body: { status: "ui", url: uiUrl(ui.port, pid), pid: ui.pid, port: ui.port, reused: ui.reused, ...(pid ? { proposal: pid } : {}) } };
      }
      default:
        throw new Exit(2, { error: cmd ? `unknown command ${cmd}` : "no command", usage: USAGE });
    }
  } catch (e) {
    if (e instanceof Exit) return { code: e.code, body: e.body };
    if (e instanceof ProposalError) return { code: 1, body: { status: "refused", problems: e.problems } };
    if (e instanceof WorkspaceError) return { code: 2, body: { error: e.message } };
    return { code: 2, body: { error: (e as Error).message } };
  }
}

export { LEGACY_FILES };

const invoked = (() => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invoked) {
  const argv = process.argv.slice(2);
  const streaming = argv.includes("--stream");
  main(argv, (event) => process.stdout.write(JSON.stringify(event) + "\n")).then(({ code, body }) => {
    const plain = (body.status === "show" || body.status === "help") && !argv.includes("--json");
    process.stdout.write((plain ? String(body.status === "help" ? body.usage : body.text) : streaming ? JSON.stringify({ event: "result", ...body }) : JSON.stringify(body, null, 2)) + "\n");
    process.exitCode = code;
  });
}
