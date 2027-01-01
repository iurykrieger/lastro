import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Page } from "@playwright/test";
import { HUB_REPO, resetHub, resetWorkspace } from "../../review/e2e/fixture";

// The real app on Windows: its window is a WebView2, which Playwright drives through its debugging port. Every test has
// a folder of its own for the app's settings, with starting with Windows off, and ports of its own: the machine keeps nothing.
test.skip(process.platform !== "win32", "the app is for Windows");

const TARGET = fileURLToPath(new URL("../../../target/release/", import.meta.url));
const APP = join(TARGET, "lastro-desktop.exe");

let dir: string;
let port: number;
let debug: number;
let started: ChildProcess[] = [];
/** What each program wrote and how it ended: shown when a test fails. */
let said = "";

const freePort = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
const base = () => `http://127.0.0.1:${port}/`;
const serves = () => fetch(`${base()}api/hub`).then(async (r) => (await r.json()) as { pid: number }, () => undefined);

/** Asks Windows about the app's window, by its title: whether it is in sight, after closing it as its X does when told to. */
function inSight(app: ChildProcess, close = false) {
  const script = `
    Add-Type -Namespace W -Name U -MemberDefinition @'
      [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string type, string title);
      [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
      [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
      [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr w, uint message, IntPtr a, IntPtr b);
'@
    $w = [IntPtr]::Zero; $of = 0
    do { $w = [W.U]::FindWindowEx([IntPtr]::Zero, $w, [NullString]::Value, 'Lastro'); [void][W.U]::GetWindowThreadProcessId($w, [ref]$of) } while ($w -ne [IntPtr]::Zero -and $of -ne ${app.pid})
    if ($w -eq [IntPtr]::Zero) { throw 'the app has no window' }
    ${close ? "[void][W.U]::PostMessage($w, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)" : ""}
    [W.U]::IsWindowVisible($w)`;
  return execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim() === "True";
}

function run(...args: string[]) {
  const env = {
    ...process.env,
    LASTRO_DESKTOP_DIR: dir,
    LASTRO_HUB_PORT: String(port),
    LASTRO_DESKTOP_BROWSER: join(dir, "browser.cmd"),
    LASTRO_DESKTOP_DEBUG_PORT: String(debug),
  };
  const app = spawn(APP, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  const named = `lastro-desktop ${args.join(" ")} (${app.pid})`;
  for (const out of [app.stdout, app.stderr]) out.on("data", (d) => (said += `${named}: ${d}`));
  app.on("exit", (code, signal) => (said += `${named} ended: ${code ?? signal}\n`));
  started.push(app);
  return app;
}

async function window(): Promise<Page> {
  let found: Page | undefined;
  await expect(async () => {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${debug}`, { timeout: 2000 });
    found = browser.contexts()[0]?.pages()[0];
    expect(found).toBeTruthy();
  }).toPass({ timeout: 30_000 });
  return found!;
}

async function quit(app: ChildProcess) {
  const ended = new Promise((ok) => app.once("exit", ok));
  run("--quit");
  await ended;
}

test.beforeAll(() => {
  expect(existsSync(APP), "build the app first: npm run app -w @lastro/desktop").toBe(true);
  resetWorkspace();
  resetHub();
});

test.beforeEach(async () => {
  said = "";
  dir = mkdtempSync(join(tmpdir(), "lastro-desktop-e2e-"));
  [port, debug] = [await freePort(), await freePort()];
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ repository: HUB_REPO, startWithWindows: false }));
  writeFileSync(join(dir, "browser.cmd"), `@echo %~1>>"${join(dir, "opened.txt")}"\r\n`);
});

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) console.log(`${said}still running: ${started.filter((p) => p.exitCode === null).map((p) => p.pid).join(", ") || "none"}`);
  for (const p of started) if (p.exitCode === null) p.kill();
  const left = await serves();
  if (left?.pid) process.kill(left.pid);
  started = [];
  // The WebView2's own processes let go of their files a little after the app is gone.
  await expect(() => rmSync(dir, { recursive: true, force: true })).toPass({ timeout: 30_000 });
});

test("the window shows the home of the repository's review server", async () => {
  // A server that already ran: the app uses it, and leaves it running.
  const server = spawn(join(TARGET, "lastro.exe"), ["ui", "--hub", "--port", String(port), "--dir", join(HUB_REPO, ".lastro")], {
    env: { ...process.env, LASTRO_REVIEW_APP: fileURLToPath(new URL("../../../sdks/typescript/review", import.meta.url)) },
    stdio: "ignore",
  });
  started.push(server);
  await expect.poll(async () => (await serves())?.pid, { timeout: 30_000 }).toBe(server.pid);
  const app = run();
  const page = await window();
  await expect(page).toHaveURL(base());
  await expect(page.getByRole("link", { name: "raise-free-shipping-threshold" }).first()).toBeVisible();
  await quit(app);
  expect((await serves())?.pid).toBe(server.pid);
});

test("with no server, the window says one is starting and then shows its home", async () => {
  const app = run();
  const page = await window();
  await expect(page).toHaveURL(base(), { timeout: 60_000 });
  // The server the app started comes back when it dies, and the window with it.
  const first = (await serves())!.pid;
  process.kill(first);
  await expect(page.getByRole("heading", { name: /Starting the review server|Iniciando o servidor de revisão/ })).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(base(), { timeout: 60_000 });
  expect((await serves())!.pid).not.toBe(first);
  // Quitting the app stops it.
  await quit(app);
  await expect.poll(serves).toBeUndefined();
});

test("a link outside the server opens in the default browser", async () => {
  run();
  const page = await window();
  await expect(page).toHaveURL(base(), { timeout: 60_000 });
  const opened = () => (existsSync(join(dir, "opened.txt")) ? readFileSync(join(dir, "opened.txt"), "utf8").trim().split(/\s+/) : []);
  for (const [n, target] of ["_self", "_blank"].entries()) {
    await page.evaluate(([href, target]) => {
      const a = Object.assign(document.createElement("a"), { href, target, textContent: "outside" });
      document.body.append(a);
      a.click();
    }, [`https://example.com/${n}`, target]);
    await expect.poll(opened).toHaveLength(n + 1);
  }
  expect(opened()).toEqual(["https://example.com/0", "https://example.com/1"]);
  await expect(page).toHaveURL(base());
});

test("closing the window keeps the app, and opening it again shows the same page", async () => {
  const app = run();
  const page = await window();
  await expect(page).toHaveURL(base(), { timeout: 60_000 });
  await page.getByRole("link", { name: "raise-free-shipping-threshold" }).first().click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold/);
  const at = page.url();
  await page.evaluate(() => Object.assign(globalThis, { kept: true }));
  expect(inSight(app)).toBe(true);
  inSight(app, true);
  await expect.poll(() => inSight(app)).toBe(false);
  expect(app.exitCode).toBeNull();
  // A second start only brings the first one's window back.
  const second = run();
  await expect.poll(() => second.exitCode, { timeout: 20_000 }).toBe(0);
  await expect.poll(() => inSight(app)).toBe(true);
  expect(page.url()).toBe(at);
  expect(await page.evaluate(() => (globalThis as { kept?: boolean }).kept)).toBe(true);
});

test("started by Windows, it stays in the tray", async () => {
  const app = run("--hidden");
  const page = await window();
  await expect(page).toHaveURL(base(), { timeout: 60_000 });
  expect(inSight(app)).toBe(false);
});

test("what waits for the reviewer is told once, and kept for the next start", async () => {
  // A server that already gives the summary of what waits (/api/waiting), which the real one does not have yet.
  const repo = execFileSync("git", ["-C", HUB_REPO, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" }).trim();
  const waiting = [{ slug: "test", name: "A test of Lastro's notices", intents: 2, decisions: 1, url: "w/main/#/proposals/test" }];
  const server = createServer((req, res) => {
    const says: Record<string, unknown> = { "/api/hub": { hub: true, repo: join(repo), pid: 0 }, "/api/waiting": waiting };
    res.end(req.url! in says ? JSON.stringify(says[req.url!]) : "<!doctype html><title>home</title>");
  });
  await new Promise<void>((ok) => server.listen(port, "127.0.0.1", ok));
  try {
    const app = run("--hidden");
    const settings = () => JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")) as { seen?: object; repository: string };
    await expect.poll(() => settings().seen, { timeout: 30_000 }).toEqual({ test: 3 });
    expect(settings().repository).toBe(HUB_REPO);
    await quit(app);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("the first start registers the app to start with Windows, straight to the tray", async () => {
  // It writes the one entry an installed app would have, so only where no one uses the app.
  test.skip(!process.env.CI, "it would replace the entry of the app installed here");
  const key = ["HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "Lastro"];
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ repository: HUB_REPO }));
  const app = run("--hidden");
  try {
    await expect.poll(() => JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")).startWithWindows, { timeout: 30_000 }).toBe(true);
    expect(execFileSync("reg", ["query", ...key], { encoding: "utf8" })).toMatch(/lastro-desktop\.exe"? --hidden/);
  } finally {
    spawnSync("reg", ["delete", ...key, "/f"]);
  }
  await quit(app);
});
