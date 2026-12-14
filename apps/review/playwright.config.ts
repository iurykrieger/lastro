import { delimiter } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { HUB_PORT, HUB_REPO, MACHINE_PORTS, REVIEWER_PORTS, WORK_DIR, resetHub, resetWorkspace, writeMachine, type MachineCase } from "./e2e/fixture";

// UI tests against the server `lastro ui` starts: the production build, shipped in the lastro package, and the SDK's
// review API, serving a fixture workspace (e2e/fixture.ts) copied to e2e/.work/.lastro. The tests write to it, so they
// run one at a time.
resetWorkspace();
resetHub();

const serve = (port: number) => `node ../../sdks/typescript/dist/src/cli.js ui --serve --port ${port} --idle 0 --dir ${JSON.stringify(WORK_DIR)}`;
/** PATH is spelled Path on Windows: extend the variable the way this process spells it. */
const PATH_KEY = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4176/",
    trace: "off",
  },
  projects: [
    // One column (below 1024 px), where every intent is a full card in the list; e2e/layout.spec.ts sets its own widths for the two columns.
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1000, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  // The review app records every action as the reviewer its server found, and the page cannot change it (P-014). So
  // each reviewer a test plays has a server of their own on the same workspace (LASTRO_REVIEWER, the override for tests),
  // and three more find theirs from a fake machine: a GitHub CLI account, git's user.name, or nothing.
  webServer: [
    ...Object.entries(REVIEWER_PORTS).map(([name, port], n) => ({
      // The first server builds; the others wait for it (Playwright starts them in order).
      command: `${n === 0 ? "npm run build -w lastro && npm run build:ui && " : ""}node ../../sdks/typescript/dist/src/cli.js ui --serve --port ${port} --idle 0 --dir ${JSON.stringify(WORK_DIR)}`,
      url: `http://localhost:${port}/`,
      env: { LASTRO_DIR: WORK_DIR, LASTRO_REVIEWER: name },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    })),
    ...(Object.keys(MACHINE_PORTS) as MachineCase[]).map((c) => {
      const { bin, gitconfig } = writeMachine(c);
      return {
        command: serve(MACHINE_PORTS[c]),
        url: `http://localhost:${MACHINE_PORTS[c]}/`,
        // No LASTRO_REVIEWER (empty overrides nothing); git reads only this global config, outside any repository.
        env: { LASTRO_DIR: WORK_DIR, LASTRO_REVIEWER: "", [PATH_KEY]: `${bin}${delimiter}${process.env[PATH_KEY] ?? ""}`, GIT_CONFIG_GLOBAL: gitconfig, GIT_CONFIG_NOSYSTEM: "1", GIT_DIR: `${bin}-no-repository` },
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      };
    }),
    // The repository's persistent server (lastro ui --hub) over a git repository of its own with two worktrees.
    {
      command: `node ../../sdks/typescript/dist/src/cli.js ui --hub --port ${HUB_PORT} --dir ${JSON.stringify(`${HUB_REPO}/.lastro`)}`,
      url: `http://localhost:${HUB_PORT}/api/hub`,
      env: { LASTRO_REVIEWER: "dana" },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
