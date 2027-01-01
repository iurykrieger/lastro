// What the desktop app (apps/desktop) decides, as subjects Lastro can prove: the rules the app runs
// (crates/lastro-core/src/host/desktop.rs), on throwaway repositories and real servers, the release workflow that ships
// it, and the UI tests that keep the rest true. The models are in docs/models/M-dk_*.json.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { native } from "../dist/src/tools.js";
import { freePort, serve } from "./server.mjs";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));
const rule = (name, input = {}) => native("desktop", name, input);
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" });

async function inFolder(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-desktop-"));
  try {
    return await f(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

function repository(at, lastro = true) {
  mkdirSync(at, { recursive: true });
  git(at, "init", "-q");
  git(at, "commit", "-q", "--allow-empty", "-m", "start");
  if (lastro) writeFileSync(join(at, ".lastro.yaml"), "language: en-US\n");
  return at;
}

/** I2: what the app does with who it finds on the server's port. */
export const server = ({ found }) =>
  inFolder(async (root) => {
    const folder = repository(join(root, "ours"));
    const port = await freePort();
    let close = () => undefined;
    if (found === "other-program") {
      const other = createServer((_, res) => res.end("<h1>Another program</h1>"));
      await new Promise((ok) => other.listen(port, "127.0.0.1", ok));
      close = () => new Promise((ok) => (other.closeAllConnections(), other.close(ok)));
    } else if (found !== "nobody") {
      const dir = found === "this-repository" ? folder : repository(join(root, "other"));
      const app = join(root, "app");
      mkdirSync(app);
      writeFileSync(join(app, "index.html"), "<!doctype html><title>Lastro review</title>");
      const before = process.env.LASTRO_REVIEW_APP;
      process.env.LASTRO_REVIEW_APP = app;
      try {
        close = (await serve({ hub: true, dir: join(dir, ".lastro"), port })).close;
      } finally {
        if (before === undefined) delete process.env.LASTRO_REVIEW_APP;
        else process.env.LASTRO_REVIEW_APP = before;
      }
    }
    try {
      const d = rule("server", { folder, port });
      return { uses: d.does === "use", starts: d.does === "start", says: d.by ?? "nothing", offersRetry: d.does === "say" };
    } finally {
      await close();
    }
  });

/** I2: a server that died, and quitting the app. */
export const serverLife = ({ startedByApp, event }) => ({
  startsAgain: event === "server-died" && rule("startsAgain", { startedByApp }),
  stops: event === "quit" && rule("stopsOnQuit", { startedByApp }),
});

/** I3: which folders the app takes and keeps. */
export { repository_ as repository };
const repository_ = ({ folder }) =>
  inFolder((root) => {
    const at = join(root, "chosen");
    if (folder === "not-git") mkdirSync(at);
    else repository(at, folder === "lastro-here");
    if (folder === "lastro-in-other-worktree") {
      git(at, "worktree", "add", "-q", join(root, "other"));
      writeFileSync(join(root, "other", ".lastro.yaml"), "language: en-US\n");
    }
    const settings = join(root, "settings.json");
    const d = rule("choose", { settings, folder: at });
    return { accepted: d.accepted, kept: rule("chosen", { settings }) === at, why: d.why ?? "none" };
  });

/** I3: when the app asks for the folder. */
export const firstOpen = ({ kept }) =>
  inFolder((root) => {
    const settings = join(root, "settings.json");
    if (kept !== "nothing") {
      rule("choose", { settings, folder: repository(join(root, "chosen")) });
      if (kept === "folder-gone") rmSync(join(root, "chosen"), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
    return { asks: !rule("chosen", { settings }) };
  });

/** I4: the window after each event; showing it loads no page. */
export const windowEvent = ({ event }) => {
  const does = rule("window", { event });
  return { running: does !== "quit", visible: does === "show", samePage: ["show", "hide"].includes(does) };
};

/** I5: starting with Windows, before and after the menu's item is used. */
export const start = ({ by, setting, toggled }) => {
  const now = rule("startsWithWindows", { settings: setting === "never-changed" ? {} : { startWithWindows: setting === "on" } });
  return {
    startsWithWindows: toggled ? rule("startsWithWindows", { settings: { startWithWindows: !now } }) : now,
    opensWindow: rule("opensWindow", { args: by === "windows" ? [rule("hiddenFlag")] : [] }),
  };
};

/** I6: what Windows tells when a proposal goes from `before` things waiting to `now`. */
export const notice = ({ before, now, screen, otherWaits }) => {
  const url = "w/tree/#/proposals/target";
  const waiting = [{ slug: "target", name: "The target", intents: now - Math.trunc(now / 2), decisions: Math.trunc(now / 2), url }];
  if (otherWaits) waiting.push({ slug: "target-two", name: "Another", intents: 1, decisions: 0, url: "w/tree/#/proposals/target-two" });
  const at = { closed: "", "other-page": "http://127.0.0.1:5170/w/tree/#/proposals/target-two", "that-proposal": "http://127.0.0.1:5170/w/tree/#/proposals/target/intents" }[screen];
  const d = rule("notices", { seen: { target: before, "target-two": 1 }, waiting, screen: at });
  const mine = d.notices.find((n) => n.name === "The target");
  return { notices: d.notices.length, count: mine?.count ?? 0, named: !!mine, opensProposal: mine?.url === url, marked: d.marked };
};

/** I7: what happens with a release. */
export const update = ({ newer, answer, signatureOk }) => {
  const does = rule("update", { newer, answer: { none: null, yes: true, no: false }[answer], signatureOk });
  return { asks: does === "ask", installs: does === "install", refuses: does === "refuse" };
};

/** I7: when the app looks for a new version. */
export const updateCheck = ({ event, hours }) => ({ checks: rule("checks", event === "opening" ? {} : { hours }) });

// I7: the steps only GitHub and the installer's builder run.
const text = (f) => readFileSync(join(REPO, f), "utf8").replaceAll("\r\n", "\n");
const RELEASE = {
  "installer-in-release": () => /\n {2}desktop:\n[\s\S]*needs: release[\s\S]*npm run bundle -w @lastro\/desktop[\s\S]*-setup\.exe"[\s\S]*gh release upload "\$v" "\$setup"/.test(text(".github/workflows/release.yml")),
  "signature-in-release": () => /TAURI_SIGNING_PRIVATE_KEY: \$\{\{ secrets\.[A-Z_]+ \}\}[\s\S]*--rawfile signature "\$setup\.sig"[\s\S]*gh release upload "\$v" [^\n]*"\$setup\.sig" latest\.json/.test(text(".github/workflows/release.yml")),
  "installs-for-the-user-only": () => JSON.parse(text("apps/desktop/tauri.conf.json")).bundle.windows.nsis.installMode === "currentUser",
};
export const release = ({ step }) => ({ present: RELEASE[step]() });

const TESTS = {
  "opens-the-server-home": ["app", "the window shows the home of the repository's review server"],
  "outside-link-in-browser": ["app", "a link outside the server opens in the default browser"],
  "says-it-is-starting": ["app", "with no server, the window says one is starting and then shows its home"],
  "busy-port-offers-retry": ["pages", "a busy port says by whom and offers to try again"],
  "asks-for-the-folder": ["pages", "the first time, it asks for the repository's folder"],
  "refused-folder-says-why": ["pages", "a refused folder says why"],
  "close-hides-and-returns": ["app", "closing the window keeps the app, and opening it again shows the same page"],
};
export const uiTests = ({ test }) => {
  const [file, name] = TESTS[test];
  const spec = join(REPO, "apps", "desktop", "e2e", `${file}.spec.ts`);
  return { present: existsSync(spec) && readFileSync(spec, "utf8").includes(`test("${name}"`) };
};
