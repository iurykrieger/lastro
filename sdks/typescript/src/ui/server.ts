/**
 * The review UI's server: the review app (a built static site shipped in this package's `review/` folder) and its API
 * over a `.lastro/` workspace. `lastro ui` runs it; the review app's Vite plugin mounts the same handler in development.
 *
 *   GET  /api/workspace                  features, proposals, the default reviewer and the LLM mode
 *   POST /api/proposals/:id/review       { action, translated? } → the proposal after the action
 *   GET  /api/files?path=docs/...        a snapshot file (screenshots, contracts, data, examples) under .lastro/docs/,
 *                                        or a demonstration file under .lastro/demonstrations/
 *   GET  /api/events                     server-sent "change" events when a file in .lastro/ changes
 *   GET  /api/health                     { dir, pid }: which workspace this server serves
 *   PUT  /api/language                   { language } → writes the project's language to .lastro.yaml (P-013)
 *
 * Every write goes through the SDK (reviewProposal, approveProposal, recombineAfter): the app holds no review logic of
 * its own. Reviewers on one machine share this server (actions are applied one at a time to the latest file, and every
 * open page reloads on change); reviewers on other machines share the files through git.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { AGENT_NAMES, findReviewer, type FoundReviewer, type ReviewerSource } from "../reviewer.js";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { uptime } from "node:os";
import { fileURLToPath } from "node:url";
import type { AskJson } from "../llm/llm.js";
import { recombineAfter } from "../llm/proposal.js";
import { approveProposal, baselineOf, correctProblem, pendingProposal, reviewProposal, waiveNotRun, type Proposal, type Feature } from "../proposal.js";
import { sha256Hex } from "../sha256.js";
import type { Model } from "../types.js";
import { openWorkspace, writeJson, type RunRecord, type StageRecord } from "../workspace.js";
import { ioModels } from "../views.js";
import { renderProposalSummary } from "../summary.js";
import type { DemonstrationSet, DemonstrationSetup } from "../demonstrate.js";
import { LANGUAGE_NAMES, SHIPPED_LANGUAGES, isLanguageTag, localizeMessage, recordTranslatedRead, type LanguageChoice, type ShippedLanguage } from "../language.js";

/** The first port `lastro ui` tries; it takes the first free one from here. */
export const UI_PORT = 5175;
/** How many ports after UI_PORT it tries before giving up. */
export const UI_PORTS = 50;
/** The server stops by itself after this long without a request. */
export const UI_IDLE_MS = 30 * 60_000;

/** `.lastro/plugin/ui.json`: the running server of a workspace, so a second `lastro ui` reuses it. */
export interface UiInfo {
  url: string;
  port: number;
  pid: number;
  dir: string;
  startedAt: string;
}

/** Whether a server whose last request came at `lastMs` stops at `nowMs` (idleMs 0: never). */
export const idleExpired = (lastMs: number, nowMs: number, idleMs: number = UI_IDLE_MS) => idleMs > 0 && nowMs - lastMs >= idleMs;

export const uiFile = (dir: string) => join(dir, "plugin", "ui.json");

/** The page of a proposal (or the list of proposals) on a server listening on `port`. */
export const uiUrl = (port: number, proposal?: string) => `http://127.0.0.1:${port}/#/proposals${proposal ? `/${encodeURIComponent(proposal)}` : ""}`;

/** The built review app this package ships (`review/` at the package root), or LASTRO_REVIEW_APP. */
export function reviewAppDir(): string {
  return resolve(process.env.LASTRO_REVIEW_APP ?? fileURLToPath(new URL("../../../review/", import.meta.url)));
}

/** One AI step of a proposal, as the handoff files keep it: the request and, once written, the answer. */
export interface HandoffTurn {
  /** The handoff id: `<step>-<hash of the request>`. */
  id: string;
  step: string;
  system: string;
  user: string;
  answer?: unknown;
  /** When this machine wrote the request (its file's time): the Conversation dates the AI step with it. */
  at?: string;
}

/** What the app loads from the workspace. */
export interface WorkspaceSnapshot {
  /** The `.lastro/` folder the server reads and writes. */
  dir: string;
  /** The reviewer (see findReviewer): the GitHub CLI's account, else git's user.name (LASTRO_REVIEWER for tests and CI). */
  reviewer: string;
  /** The reviewer's GitHub avatar, or "" (the app draws the name's initials). */
  reviewerAvatar: string;
  /** Where the reviewer's name came from: "env", "github", "git" or "none". */
  reviewerSource: ReviewerSource;
  /** How "recombine" reaches the LLM: Claude (ANTHROPIC_API_KEY set) or a handoff file an agent answers. */
  llm: "anthropic" | "handoff";
  features: Feature[];
  /** The models in docs/models, by name. */
  models: Record<string, Model>;
  proposals: Proposal[];
  /** Each proposal's AI steps, from this machine's LLM handoff files; absent for a proposal run elsewhere. */
  transcripts: Record<string, HandoffTurn[]>;
  /** Each proposal's proof-run history (`<id>-<slug>.runs.jsonl`), oldest first. */
  runs: Record<string, RunRecord[]>;
  /** Each proposal's stage log (`<id>-<slug>.stages.jsonl`), oldest first: when it entered each stage (P-017). */
  stages: Record<string, StageRecord[]>;
  /** Each proposal's demonstrations (`lastro demonstrate`), when it has any. */
  demonstrations: Record<string, DemonstrationSet>;
  /** The repository's demonstration tools and their status (`.lastro/demonstrations/setup.json`). */
  demonstrationSetup: DemonstrationSetup;
  /** The folder of the repository's demonstration guides, relative to its root (P-025; .lastro.yaml demonstrations.guides). */
  guidesFolder: string;
  /** The project's language (.lastro.yaml `language`), the language the app's texts use, and the shipped ones. */
  language: WorkspaceLanguage;
  /** Whether the agent hears about the review of each open proposal (see wakeStates). */
  wake: Record<string, WakeState>;
}

/** waiting: a conversation stopped and the next review action wakes it; told: it was told at `at` and works; none: nobody waits. */
export interface WakeState {
  state: "waiting" | "told" | "none";
  at?: string;
}

/** What the Claude Code plugin keeps in `.lastro/plugin/wake.json`: the proposals a running wait covers, and when each was last told. */
function readWake(dir: string): { waiting: string[]; told: Record<string, string> } {
  let w: { waiter?: { pid: number; at: string; proposals: string[] }; told?: Record<string, string> } = {};
  try {
    w = JSON.parse(readFileSync(join(dir, "plugin", "wake.json"), "utf8"));
  } catch {
    /* no conversation waited here yet */
  }
  const running = (x: { pid: number; at: string }) => {
    if (Date.parse(x.at) < Date.now() - uptime() * 1000) return false; // from before the last boot
    try {
      process.kill(x.pid, 0);
      return true;
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === "EPERM";
    }
  };
  return { waiting: w.waiter && running(w.waiter) ? w.waiter.proposals : [], told: w.told ?? {} };
}

/** The review situation of each proposal. A wait whose process died counts as none. */
export function wakeStates(dir: string, proposals: Pick<Proposal, "id">[]): Record<string, WakeState> {
  const { waiting, told } = readWake(dir);
  return Object.fromEntries(proposals.map(({ id }): [string, WakeState] => [id, waiting.includes(id) ? { state: "waiting" } : told[id] ? { state: "told", at: told[id] } : { state: "none" }]));
}

export interface WorkspaceLanguage extends LanguageChoice {
  shipped: { tag: ShippedLanguage; name: string }[];
}

function languageOf(choice: LanguageChoice): WorkspaceLanguage {
  return { ...choice, shipped: SHIPPED_LANGUAGES.map((tag) => ({ tag, name: LANGUAGE_NAMES[tag] })) };
}

/** One review action, applied by the SDK's ProposalReview on the server. */
export type ReviewAction =
  | { type: "approve"; intent: string }
  /** Several intents in one write: if one is refused, none is approved. */
  | { type: "approve"; intents: string[] }
  | { type: "amend"; intent: string; description: string; note?: string; kinds?: string[]; drop?: string[] }
  | { type: "reject"; intent: string; note: string }
  | { type: "answer"; decision: string; option: number }
  | { type: "comment"; on: string; text: string }
  | { type: "reply"; thread: string; text: string }
  | { type: "resolve"; thread: string }
  /** Correct the problem the proposal solves: at any stage, and no approval is lost. */
  | { type: "problem"; text: string }
  | { type: "rewrite"; feature: string; after: string }
  | { type: "recombine"; feature: string; instructions?: string }
  /** After the proof run: sign off an intent beyond proof (the after screenshots listed become references). */
  | { type: "signoff"; intent: string; references?: string[] }
  | { type: "request-changes"; intent: string; note: string }
  /** Accept an unexpected change (U1, U2...). */
  | { type: "accept"; change: string }
  /** Waive a regression that could not run on this machine (not-run in the last run), with a reason. */
  | { type: "waive"; proof: string; reason: string };

export interface ReviewResult {
  proposal: Proposal;
  note?: string;
}

export { AGENT_NAMES };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/**
 * The proposal's AI steps, from the LLM handoff files on this machine (`.lastro/llm/`, never committed): each
 * request, and its answer once written. A request belongs to a proposal when it carries its prose (extract) or
 * names its intents (derive, recombine). Oldest first.
 */
export function transcriptsOf(dir: string, proposals: Proposal[]): Record<string, HandoffTurn[]> {
  const llm = join(dir, "llm");
  const out: Record<string, HandoffTurn[]> = {};
  if (!existsSync(llm)) return out;
  const turns = readdirSync(llm)
    .filter((f) => f.endsWith(".request.json"))
    .flatMap((f): (HandoffTurn & { mtime: number })[] => {
      try {
        const req = JSON.parse(readFileSync(join(llm, f), "utf8")) as { step?: string; system?: string; user?: string };
        const id = f.replace(/\.request\.json$/, "");
        const answerFile = join(llm, `${id}.answer.json`);
        let answer: unknown;
        try {
          answer = existsSync(answerFile) ? JSON.parse(readFileSync(answerFile, "utf8")) : undefined;
        } catch {
          answer = undefined; // being written
        }
        return [{ id, step: req.step ?? "", system: req.system ?? "", user: req.user ?? "", ...(answer !== undefined ? { answer } : {}), mtime: statSync(join(llm, f)).mtimeMs }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.mtime - b.mtime || a.id.localeCompare(b.id));
  for (const p of proposals) {
    const mine = turns.filter((t) => t.user.includes(`<prose>\n${p.prose.trim()}\n</prose>`) || t.user.includes(`"${p.id}.I-`));
    if (mine.length) out[p.id] = mine.map(({ mtime, ...t }) => ({ ...t, at: new Date(mtime).toISOString() }));
  }
  return out;
}

/** The reviewer this machine records actions under (see findReviewer); "" when none was found. */
export function defaultReviewer(): string {
  return findReviewer().reviewer;
}

/** The same handoff the CLI uses (`--llm handoff`): one request file per question, the answer next to it. */
function handoffAsk(dir: string): AskJson {
  return async (req) => {
    const id = `${req.step}-${sha256Hex(JSON.stringify(req)).slice(0, 12)}`;
    const answer = join(dir, "llm", `${id}.answer.json`);
    if (existsSync(answer)) return JSON.parse(readFileSync(answer, "utf8")) as unknown;
    const request = join(dir, "llm", `${id}.request.json`);
    writeJson(request, {
      instructions: `Act as the system described in "system". Read "user". Write ONLY a JSON value matching "schema" to ${answer}, then ask for the recombination again.`,
      ...req,
    });
    throw new ApiError(202, "The LLM has not answered yet: an agent (or a person) writes the answer file, then recombine again.", {
      status: "needs-llm",
      request,
      answer,
    });
  };
}

async function pickAsk(dir: string): Promise<AskJson> {
  if (process.env.ANTHROPIC_API_KEY) {
    const { claudeAsk } = await import("../llm/claude.js");
    return claudeAsk();
  }
  return handoffAsk(dir);
}

/** Lines of a `.runs.jsonl` that parse; a line being appended at this instant is skipped. */
function readRunsTolerant(file: string): RunRecord[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        return l.trim() ? [JSON.parse(l) as RunRecord] : [];
      } catch {
        return [];
      }
    });
}

/** The review API over one workspace: a snapshot to read, and review actions applied through the SDK. */
export function createReviewApi(dir: string, opts: { reviewer?: FoundReviewer } = {}) {
  const ws = openWorkspace(dir);
  // Who reviews through this server: found once, when it starts. The page cannot change it.
  const reviewer = opts.reviewer ?? findReviewer();
  let queue: Promise<unknown> = Promise.resolve();
  /** Actions are applied one at a time, each to the latest file on disk. */
  const serial = <T>(f: () => Promise<T>): Promise<T> => {
    const next = queue.then(f, f);
    queue = next.catch(() => undefined);
    return next;
  };

  function snapshot(): WorkspaceSnapshot {
    if (!existsSync(dir) && !ws.exists()) throw new ApiError(404, `no Lastro workspace at ${dir}: run \`lastro init\``);
    const proposals = ws.proposals();
    return {
      dir,
      reviewer: reviewer.reviewer,
      reviewerAvatar: reviewer.avatar,
      reviewerSource: reviewer.source,
      llm: process.env.ANTHROPIC_API_KEY ? "anthropic" : "handoff",
      features: ws.features(),
      // The models the Behavior panel draws proofs over (docs/models); none when the workspace has no config yet.
      models: ws.exists() ? ioModels(ws.models()) : {},
      proposals,
      transcripts: transcriptsOf(dir, proposals),
      // A proposal's proof-run history, appended by `lastro prove` (ws.runs); tolerant while a run is being written.
      language: languageOf(ws.language()),
      wake: wakeStates(dir, proposals),
      runs: Object.fromEntries(
        proposals.map((p) => {
          try {
            return [p.id, ws.runs(p)];
          } catch {
            return [p.id, readRunsTolerant(ws.proposalPath(p, ".runs.jsonl"))];
          }
        }),
      ),
      stages: Object.fromEntries(
        proposals.map((p) => {
          try {
            return [p.id, ws.stages(p)];
          } catch {
            return [p.id, []];
          }
        }),
      ),
      demonstrations: Object.fromEntries(proposals.flatMap((p) => (existsSync(ws.proposalPath(p, ".demonstrations.json")) ? [[p.id, ws.demonstrationSet(p)]] : []))),
      demonstrationSetup: ws.demonstrationSetup(),
      guidesFolder: ws.guidesFolder(),
    };
  }

  /**
   * `translated`: the reviewer read the proposal in translation (P-022). The action is recorded for the original text
   * as always, and the proposal notes the translated read outside its hash.
   */
  async function review(ref: string, reviewerName: string, action: ReviewAction, translated?: { from: string; to: string }): Promise<ReviewResult> {
    const who = (reviewerName ?? "").trim();
    if (translated && !(isLanguageTag(String(translated.from)) && isLanguageTag(String(translated.to)))) throw new ApiError(400, "translated needs two BCP 47 tags, from and to");
    if (!who) throw new ApiError(400, "No reviewer was found on this machine: sign in to the GitHub CLI (`gh auth login`) or set git's user.name, then restart the review app.");
    if (AGENT_NAMES.test(who)) throw new ApiError(403, `"${who}" is an agent's name: intents are reviewed by people.`);
    // The summary `lastro prove` wrote follows every action; there is none before the first run.
    const save = (p: Proposal) => {
      ws.writeProposal(p);
      const summary = ws.proposalPath(p, ".summary.md");
      if (existsSync(summary)) writeFileSync(summary, renderProposalSummary(p, ws.features(), ws.language().language));
    };
    return serial(async () => {
      const before = ws.proposal(ref);
      // A waiver does not reopen the review: it only records why a regression that cannot run here may be skipped.
      if (action.type === "waive") {
        const p = waiveNotRun(before, action.proof, who, String(action.reason ?? ""));
        save(p);
        return { proposal: p };
      }
      // The problem is outside what approval binds: it is corrected at any stage, and the review stays as it is.
      if (action.type === "problem") {
        if (!action.text?.trim()) throw new ApiError(400, "the problem needs a text");
        let p = correctProblem(before, who, action.text);
        if (translated) p = recordTranslatedRead(p, { by: who, from: translated.from, to: translated.to });
        save(p);
        return { proposal: p };
      }
      const r = reviewProposal(before, who);
      switch (action.type) {
        case "approve":
          r.approve(...("intents" in action ? action.intents : [action.intent]));
          break;
        case "amend":
          r.amend(action.intent, action.description.trim(), { ...(action.kinds ? { kinds: action.kinds } : {}), ...(action.drop ? { drop: action.drop } : {}) }, action.note?.trim() || "amended by reviewer");
          break;
        case "reject":
          r.reject(action.intent, action.note.trim() || "rejected");
          break;
        case "answer":
          r.answer(action.decision, action.option);
          break;
        case "comment":
          r.comment(action.on, action.text.trim());
          break;
        case "reply":
          r.reply(action.thread, action.text.trim());
          break;
        case "resolve":
          r.resolve(action.thread);
          break;
        case "rewrite":
          r.rewriteAfter(action.feature, action.after.trim());
          break;
        case "recombine": {
          const out = await recombineAfter(await pickAsk(dir), r.done(), action.feature, action.instructions?.trim() || undefined);
          r.rewriteAfter(action.feature, out.after, out.name);
          break;
        }
        case "signoff":
          r.signOff(action.intent, action.references ?? []);
          break;
        case "request-changes":
          r.requestChanges(action.intent, action.note.trim() || "changes requested");
          break;
        case "accept":
          r.accept(action.change);
          break;
        default:
          throw new ApiError(400, `unknown action ${(action as { type: string }).type}`);
      }
      let p = r.done();
      if (translated) p = recordTranslatedRead(p, { by: who, from: translated.from, to: translated.to });
      let note: string | undefined;
      // A signed-off after screenshot is copied to the intent's reference/ folder (as `lastro review signoff` does).
      if (action.type === "signoff")
        for (const ref of action.references ?? []) {
          const to = join(dir, ref.replace("/after/", "/reference/"));
          mkdirSync(dirname(to), { recursive: true });
          copyFileSync(join(dir, ref), to);
        }
      // Fully reviewed: approve it, bound to the current features (as `lastro review` does).
      if (!pendingProposal(p).length && !p.hash) {
        const features = ws.features();
        if (baselineOf(features) === p.baseline) p = approveProposal(p, features);
        else note = `The features changed since ${p.id} was extracted: run \`lastro propose\` on its prose again before it can be approved.`;
      }
      save(p);
      return { proposal: p, ...(note ? { note } : {}) };
    });
  }

  /** A snapshot file under docs/ or a demonstration file under demonstrations/, never anything else in the workspace. */
  function file(path: string): { body: Buffer; type: string } {
    const full = resolve(dir, path);
    if (!["docs", "demonstrations"].some((d) => full.startsWith(resolve(dir, d) + sep)) || !existsSync(full)) throw new ApiError(404, `no snapshot ${path}`);
    const ext = full.slice(full.lastIndexOf(".") + 1).toLowerCase();
    const types: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", webm: "video/webm", json: "application/json; charset=utf-8" };
    return { body: readFileSync(full), type: types[ext] ?? "text/plain; charset=utf-8" };
  }

  /** Change the project's language for everyone: the app, the CLI and the AI steps read it from .lastro.yaml. */
  function setLanguage(tag: string): WorkspaceLanguage {
    if (!existsSync(dir) && !ws.exists()) throw new ApiError(404, `no Lastro workspace at ${dir}: run \`lastro init\``);
    if (typeof tag !== "string" || !isLanguageTag(tag)) throw new ApiError(400, `${String(tag)} is not a BCP 47 tag, such as en-US or pt-BR`);
    return languageOf(ws.setLanguage(tag));
  }

  return { dir, reviewer, snapshot, review, file, setLanguage };
}

const readBody = (req: IncomingMessage) =>
  new Promise<string>((ok, fail) => {
    let s = "";
    req.on("data", (c) => (s += c));
    req.on("end", () => ok(s));
    req.on("error", fail);
  });

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** A file of the built app, never outside its folder; the app itself (index.html) for any other path. */
function sendStatic(root: string, pathname: string, res: ServerResponse) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  let file = resolve(root, rel);
  if (file !== root && !file.startsWith(root + sep)) return send(res, 403, { error: "outside the app" });
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
  if (!existsSync(file)) return send(res, 404, { error: `the review app is not built in ${root}` });
  res.statusCode = 200;
  res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
  res.setHeader("cache-control", file.endsWith("index.html") ? "no-store" : "public, max-age=3600");
  res.end(readFileSync(file));
}

export interface ReviewHandlerOptions {
  /** Serve the built review app from this folder for every path outside /api/. Without it, those paths go to `next`. */
  app?: string;
}

/**
 * The review API (and, with `app`, the built app) as one request handler, for `node:http` or as Connect middleware
 * (Vite). `close()` stops its file watchers and event streams.
 */
export function createReviewHandler(dir: string, opts: ReviewHandlerOptions = {}) {
  const api = createReviewApi(dir);
  const ws = openWorkspace(dir);
  const app = opts.app ? resolve(opts.app) : undefined;
  const clients = new Set<ServerResponse>();
  const watchers = new Map<string, { w: FSWatcher; ino: number }>();
  let timer: NodeJS.Timeout | undefined;
  let wake: { was: string; every: NodeJS.Timeout } | undefined;

  /**
   * At most one change event per 120 ms, sent 120 ms after the first change: a stream of changes cannot hold it back.
   * The watches are refreshed there too, once per tick, since a check on every file event is too slow for a burst.
   */
  const notify = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      startWatching();
      for (const c of clients) c.write(`event: change\ndata: {}\n\n`);
    }, 120);
  };

  const inodeOf = (d: string) => {
    try {
      return statSync(d).ino;
    } catch {
      return undefined;
    }
  };

  /**
   * Watch the workspace and the folders that hold its entities, one directory at a time (a directory watch keeps
   * reporting its files while they are replaced or deleted). New folders are picked up at the next change. A folder deleted,
   * or replaced by another of the same name, gets a new watch: on Windows the old one fires without end, elsewhere it
   * goes silent.
   */
  function startWatching() {
    for (const [d, { w, ino }] of watchers) {
      if (inodeOf(d) === ino) continue;
      w.close();
      watchers.delete(d);
    }
    const features = ws.doc("features");
    const featureDirs = existsSync(features) ? readdirSync(features).filter((x) => !x.includes(".")).map((x) => join(features, x)) : [];
    const roots = [dir, ws.doc(), features, join(dir, "proposals")];
    for (const d of [...roots, ...featureDirs.flatMap((f) => [f, join(f, "proofs")]), ws.doc("models"), ws.doc("proposals")]) {
      const ino = watchers.has(d) ? undefined : inodeOf(d);
      if (ino === undefined) continue;
      let w: FSWatcher;
      try {
        w = watch(d, notify);
      } catch {
        continue; // deleted since the check: its parent's watch reports it when it comes back
      }
      w.on("error", () => {
        w.close();
        watchers.delete(d);
      });
      watchers.set(d, { w, ino });
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse, next?: () => void): Promise<void> {
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/api/")) {
      if (app && (req.method === "GET" || req.method === "HEAD")) return sendStatic(app, url.pathname, res);
      if (next) return next();
      return send(res, 404, { error: `no route ${req.method} ${url.pathname}` });
    }
    try {
      if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { dir, pid: process.pid });
      if (req.method === "GET" && url.pathname === "/api/workspace") return send(res, 200, api.snapshot());
      if (req.method === "GET" && url.pathname === "/api/files") {
        const f = api.file(url.searchParams.get("path") ?? "");
        res.writeHead(200, { "content-type": f.type, "cache-control": "no-store" });
        return void res.end(f.body);
      }
      if (req.method === "GET" && url.pathname === "/api/events") {
        startWatching();
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        res.write(": connected\n\n");
        clients.add(res);
        // A wait that dies writes no file: the pages learn of it from this check, made only while one is open.
        // The write time counts too: a state that came and went between two checks may be on a page already.
        const now = () => JSON.stringify([readWake(dir), statSync(join(dir, "plugin", "wake.json"), { throwIfNoEntry: false })?.mtimeMs]);
        wake ??= {
          was: now(),
          every: setInterval(() => {
            const is = now();
            if (is !== wake!.was) notify();
            wake!.was = is;
          }, 1000),
        };
        req.on("close", () => {
          clients.delete(res);
          if (clients.size) return;
          clearInterval(wake?.every);
          wake = undefined;
        });
        return;
      }
      if (req.method === "PUT" && url.pathname === "/api/language") {
        const body = JSON.parse((await readBody(req)) || "{}") as { language?: string };
        const out = api.setLanguage(body.language ?? "");
        notify();
        return send(res, 200, out);
      }
      const m = url.pathname.match(/^\/api\/proposals\/([^/]+)\/review$/);
      if (req.method === "POST" && m) {
        const body = JSON.parse((await readBody(req)) || "{}") as { action?: ReviewAction; translated?: { from: string; to: string } };
        if (!body.action) throw new ApiError(400, "missing action");
        // Every action is recorded as the reviewer this server found: the page does not say who it is.
        return send(res, 200, await api.review(decodeURIComponent(m[1]!), api.reviewer.reviewer, body.action, body.translated));
      }
      return send(res, 404, { error: `no route ${req.method} ${url.pathname}` });
    } catch (e) {
      // Errors read by people come in the project's language (P-013); unknown messages stay as they are.
      const lang = openWorkspace(dir).language().texts;
      if (e instanceof ApiError) return send(res, e.status, { error: localizeMessage(lang, e.message), ...e.extra });
      return send(res, 400, { error: localizeMessage(lang, (e as Error).message) });
    }
  }

  function close() {
    clearTimeout(timer);
    clearInterval(wake?.every);
    for (const { w } of watchers.values()) w.close();
    watchers.clear();
    for (const c of clients) c.end();
    clients.clear();
  }

  return { api, handle, close };
}

export interface ServeOptions {
  dir: string;
  /** A fixed port (fails when taken); without it, the first free port from `from`. */
  port?: number;
  /** The first port tried (default UI_PORT). */
  from?: number;
  /** The built app; default reviewAppDir(). */
  app?: string;
  /** Stop after this long without a request (default UI_IDLE_MS; 0 never stops). */
  idleMs?: number;
  /** Called once the server stopped by itself. */
  onIdle?: () => void;
}

function listen(server: Server, port: number): Promise<boolean> {
  return new Promise((ok, fail) => {
    const onError = (e: NodeJS.ErrnoException) => {
      server.off("listening", onListening);
      if (e.code === "EADDRINUSE" || e.code === "EACCES") ok(false);
      else fail(e);
    };
    const onListening = () => {
      server.off("error", onError);
      ok(true);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "127.0.0.1");
  });
}

/** Serves the review UI on 127.0.0.1 only. Resolves once it listens. */
export async function serveReview(opts: ServeOptions) {
  const dir = resolve(opts.dir);
  const app = resolve(opts.app ?? reviewAppDir());
  if (!existsSync(join(app, "index.html"))) throw new Error(`the review app is not built: no index.html in ${app}`);
  const handler = createReviewHandler(dir, { app });
  const idleMs = opts.idleMs ?? UI_IDLE_MS;
  let last = Date.now();
  const server = createServer((req, res) => {
    last = Date.now();
    void handler.handle(req, res);
  });
  const ports = opts.port ? [opts.port] : Array.from({ length: UI_PORTS }, (_, i) => (opts.from ?? UI_PORT) + i);
  let port: number | undefined;
  for (const p of ports) {
    if (await listen(server, p)) {
      port = p;
      break;
    }
  }
  if (port === undefined) {
    handler.close();
    const from = opts.from ?? UI_PORT;
    throw new Error(opts.port ? `port ${opts.port} is taken` : `no free port from ${from} to ${from + UI_PORTS - 1}`);
  }
  const close = () =>
    new Promise<void>((ok) => {
      clearInterval(idle);
      handler.close();
      server.close(() => ok());
      server.closeAllConnections();
    });
  const idle = setInterval(
    () => {
      if (idleExpired(last, Date.now(), idleMs)) void close().then(() => opts.onIdle?.());
    },
    Math.max(50, Math.min(60_000, Math.floor(idleMs / 4) || 60_000)),
  );
  if (!idleMs) clearInterval(idle);
  return { server, port, dir, url: (proposal?: string) => uiUrl(port!, proposal), close };
}

/** The workspace's running server, when ui.json names a live process. */
export function runningUi(dir: string): UiInfo | undefined {
  const f = uiFile(dir);
  if (!existsSync(f)) return undefined;
  try {
    const info = JSON.parse(readFileSync(f, "utf8")) as UiInfo;
    process.kill(info.pid, 0);
    return info;
  } catch {
    return undefined;
  }
}

/** Forgets the workspace's server, if ui.json still names `pid`. */
export function forgetUi(dir: string, pid: number) {
  const f = uiFile(dir);
  try {
    if ((JSON.parse(readFileSync(f, "utf8")) as UiInfo).pid === pid) unlinkSync(f);
  } catch {
    /* already gone */
  }
}
