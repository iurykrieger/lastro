import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { ACCOUNT_HOME, WORK_DIR, resetWorkspace, writeAccountHome } from "./e2e/fixture";

// UI tests against the server `lastro ui` starts: the production build, shipped in the lastro package, and the SDK's
// review API, serving a fixture workspace (e2e/fixture.ts) copied to e2e/.work/.lastro. The tests write to it, so they
// run one at a time.
resetWorkspace();
writeAccountHome();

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
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: `npm run build -w lastro && npm run build:ui && node ../../sdks/typescript/dist/src/cli.js ui --serve --port 4176 --idle 0 --dir ${JSON.stringify(WORK_DIR)}`,
      url: "http://localhost:4176/",
      env: { LASTRO_DIR: WORK_DIR, LASTRO_REVIEWER: "" },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // The same workspace, with no LASTRO_REVIEWER and a home folder where a Claude account is signed in: the reviewer
      // comes from the account (reviewer.spec.ts). It waits for the first server's build.
      command: `node ../../sdks/typescript/dist/src/cli.js ui --serve --port 4177 --idle 0 --dir ${JSON.stringify(WORK_DIR)}`,
      url: "http://localhost:4177/",
      env: { LASTRO_DIR: WORK_DIR, HOME: ACCOUNT_HOME, USERPROFILE: ACCOUNT_HOME, APPDATA: join(ACCOUNT_HOME, "AppData"), CLAUDE_CONFIG_DIR: ACCOUNT_HOME, CODEX_HOME: join(ACCOUNT_HOME, ".codex") },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
