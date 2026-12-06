import { defineConfig, devices } from "@playwright/test";
import { WORK_DIR, resetWorkspace } from "./e2e/fixture";

// UI tests against the server `lastro ui` starts: the production build, shipped in the lastro package, and the SDK's
// review API, serving a fixture workspace (e2e/fixture.ts) copied to e2e/.work/.lastro. The tests write to it, so they
// run one at a time.
resetWorkspace();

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
  webServer: {
    command: `npm run build -w lastro && npm run build:ui && node ../../sdks/typescript/dist/src/cli.js ui --serve --port 4176 --idle 0 --dir ${JSON.stringify(WORK_DIR)}`,
    url: "http://localhost:4176/",
    env: { LASTRO_DIR: WORK_DIR, LASTRO_REVIEWER: "" },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
