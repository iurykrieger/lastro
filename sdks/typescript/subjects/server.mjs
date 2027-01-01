// The review server the program runs (`lastro ui --serve` and `lastro ui --hub`), for the subjects that talk to it.
import "./commands.mjs";
import { spawn } from "node:child_process";
import { createServer, connect } from "node:net";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { programEnv, programPath } from "../dist/src/tools.js";

export const uiFile = (dir) => join(dir, "plugin", "ui.json");

export const freePort = () =>
  new Promise((ok) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

const answers = (port, path, signal) => fetch(`http://127.0.0.1:${port}${path}`, { signal }).then((r) => r.json()).catch(() => undefined);

/** Starts the server of the workspace `dir`, or the persistent one of its repository, once it answers; fails with what the program said. */
export async function serve({ dir, hub = false, port, idle = 0 }) {
  port ??= await freePort();
  const args = ["ui", "--dir", dir, "--port", String(port), "--json", ...(hub ? ["--hub"] : ["--serve", "--idle", String(idle)])];
  const child = spawn(programPath(), args, { env: programEnv(), stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  let said = "";
  child.stdout.setEncoding("utf8").on("data", (d) => (said += d));
  let running = true;
  // Another program may hold the port and never answer: the end of this one stops the wait.
  const over = new AbortController();
  const ended = new Promise((ok) => child.on("close", () => (over.abort(), ok((running = false)))));
  while (running && (await answers(port, hub ? "/api/hub" : "/api/health", over.signal))?.pid !== child.pid) await Promise.race([ended, new Promise((ok) => setTimeout(ok, 20))]);
  if (!running) throw new Error(JSON.parse(said).error);
  return { port, pid: child.pid, running: () => running, close: () => (child.kill(), ended) };
}

/** Whether nothing answers on `port` at this machine's own network address, so only this machine reaches it. */
export async function onlyLoopback(port) {
  const out = Object.values(networkInterfaces()).flat().find((a) => a.family === "IPv4" && !a.internal);
  if (!out) return true;
  return new Promise((ok) => {
    const s = connect({ host: out.address, port });
    const end = (alone) => (s.destroy(), ok(alone));
    s.setTimeout(2000, () => end(true)).once("connect", () => end(false)).once("error", () => end(true));
  });
}
