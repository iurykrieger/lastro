/**
 * The persistent review server of a repository (`lastro ui --hub`, P-persistent-review-server): one server on a fixed
 * port that never stops by itself and serves every git worktree of the repository that has a `.lastro/` workspace.
 *
 *   GET  /                 the worktrees with their open proposals, each linked to its page, newest first
 *   GET  /api/hub          { hub: true, repo, pid }: which repository this server serves
 *   *    /w/<folder>/...   the review app and API of that worktree, as `lastro ui` serves one workspace
 *
 * The worktree list is read again on every request, so a worktree added later shows up and a removed one is gone.
 */
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { basename, join, resolve } from "node:path";
import { openWorkspace } from "../workspace.js";
import { createReviewHandler, reviewAppDir } from "./server.js";

/** The port the persistent server listens on (LASTRO_HUB_PORT changes it, for tests). */
export const HUB_PORT = 5170;
export const hubPort = () => Number(process.env.LASTRO_HUB_PORT || HUB_PORT);

/** A proposal's page on the persistent server, for the worktree in folder `name`. */
export const hubUrl = (port: number, name: string, proposal?: string) =>
  `http://127.0.0.1:${port}/w/${encodeURIComponent(name)}/#/proposals${proposal ? `/${encodeURIComponent(proposal)}` : ""}`;

const git = (cwd: string, args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim();

/** The repository a folder belongs to: its git common dir, the same for every worktree; undefined outside git. */
export function repoOf(dir: string): string | undefined {
  try {
    return resolve(git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"]));
  } catch {
    return undefined;
  }
}

export interface Worktree {
  /** The worktree's folder name: its address on the persistent server. */
  name: string;
  path: string;
  /** Its `.lastro/` workspace. */
  dir: string;
}

/** The repository's worktrees (the main checkout first) that have a `.lastro/` workspace. */
export function worktreesOf(root: string): Worktree[] {
  let out: string;
  try {
    out = git(root, ["worktree", "list", "--porcelain"]);
  } catch {
    return [];
  }
  return out
    .split(/\r?\n/)
    .filter((l) => l.startsWith("worktree "))
    .map((l) => resolve(l.slice("worktree ".length)))
    .map((path) => ({ name: basename(path), path, dir: join(path, ".lastro") }))
    .filter((w) => existsSync(join(w.path, ".lastro.yaml")));
}

const TEXTS = {
  "en-US": { title: "Lastro review", none: "No open proposals.", empty: "No worktree with a Lastro workspace." },
  "pt-BR": { title: "Revisão Lastro", none: "Nenhuma proposta aberta.", empty: "Nenhuma worktree com workspace Lastro." },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The worktree's open proposals (neither applied nor closed), newest first by the time their file last changed. */
export function openProposals(w: Worktree): { id: string; name: string; href: string }[] {
  const ws = openWorkspace(w.dir);
  const mtime = (id: string) => {
    try {
      return statSync(join(w.dir, "proposals", `${id}.json`)).mtimeMs;
    } catch {
      return 0;
    }
  };
  return ws
    .proposals()
    // Only proposals: other JSON files there (older layouts) have no id.
    .filter((p) => typeof p.id === "string" && p.status !== "applied" && p.status !== "closed")
    .map((p) => ({ id: p.id, name: p.name ?? "", t: mtime(p.id) }))
    .sort((a, b) => b.t - a.t)
    .map(({ id, name }) => ({ id, name, href: `w/${encodeURIComponent(w.name)}/#/proposals/${encodeURIComponent(id)}` }));
}

function home(root: string, trees: Worktree[]): string {
  let lang: keyof typeof TEXTS = "en-US";
  try {
    lang = openWorkspace(join(root, ".lastro")).language().texts as keyof typeof TEXTS;
  } catch {
    /* no workspace at the root: English */
  }
  const t = TEXTS[lang] ?? TEXTS["en-US"];
  const sections = trees.map((w) => {
    let ps: ReturnType<typeof openProposals> = [];
    try {
      ps = openProposals(w);
    } catch {
      /* a workspace it cannot read lists nothing */
    }
    const items = ps.length ? ps.map((p) => `<li><a href="${p.href}">${esc(p.id)}</a> ${esc(p.name)}</li>`).join("") : `<li class="none">${t.none}</li>`;
    return `<section data-worktree="${esc(w.name)}"><h2><a href="w/${encodeURIComponent(w.name)}/">${esc(w.name)}</a></h2><ul>${items}</ul></section>`;
  });
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta http-equiv="refresh" content="30"><title>${t.title}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#111}h1{font-size:1.4rem}h2{font-size:1rem;margin:1.5rem 0 .25rem}a{color:#2563eb}ul{margin:0;padding-left:1.2rem}.none{color:#666;list-style:none;margin-left:-1.2rem}@media(prefers-color-scheme:dark){body{background:#0a0a0a;color:#eee}.none{color:#999}a{color:#60a5fa}}</style>
<h1>${t.title}</h1>${sections.join("") || `<p>${t.empty}</p>`}</html>`;
}

export interface HubOptions {
  /** A folder of the repository (default: the current one). */
  root?: string;
  /** Default hubPort(). Fails when taken: the address must stay the same. */
  port?: number;
  /** The built app; default reviewAppDir(). */
  app?: string;
}

/** Serves every worktree's review UI on 127.0.0.1, on one fixed port, until closed. */
export async function serveHub(opts: HubOptions = {}) {
  const root = resolve(opts.root ?? process.cwd());
  const repo = repoOf(root);
  if (!repo) throw new Error(`${root} is not in a git repository`);
  const app = resolve(opts.app ?? reviewAppDir());
  if (!existsSync(join(app, "index.html"))) throw new Error(`the review app is not built: no index.html in ${app}`);
  const port = opts.port ?? hubPort();
  const handlers = new Map<string, ReturnType<typeof createReviewHandler>>();

  const handle = (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://x");
    const trees = worktreesOf(root);
    // Forget the workspaces of worktrees that are gone.
    for (const [dir, h] of handlers) if (!trees.some((w) => w.dir === dir)) (h.close(), handlers.delete(dir));
    if (url.pathname === "/api/hub") return json(res, 200, { hub: true, repo, pid: process.pid });
    if (url.pathname === "/" || url.pathname === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return void res.end(home(root, trees));
    }
    const m = url.pathname.match(/^\/w\/([^/]+)(\/.*)?$/);
    const w = m ? trees.find((t) => t.name === decodeURIComponent(m[1]!)) : undefined;
    if (!m || !w) return json(res, 404, { error: `no worktree ${m ? decodeURIComponent(m[1]!) : url.pathname}` });
    // The app's paths are relative: the worktree's address needs its trailing slash.
    if (!m[2]) {
      res.writeHead(301, { location: `/w/${m[1]}/${url.search}` });
      return void res.end();
    }
    let h = handlers.get(w.dir);
    if (!h) handlers.set(w.dir, (h = createReviewHandler(w.dir, { app })));
    req.url = m[2] + url.search;
    void h.handle(req, res);
  };

  // A persistent server outlives any one bad request: an error answers 500 instead of stopping it.
  const server = createServer((req, res) => {
    try {
      handle(req, res);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: (e as Error).message });
      else res.end();
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once("error", (e: NodeJS.ErrnoException) => fail(e.code === "EADDRINUSE" || e.code === "EACCES" ? new Error(`port ${port} is taken`) : e));
    server.listen(port, "127.0.0.1", () => ok());
  });
  const close = () =>
    new Promise<void>((ok) => {
      for (const h of handlers.values()) h.close();
      handlers.clear();
      server.close(() => ok());
      server.closeAllConnections();
    });
  return { server, port, repo, root, close };
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

/** The persistent server for `dir`'s repository, when one answers on its port: its port and pid. */
export async function runningHub(dir: string, port = hubPort()): Promise<{ port: number; pid: number; name: string } | undefined> {
  const repo = repoOf(dir);
  if (!repo) return undefined;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/hub`, { signal: AbortSignal.timeout(2000) });
    const body = (await r.json()) as { hub?: boolean; repo?: string; pid?: number };
    if (!r.ok || body.hub !== true || body.repo !== repo) return undefined;
    // The worktree the workspace lives in: its top-level folder.
    const top = resolve(git(dir, ["rev-parse", "--show-toplevel"]));
    if (resolve(dir) !== join(top, ".lastro")) return undefined;
    return { port, pid: body.pid!, name: basename(top) };
  } catch {
    return undefined;
  }
}
