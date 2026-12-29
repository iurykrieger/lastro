/**
 * The review app's API on the Vite dev server (and `vite preview`): `lastro ui --serve` answers it, the same server that
 * serves the built app, and Vite only forwards to it. LASTRO_DIR picks the workspace.
 */
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { programEnv, programPath } from "../../../sdks/typescript/src/tools.ts";

const freePort = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => ok(port));
    });
  });

/** Vite plugin: the API on the dev server and on `vite preview`. */
export function lastroReviewApi(opts: { dir?: string } = {}): Plugin {
  const dir = resolve(process.env.LASTRO_DIR ?? opts.dir ?? ".lastro");
  return {
    name: "lastro-review-api",
    async config(_, { command, isPreview }) {
      if (command === "build" && !isPreview) return;
      const port = await freePort();
      const server = spawn(programPath(), ["ui", "--serve", "--port", String(port), "--idle", "0", "--dir", dir], { env: programEnv(), stdio: ["ignore", "ignore", "inherit"], windowsHide: true });
      process.on("exit", () => server.kill());
      const proxy = { "/api": `http://127.0.0.1:${port}` };
      return { server: { proxy }, preview: { proxy } };
    },
  };
}
