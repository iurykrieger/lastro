/**
 * Pictures of the review app's pages, taken with a browser already installed on this machine (Chrome, Edge or
 * Chromium), driven over its debugging pipe: Lastro installs no browser and opens no port for it.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { Readable, Writable } from "node:stream";

/** The width of a phone, in CSS pixels, and the pixels drawn for each. */
export const SHARE_WIDTH = 390;
const SCALE = 2;
const TIMEOUT_MS = 30_000;

/** An installed Chrome, Edge or Chromium. LASTRO_CHROME names one by its path, or says "none". */
export function findBrowser(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | undefined {
  if (env.LASTRO_CHROME) return env.LASTRO_CHROME !== "none" && existsSync(env.LASTRO_CHROME) ? env.LASTRO_CHROME : undefined;
  const apps = ["Google Chrome", "Microsoft Edge", "Chromium"];
  const candidates =
    platform === "win32"
      ? [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter((d): d is string => !!d).flatMap((d) => [join(d, "Google/Chrome/Application/chrome.exe"), join(d, "Microsoft/Edge/Application/msedge.exe"), join(d, "Chromium/Application/chrome.exe")])
      : platform === "darwin"
        ? apps.map((a) => `/Applications/${a}.app/Contents/MacOS/${a}`)
        : (env.PATH ?? "").split(delimiter).filter(Boolean).flatMap((d) => ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"].map((n) => join(d, n)));
  return candidates.find((c) => existsSync(c));
}

/** Starts the browser. `shot` draws the page's share card to a file; false when the page has nothing to draw. */
export async function openBrowser(exe: string) {
  const profile = mkdtempSync(join(tmpdir(), "lastro-share-"));
  const root = process.getuid?.() === 0; // Chromium refuses its sandbox to root
  const child = spawn(exe, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--disable-gpu", ...(root ? ["--no-sandbox"] : [])], {
    stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const [input, output] = [child.stdio[3] as Writable, child.stdio[4] as Readable];
  const waiting = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();
  let gone: Error | undefined;
  const end = (e: Error) => {
    gone ??= e;
    for (const w of waiting.values()) w.fail(gone);
    waiting.clear();
  };
  const exited = new Promise<void>((ok) => {
    child.once("exit", () => (end(new Error("the browser stopped")), ok()));
    child.once("error", (e) => (end(e), ok()));
  });
  input.on("error", end);
  output.on("error", end);
  let buffer = Buffer.alloc(0);
  output.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (let at = buffer.indexOf(0); at >= 0; at = buffer.indexOf(0)) {
      const m = JSON.parse(buffer.subarray(0, at).toString("utf8")) as { id?: number; result?: unknown; error?: { message: string } };
      buffer = buffer.subarray(at + 1);
      const w = m.id === undefined ? undefined : waiting.get(m.id);
      if (!w) continue;
      waiting.delete(m.id!);
      if (m.error) w.fail(new Error(m.error.message));
      else w.ok(m.result);
    }
  });
  let last = 0;
  const call = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> => {
    if (gone) return Promise.reject(gone);
    const id = ++last;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => (waiting.delete(id), fail(new Error(`the browser did not answer ${method}`))), TIMEOUT_MS + 5000);
      waiting.set(id, { ok: (v) => (clearTimeout(timer), ok(v)), fail: (e) => (clearTimeout(timer), fail(e)) });
      input.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
    });
  };

  /** The page says when its card is drawn (data-share-ready "true") or cannot be ("false"). */
  const READY = `new Promise((ok) => { const end = Date.now() + ${TIMEOUT_MS}; (function look() {
    const e = document.querySelector("[data-share-ready]");
    if (e && e.dataset.shareReady === "true") { const r = e.getBoundingClientRect(); return ok({ x: r.x, y: r.y, width: r.width, height: r.height }); }
    if ((e && e.dataset.shareReady === "false") || Date.now() > end) return ok(null);
    setTimeout(look, 50);
  })(); })`;

  return {
    async shot(url: string, out: string): Promise<boolean> {
      const { targetId } = await call("Target.createTarget", { url: "about:blank" });
      try {
        const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
        await call("Emulation.setDeviceMetricsOverride", { width: SHARE_WIDTH, height: 844, deviceScaleFactor: SCALE, mobile: true }, sessionId);
        await call("Page.navigate", { url }, sessionId);
        const r = await call("Runtime.evaluate", { expression: READY, awaitPromise: true, returnByValue: true }, sessionId);
        const box = r.result?.value as { x: number; y: number; width: number; height: number } | null | undefined;
        if (!box) return false;
        const { data } = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...box, scale: 1 } }, sessionId);
        writeFileSync(out, Buffer.from(data, "base64"));
        return true;
      } finally {
        await call("Target.closeTarget", { targetId }).catch(() => undefined);
      }
    },
    async close() {
      await Promise.race([call("Browser.close").catch(() => undefined), exited]);
      const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
      await exited;
      clearTimeout(timer);
      // A browser that never started leaves its pipes open, which would keep this process alive.
      input.destroy();
      output.destroy();
      // The browser's last files may still be locked for a moment on Windows.
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
