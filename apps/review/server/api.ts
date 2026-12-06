/**
 * The review app's API on the Vite dev server (and `vite preview`). It is the same handler `lastro ui` serves with the
 * built app (sdks/typescript/src/ui/server.ts): every write goes through the SDK, and the app holds no review logic
 * of its own. LASTRO_DIR picks the workspace.
 */
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { createReviewHandler } from "../../../sdks/typescript/src/ui/server.ts";

export { AGENT_NAMES, ApiError, createReviewApi as createApi, transcriptsOf } from "../../../sdks/typescript/src/ui/server.ts";

/** Vite plugin: the API on the dev server and on `vite preview`. */
export function lastroReviewApi(opts: { dir?: string } = {}): Plugin {
  const dir = resolve(process.env.LASTRO_DIR ?? opts.dir ?? ".lastro");
  const handler = createReviewHandler(dir);
  const middleware = (req: Parameters<typeof handler.handle>[0], res: Parameters<typeof handler.handle>[1], next: () => void) => void handler.handle(req, res, next);
  return {
    name: "lastro-review-api",
    configureServer(server) {
      server.middlewares.use(middleware);
      server.httpServer?.on("close", handler.close);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
      server.httpServer?.on("close", handler.close);
    },
  };
}
