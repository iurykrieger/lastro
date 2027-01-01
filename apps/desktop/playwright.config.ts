import { defineConfig, devices } from "@playwright/test";

// Two suites. `pages`: the app's own pages in Chromium, with the app's side of Tauri played by the test, on any system.
// `app`: the real program on Windows, built before with `npm run app`, driven through its WebView2.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { baseURL: "http://localhost:4177/", trace: "off" },
  projects: [
    { name: "pages", testMatch: "pages.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 800, height: 600 } } },
    { name: "app", testMatch: "app.spec.ts" },
  ],
  webServer: { command: "npx vite preview --port 4177 --strictPort", url: "http://localhost:4177/", reuseExistingServer: !process.env.CI },
});
