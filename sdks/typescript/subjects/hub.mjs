// The repository's persistent review server (`lastro ui --hub`, P-persistent-review-server) as subjects Lastro can
// prove: the real server (dist/src/ui/hub.js) and the real CLI, on throwaway git repositories with worktrees, with a
// stand-in for the built review app. The models are in docs/models/.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { HUB_PORT, hubPort, hubUrl, serveHub } from "../dist/src/ui/hub.js";
import { serveReview } from "../dist/src/ui/server.js";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));

function app(root) {
  const dir = join(root, "app");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Lastro review</title>");
  return dir;
}

const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" });

/** A throwaway repository: `main` (the main checkout) with a workspace, and worktrees named in `trees` (true: with one). */
async function withRepo(trees, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-hub-"));
  const main_ = join(root, "main");
  mkdirSync(main_);
  git(main_, "init", "-q");
  git(main_, "commit", "-q", "--allow-empty", "-m", "start");
  const saved = { app: process.env.LASTRO_REVIEW_APP, idle: process.env.LASTRO_UI_IDLE_MS, hub: process.env.LASTRO_HUB_PORT };
  process.env.LASTRO_REVIEW_APP = app(root);
  process.env.LASTRO_UI_IDLE_MS = "60000";
  const stop = [];
  const add = async (name, workspace = true) => {
    git(main_, "worktree", "add", "-q", join(root, name));
    if (workspace) await main(["init", "--dir", join(root, name, ".lastro")]);
    return join(root, name);
  };
  try {
    await main(["init", "--dir", join(main_, ".lastro")]);
    for (const [name, ws] of Object.entries(trees)) await add(name, ws);
    return await f({ root, main: main_, add, stop, app: process.env.LASTRO_REVIEW_APP });
  } finally {
    for (const s of stop) await s();
    for (const [k, v] of [["LASTRO_REVIEW_APP", saved.app], ["LASTRO_UI_IDLE_MS", saved.idle], ["LASTRO_HUB_PORT", saved.hub]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(root, { recursive: true, force: true });
  }
}

const freePort = () =>
  new Promise((ok) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

const occupy = (port) =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(port, "127.0.0.1", () => ok(s));
  });

async function hub(r, root = r.main) {
  const s = await serveHub({ root, port: await freePort(), app: r.app });
  r.stop.push(() => s.close());
  return s;
}

// I-01: the fixed port (5170 by default), on 127.0.0.1 only; a taken port fails saying so, and it never stops by itself.
export async function hubPort_({ free }) {
  return withRepo({}, async (r) => {
    const port = await freePort();
    const blocker = free ? undefined : await occupy(port);
    // An idle limit of 1 ms for the other server: the persistent one must not use it.
    process.env.LASTRO_UI_IDLE_MS = "1";
    delete process.env.LASTRO_HUB_PORT;
    try {
      const s = await serveHub({ root: r.main, port, app: r.app });
      r.stop.push(() => s.close());
      await new Promise((ok) => setTimeout(ok, 300));
      return { listens: true, samePort: s.port === port, loopback: s.server.address().address === "127.0.0.1", failsSayingTaken: false, defaultPort: hubPort(), stopsWhenIdle: !s.server.listening };
    } catch (e) {
      return { listens: false, samePort: false, loopback: false, failsSayingTaken: e.message === `port ${port} is taken`, defaultPort: HUB_PORT, stopsWhenIdle: false };
    } finally {
      blocker?.close();
    }
  });
}
export { hubPort_ as hubPort };

// I-02, I-03: which folders the persistent server serves, read again on every request.
export async function hubWorktrees({ folder }) {
  return withRepo({ wt: true, bare: false, gone: true }, async (r) => {
    const s = await hub(r);
    if (folder === "added-after-start") await r.add("late");
    if (folder === "removed-after-start") git(r.main, "worktree", "remove", "--force", join(r.root, "gone"));
    const name = { "main-checkout": basename(r.main), worktree: "wt", "added-after-start": "late", "removed-after-start": "gone", "worktree-without-lastro": "bare", "not-a-worktree": "nope" }[folder];
    const res = await fetch(`http://127.0.0.1:${s.port}/w/${name}/api/health`);
    const body = await res.json();
    return { served: res.status === 200 && typeof body.dir === "string" && body.dir.endsWith(join(name, ".lastro")), notFound: res.status === 404 };
  });
}

// I-03: a worktree's routes on the persistent server answer as the server of that one workspace does.
const ROUTES = {
  app: ["GET", ""],
  workspace: ["GET", "api/workspace"],
  review: ["POST", "api/proposals/P-none/review", JSON.stringify({ action: { type: "approve", intent: "P-none.I-01" } })],
  files: ["GET", "api/files?path=config.json"],
  events: ["GET", "api/events"],
  health: ["GET", "api/health"],
};
async function answer(base, [method, path, body]) {
  const ac = new AbortController();
  const res = await fetch(base + path, { method, body, signal: ac.signal, headers: body ? { "content-type": "application/json" } : {} });
  // The event stream never ends: its first event is the answer.
  const text = path === "api/events" ? new TextDecoder().decode((await res.body.getReader().read()).value) : await res.text();
  ac.abort();
  return { status: res.status, type: res.headers.get("content-type"), text: text.replace(/"pid":\d+/, '"pid":0') };
}
export async function hubRoutes({ route }) {
  return withRepo({ wt: true }, async (r) => {
    const h = await hub(r);
    const dir = join(r.root, "wt", ".lastro");
    const one = await serveReview({ dir, app: r.app, port: await freePort(), idleMs: 0 });
    r.stop.push(() => one.close());
    const a = await answer(`http://127.0.0.1:${h.port}/w/wt/`, ROUTES[route]);
    const b = await answer(`http://127.0.0.1:${one.port}/`, ROUTES[route]);
    return { sameAsSingleServer: JSON.stringify(a) === JSON.stringify(b) };
  });
}

// I-04: the home page lists the open proposals (neither applied nor closed), each linked, newest first.
const proposal = (id, status) => ({ lastro: "proposal/v1", id, slug: id.slice(2).toLowerCase(), name: `Proposal ${id}`, status, intents: [], features: [], decisions: [], threads: [], notPromised: [], proofs: [] });
export async function hubHome({ status }) {
  return withRepo({}, async (r) => {
    const dir = join(r.main, ".lastro", "proposals");
    mkdirSync(dir, { recursive: true });
    const put = (id, st, seconds) => {
      const f = join(dir, `${id}.json`);
      writeFileSync(f, JSON.stringify(proposal(id, st)));
      utimesSync(f, seconds, seconds);
    };
    put("P-TARGET", status, 1_000_000);
    put("P-OLDER", "open", 2_000_000);
    put("P-NEWER", "open", 3_000_000);
    const s = await hub(r);
    const html = await (await fetch(`http://127.0.0.1:${s.port}/`)).text();
    const name = basename(r.main);
    return {
      listed: html.includes(">P-TARGET<"),
      linksToPage: html.includes(`href="w/${name}/#/proposals/P-TARGET"`),
      newestFirst: html.indexOf(">P-NEWER<") >= 0 && html.indexOf(">P-NEWER<") < html.indexOf(">P-OLDER<"),
    };
  });
}

// I-05: `lastro ui` prints the page on the persistent server exactly when it answers for this repository.
export async function uiHubFirst({ hubUp, sameRepo }) {
  return withRepo({ wt: true }, async (r) => {
    let port = await freePort();
    if (hubUp) {
      let root = r.main;
      if (!sameRepo) {
        root = join(r.root, "other");
        mkdirSync(root);
        git(root, "init", "-q");
      }
      port = (await hub(r, root)).port;
    }
    process.env.LASTRO_HUB_PORT = String(port);
    const out = await main(["ui", "--dir", join(r.root, "wt", ".lastro")]);
    const own = out.body.hub !== true && typeof out.body.pid === "number";
    if (own) r.stop.push(() => void process.kill(out.body.pid));
    return {
      hub: out.body.hub === true,
      hubAddress: out.body.url === hubUrl(port, "wt"),
      ownServer: own && out.body.port !== port,
      printsPid: typeof out.body.pid === "number",
    };
  });
}

// I-03, I-04: the review app's UI tests that keep this true exist.
const SPEC = join(REPO, "apps", "review", "e2e", "hub.spec.ts");
const TESTS = {
  "home-lists-open-proposals": /test\("the persistent server's home lists every worktree's open proposals, each linked to its page"/,
  "worktree-page-reviews": /test\("a worktree's page on the persistent server reviews that worktree's workspace"/,
};
export function hubTests({ test }) {
  return { present: existsSync(SPEC) && TESTS[test].test(readFileSync(SPEC, "utf8")) };
}
