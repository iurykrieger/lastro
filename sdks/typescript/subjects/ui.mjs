// `lastro ui` (F-076, P-012) as subjects Lastro can prove: the real review server (`lastro ui`, one program) and the
// real CLI, on throwaway workspaces, with a stand-in for the
// built review app. The models are in .lastro/models/.
import "./commands.mjs";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { native } from "../dist/src/tools.js";
import { createReviewApi } from "../dist/src/workspace.js";
import { serve, uiFile } from "./server.mjs";

const SDK = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(SDK, "..", "..");

function app() {
  const dir = mkdtempSync(join(tmpdir(), "lastro-ui-app-"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Lastro review</title>");
  return dir;
}

async function withWorkspace(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-ui-subject-"));
  const lastro = join(root, ".lastro");
  const saved = { app: process.env.LASTRO_REVIEW_APP, idle: process.env.LASTRO_UI_IDLE_MS };
  process.env.LASTRO_REVIEW_APP = app();
  process.env.LASTRO_UI_IDLE_MS = "60000";
  const pids = new Set();
  try {
    await main(["init", "--dir", lastro]);
    return await f(root, lastro, pids);
  } finally {
    for (const pid of pids) {
      try {
        process.kill(pid);
      } catch {
        /* stopped */
      }
    }
    if (saved.app === undefined) delete process.env.LASTRO_REVIEW_APP;
    else process.env.LASTRO_REVIEW_APP = saved.app;
    if (saved.idle === undefined) delete process.env.LASTRO_UI_IDLE_MS;
    else process.env.LASTRO_UI_IDLE_MS = saved.idle;
    removeTemp(root);
  }
}

// A killed server can hold its working folder for a moment on Windows; a leftover temp folder is harmless.
function removeTemp(dir) {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  } catch {
    // left in the temp folder
  }
}

const occupy = (port) =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(port, "127.0.0.1", () => ok(s));
  });

// I2: the first free port, counted from 5175, on 127.0.0.1 only. The run counts from a high port, so a review server
// already open on this machine does not change the answer, and reports the port as counted from the default one.
export async function uiPort({ taken }) {
  // Below 50000, where Windows reserves ranges of ports that nobody can open.
  const from = 47175 + Math.floor(Math.random() * 47) * 60;
  const blockers = [];
  for (let i = 0; i < taken; i++) blockers.push(await occupy(from + i));
  try {
    const [address, port] = native("uiPort", from).split(":");
    return { port: native("uiDefaults").port + (Number(port) - from), loopback: address === "127.0.0.1" };
  } finally {
    for (const b of blockers) b.close();
  }
}

// I2, I3: `lastro ui` prints the page and the server's pid; a second one reuses the server ui.json names, when it answers.
export async function uiReuse({ recorded, answers }) {
  return withWorkspace(async (root, lastro, pids) => {
    if (recorded && answers) {
      const first = await main(["ui", "--dir", lastro]);
      pids.add(first.body.pid);
    } else if (recorded) {
      // ui.json names a live process (this one) on a port where nothing answers.
      const closed = await occupy(0);
      const port = closed.address().port;
      closed.close();
      mkdirSync(dirname(uiFile(lastro)), { recursive: true });
      writeFileSync(uiFile(lastro), JSON.stringify({ url: `http://127.0.0.1:${port}/#/proposals`, port, pid: process.pid, dir: lastro, startedAt: new Date(0).toISOString() }));
    }
    const r = await main(["ui", "--dir", lastro]);
    if (typeof r.body.pid === "number") pids.add(r.body.pid);
    const info = JSON.parse(readFileSync(uiFile(lastro), "utf8"));
    return {
      reused: r.body.reused === true,
      printsAddress: r.code === 0 && /^http:\/\/127\.0\.0\.1:\d+\/#\/proposals$/.test(r.body.url) && r.body.pid === info.pid && r.body.url.startsWith(`http://127.0.0.1:${info.port}/`),
    };
  });
}

// I4: the server stops once it has gone 30 minutes without a request.
export function uiIdle({ minutes }) {
  return { stops: native("uiIdle", minutes * 60_000), idleMinutes: native("uiDefaults").idleMs / 60_000 };
}

// I1: the lastro package ships the built review app (npm's `files` in sdks/typescript/package.json).
export function packageFiles({ file }) {
  const pkg = JSON.parse(readFileSync(join(SDK, "package.json"), "utf8"));
  return { shipped: pkg.files.some((f) => file === f || file.startsWith(`${f}/`)) };
}

// I10: the UI records each action with the reviewer's own name (by default LASTRO_REVIEWER), never an agent's.
const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const EXTRACTION = {
  name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: "Return the input unchanged.", replaces: [], views: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};
export async function uiReviewer({ name }) {
  return withWorkspace(async (root, lastro) => {
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "prose.md"), "Return the input unchanged.\n");
    await main(["init", "--model", join(root, "model.json"), "--dir", lastro]);
    const first = await main(["propose", join(root, "prose.md"), "--as", "ana", "--dir", lastro, "--llm", "handoff"]);
    writeFileSync(first.body.answer, JSON.stringify(EXTRACTION));
    await main(["propose", join(root, "prose.md"), "--as", "ana", "--dir", lastro, "--llm", "handoff"]);
    const saved = process.env.LASTRO_REVIEWER;
    process.env.LASTRO_REVIEWER = name;
    try {
      const api = createReviewApi(lastro);
      const defaultFromEnv = api.snapshot().reviewer === name;
      let recorded = false;
      try {
        const r = await api.review("echo", api.snapshot().reviewer, { type: "approve", intent: "echo.I1" });
        recorded = (r.proposal.intents[0].approvals ?? []).includes(name);
      } catch {
        recorded = false;
      }
      return { recorded, defaultFromEnv };
    } finally {
      if (saved === undefined) delete process.env.LASTRO_REVIEWER;
      else process.env.LASTRO_REVIEWER = saved;
    }
  });
}

// I13: the tests that keep this true exist: the plugin's, through the real CLI, and the review app's, against `lastro ui`.
const TESTS = {
  "plugin-opens-once": [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /test\("a new proposal opens in the review UI once; another command does not open it again, a re-extraction does"/],
  "plugin-system-browser": [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /test\("without a browser of the agent's own, the hook opens the page in the system's browser"/],
  "plugin-falls-back": [join(REPO, "plugins", "lastro", "test", "plugin.test.mjs"), /test\("when the review UI cannot start, the review falls back to the chat/],
  "review-app-on-lastro-ui": [join(REPO, "apps", "review", "playwright.config.ts"), /command: `[^`]*dist\/src\/cli\.js ui --serve /],
};
export function uiTests({ test }) {
  const [file, pattern] = TESTS[test];
  return { present: existsSync(file) && pattern.test(readFileSync(file, "utf8")) };
}

// live-update-survives-recreated-folders: the review server's live updates (/api/events) on a real workspace. Each
// run starts the real server, connects to the event stream, and counts the `change` events and when they arrive.
async function withLiveServer(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-ui-live-"));
  const lastro = join(root, ".lastro");
  await main(["init", "--dir", lastro]);
  const features = join(root, "docs", "features");
  const proofs = join(features, "f", "proofs");
  mkdirSync(proofs, { recursive: true });
  const proposals = join(lastro, "proposals");
  mkdirSync(proposals, { recursive: true });
  const saved = process.env.LASTRO_REVIEW_APP;
  process.env.LASTRO_REVIEW_APP = app();
  const server = await serve({ dir: lastro });
  const events = [];
  const req = http.get({ host: "127.0.0.1", port: server.port, path: "/api/events" });
  const res = await new Promise((ok) => req.on("response", ok));
  res.setEncoding("utf8");
  res.on("data", (chunk) => {
    for (const _ of chunk.matchAll(/event: change/g)) events.push(performance.now());
  });
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  try {
    await wait(300);
    return await f({ features, proofs, proposals, events, wait });
  } finally {
    req.destroy();
    await server.close();
    if (saved === undefined) delete process.env.LASTRO_REVIEW_APP;
    else process.env.LASTRO_REVIEW_APP = saved;
    removeTemp(root);
  }
}

export async function uiLiveRewatch({ folder }) {
  return withLiveServer(async ({ features, proofs, events, wait }) => {
    if (folder === "deleted-and-recreated") {
      rmSync(join(features, "f"), { recursive: true, force: true });
      await wait(300);
      mkdirSync(proofs, { recursive: true });
    }
    await wait(500);
    events.length = 0;
    writeFileSync(join(proofs, "x.json"), "{}\n");
    for (let t = 0; t < 20 && !events.length; t++) await wait(100);
    return { changeSent: events.length > 0 };
  });
}

export async function uiLiveThrottle({ writes }) {
  return withLiveServer(async ({ proposals, events, wait }) => {
    const file = join(proposals, "x.runs.jsonl");
    events.length = 0;
    const start = performance.now();
    if (writes === "single") writeFileSync(file, "{}\n");
    else if (writes === "burst") for (let i = 0; i < 10; i++) appendFileSync(file, "{}\n");
    else for (let i = 0; i < 50; i++, await wait(30)) appendFileSync(file, "{}\n");
    await wait(800);
    const first = events[0];
    const spaced = events.every((t, i) => i === 0 || t - events[i - 1] >= 100);
    return { events: Math.min(events.length, 10), firstWithin: first !== undefined && first - start <= 270, spaced };
  });
}


// I4 of dotnet-ui-windows-quotes: with spaces in the folder or in the program's path, a second `lastro ui` reuses the server.
export { uiQuotes } from "./packages.mjs";
