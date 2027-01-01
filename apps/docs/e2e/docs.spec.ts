import { expect, test, type Page } from "@playwright/test";
import { PAGES } from "../src/content/nav";

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 1024;

/** Fails the test on any uncaught error or console error. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

test.describe("every page", () => {
  for (const p of PAGES) {
    test(`${p.slug} renders without errors or horizontal scroll`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(`#/${p.slug}`);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page).toHaveTitle(`${p.title} · Lastro Docs`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, "the page must not scroll sideways").toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
});

test("the root opens the introduction", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "Lastro" })).toBeVisible();
});

test("an unknown route shows a not-found page with a way back", async ({ page }) => {
  await page.goto("#/nope/nothing");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await page.locator("main").getByRole("link", { name: "introduction" }).click();
  await expect(page).toHaveURL(/#\/introduction$/);
});

test("the sidebar navigates and marks the current page", async ({ page }) => {
  test.skip(isMobile(page), "the sidebar is a menu on small screens");
  await page.goto("#/introduction");
  const nav = page.getByRole("navigation", { name: "Documentation" });
  await nav.getByRole("link", { name: "LLM handoff" }).click();
  await expect(page).toHaveURL(/#\/cli\/llm$/);
  await expect(page.getByRole("heading", { level: 1, name: "LLM handoff" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "LLM handoff" })).toHaveAttribute("aria-current", "page");
});

test("the mobile menu opens, navigates and closes", async ({ page }) => {
  test.skip(!isMobile(page), "desktop shows the sidebar");
  await page.goto("#/introduction");
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByTestId("mobile-nav");
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: ".NET" }).click();
  await expect(page.getByRole("heading", { level: 1, name: ".NET SDK" })).toBeVisible();
  await expect(menu).toBeHidden();
});

test("previous and next links walk the docs in order", async ({ page }) => {
  await page.goto("#/introduction");
  const pager = page.getByRole("navigation", { name: "Pagination" });
  await pager.getByRole("link", { name: /Next/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Installation" })).toBeVisible();
  await pager.getByRole("link", { name: /Previous/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lastro" })).toBeVisible();
});

test("search finds a page by keyword and opens it with Enter", async ({ page }) => {
  await page.goto("#/introduction");
  await expect(page.locator("main h1")).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search the docs" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Search pages" }).fill("exit 3");
  await expect(dialog.getByRole("option").first()).toContainText("LLM handoff");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "LLM handoff" })).toBeVisible();
});

test("search says so when nothing matches, and Escape closes it", async ({ page }) => {
  await page.goto("#/introduction");
  await page.getByRole("button", { name: "Search the docs" }).click();
  const dialog = page.getByRole("dialog", { name: "Search the docs" });
  await dialog.getByRole("textbox").fill("kubernetes helm");
  await expect(dialog).toContainText("No page matches");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the SDK tab choice is shared across pages and remembered", async ({ page }) => {
  await page.goto("#/concepts/review");
  await page.getByRole("tab", { name: "Go" }).first().click();
  await expect(page.getByRole("tabpanel").first()).toContainText("RequiredApprovals: 2");
  await page.goto("#/concepts/decisions");
  await expect(page.getByRole("tab", { name: "Go" }).first()).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel").first()).toContainText("l.ReturnDecisions(spec)");
  await page.reload();
  await expect(page.getByRole("tab", { name: "Go" }).first()).toHaveAttribute("aria-selected", "true");
});

test("the theme toggle switches to dark and is remembered", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("#/introduction");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe("rgb(247, 247, 248)");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("copying a shell block drops the prompts", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("#/quickstart");
  const block = page.locator("figure[data-code]").filter({ hasText: "lastro init --model model.json" }).first();
  await block.getByRole("button", { name: "Copy code" }).click();
  await expect(block.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("lastro init --model model.json");
});

test("the outline links to sections of the page", async ({ page }) => {
  test.skip(isMobile(page), "the outline is shown on wide screens");
  await page.goto("#/quickstart");
  const outline = page.getByRole("navigation", { name: "On this page" });
  await outline.getByRole("link", { name: "Prove the code" }).click();
  await expect(page).toHaveURL(/#\/quickstart~prove-the-code$/);
  await expect(page.locator("#prove-the-code")).toBeInViewport();
});

test("a deep link scrolls to its section", async ({ page }) => {
  await page.goto("#/cli/overview~exit-codes");
  await expect(page.locator("#exit-codes")).toBeInViewport();
});

test("the CLI page documents --help in the usage and under exit code 0", async ({ page }) => {
  await page.goto("#/cli/overview");
  await expect(page.locator("main figure[data-code]").first()).toContainText("--help, -h");
  await expect(page.locator("#exit-codes ~ * tr").filter({ hasText: /^0/ }).first()).toContainText("--help and -h");
});

test("the commands page explains intent kinds, their required demonstrations and the guides folder", async ({ page }) => {
  await page.goto("#/cli/overview~intent-kinds");
  await expect(page.locator("#intent-kinds")).toBeInViewport();
  const table = page.locator("#intent-kinds ~ div table").first();
  await expect(table.getByRole("row")).toHaveCount(10);
  await expect(table.getByRole("row").filter({ hasText: "lifecycle" })).toContainText("State machine");
  await expect(page.getByText("docs/demonstrations/", { exact: true }).first()).toBeAttached();
  await expect(page.getByText("D-<type>.md", { exact: true }).first()).toBeAttached();
  await expect(page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "kinds.ts" }) })).toContainText("requiredDemonstrations");
  await expect(page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "guidesFor" }) })).toContainText('"missing": true');
});

test("the quickstart shows the real counterexample and summary", async ({ page }) => {
  await page.goto("#/quickstart");
  await expect(page.getByText('"status": "not-proved"')).toBeVisible();
  await expect(page.getByText('"subtotal": 100').first()).toBeAttached();
  await expect(page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "shipping-fee.summary.md" }) })).toContainText("✅");
  await expect(page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "charge-shipping/charge-shipping.json" }) })).toContainText('"history"');
});

test("the proposals page explains the four entities and links from the pipeline", async ({ page }) => {
  await page.goto("#/concepts/pipeline");
  await expect(page.getByRole("figure", { name: "The Lastro pipeline" })).toContainText("apply");
  await page.locator("main").getByRole("link", { name: "proposal", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Features and proposals" })).toBeVisible();
  for (const id of ["charge-shipping", "shipping-fee", "P12.I1", "free-from-100"]) await expect(page.locator("main table").first()).toContainText(id);
  await expect(page.getByText('"replaces": [{ "proof": "free-from-100"')).toBeAttached();
});

test("the proposals page explains the five stages, and lastro status shows them", async ({ page }) => {
  await page.goto("#/concepts/proposals");
  await expect(page.getByRole("heading", { level: 2, name: "Stages" })).toBeVisible();
  const table = page.locator("main table").filter({ hasText: "implementing" });
  for (const stage of ["proposed", "in-review", "implementing", "testing", "done"]) await expect(table).toContainText(stage);
  await expect(page.getByText(".stages.jsonl").first()).toBeVisible();
  await page.goto("#/cli/overview");
  await expect(page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "lastro status · stdout" }) })).toContainText('"outcome": "applied"');
});

test("the plugin page shows the progress board at each stage", async ({ page }) => {
  await page.goto("#/plugins/agents");
  await expect(page.getByRole("heading", { level: 1, name: "Claude Code and Codex" })).toBeVisible();
  const board = (title: string) => page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: title }) });
  await expect(board("the board, review pending")).toContainText("? D1 Is the 100 threshold measured before or after discounts?");
  await expect(board("the board, implementing")).toContainText("○ free-from-100 pending");
  await expect(board("the board, implementing")).toContainText("Stage: ✓ Proposed › ✓ In review › ● Implementing › ○ Testing › ○ Done");
  const failed = board("the board, a proof failed");
  await expect(failed).toContainText("✗ free-from-100 violated");
  await expect(failed).toContainText("Verification 3/4 passed, 1 failed");
  await expect(page.getByRole("heading", { level: 3, name: "You review, like a pull request" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "The agent proposes, before its first edit" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "The live board in Claude Code" })).toBeVisible();
  await expect(page.locator("figure[data-code]").filter({ hasText: "/plugin install lastro-board" })).toBeVisible();
});

test("the CLI page shows a streamed proof run, one event per line", async ({ page }) => {
  await page.goto("#/cli/overview~streaming-a-run");
  const block = page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "--stream" }) });
  await expect(block).toBeInViewport();
  await expect(block).toContainText('{"event":"start","proposal":"shipping-fee"');
  await expect(block).toContainText('{"event":"proof","proof":"free-from-100","role":"proposal","verdict":"violated"');
  await expect(block).toContainText('{"event":"result","status":"not-proved"');
});

test("the CLI page explains carrying a proposal to another machine", async ({ page }) => {
  await page.goto("#/cli/overview~carry-a-proposal-to-another-machine");
  const heading = page.getByRole("heading", { name: "Carry a proposal to another machine" });
  await expect(heading).toBeInViewport();
  const block = page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: "from the reviewer's machine to CI" }) });
  await expect(block).toContainText("lastro export shipping-fee");
  await expect(block).toContainText("lastro import ship.lastro-bundle.json");
});

test("search finds the plugin page", async ({ page }) => {
  await page.goto("#/introduction");
  await expect(page.locator("main h1")).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search the docs" });
  await dialog.getByRole("textbox", { name: "Search pages" }).fill("codex hooks");
  await expect(dialog.getByRole("option").first()).toContainText("Claude Code and Codex");
});

test("the existing-repositories page walks through scan, bootstrap, review, prove and apply", async ({ page }) => {
  await page.goto("#/bootstrap");
  await expect(page.getByRole("heading", { level: 1, name: "Existing repositories" })).toBeVisible();
  for (const step of ["Size the repository", "Survey the code", "Review the reading", "Prove against today's code", "Apply"]) await expect(page.getByRole("heading", { name: step, exact: true })).toBeVisible();
  await expect(page.locator("figure[data-code]", { hasText: "answers/bootstrap.json" })).toContainText('"change": "add"');
  await expect(page.locator("figure[data-code]", { hasText: "bootstrap-checkout.md" })).toContainText("Grounds: files `shipping.mjs`.");
  await page.getByRole("link", { name: "bootstrap skill" }).click();
  await expect(page).toHaveURL(/#\/plugins\/agents$/);
  await expect(page.getByRole("link", { name: "Existing repositories" }).first()).toBeVisible();
});

test("proofs live in their feature's folder, and the CLI page shows how to derive them from the features", async ({ page }) => {
  await page.goto("#/cli/workspace");
  // Each feature is a folder: <slug>.json without its proofs, and the proofs in proofs/, where the folder names the feature.
  await expect(page.locator("figure[data-code]", { hasText: "docs/features/charge-shipping/proofs/free-from-100.json" })).toContainText('"slug": "free-from-100"');
  await expect(page.locator("figure[data-code]", { hasText: "docs/features/charge-shipping/proofs/free-from-100.json" })).not.toContainText('"feature"');
  await expect(page.locator("figure[data-code]", { hasText: "docs/features/charge-shipping/charge-shipping.json" })).not.toContainText('"proofs"');
  await page.goto("#/cli/overview");
  await expect(page.getByRole("heading", { name: "derive --features", exact: true })).toBeVisible();
  await page.goto("#/bootstrap");
  await expect(page.getByRole("heading", { name: "Features without proofs", exact: true })).toBeVisible();
  await expect(page.locator("figure[data-code]", { hasText: "lastro prove --features" }).first()).toBeVisible();
});

test("the intents page explains the views extracted with each intent, and the CLI page links to it", async ({ page }) => {
  await page.goto("#/concepts/intents");
  await expect(page.getByRole("heading", { level: 2, name: "Views beside each intent" })).toBeVisible();
  await expect(page.locator("main")).toContainText("never code and never an expression");
  await page.goto("#/cli/overview");
  await page.locator("main").getByRole("link", { name: "views", exact: true }).click();
  await expect(page).toHaveURL(/#\/concepts\/intents$/);
});

test("the reading-proofs page shows a proof line by line, the operators and labels, and the CLI page shows lastro show", async ({ page }) => {
  await page.goto("#/concepts/notation");
  await expect(page.getByRole("heading", { level: 1, name: "Reading proofs" })).toBeVisible();
  const shown = page.locator("figure[data-code]").filter({ has: page.locator("figcaption", { hasText: /^lastro show non-member-pays-15$/ }) });
  await expect(shown).toContainText('-- "non-member"');
  await expect(shown).toContainText("and input.subtotal < 100");
  const ops = page.getByRole("table").first();
  await expect(ops.getByRole("row", { name: /iff/ })).toContainText("a exactly when b");
  await expect(ops.getByRole("row", { name: /^in / })).toContainText("a is one of {x, y}");
  await expect(page.locator("figure[data-code]", { hasText: 'output "shipping fee" = (if input.member then 0 else 25 - 10)' })).toBeVisible();
  await expect(page.getByRole("heading", { name: "State machines, driven scenarios and properties" })).toBeVisible();
  await expect(page.locator("figure[data-code]", { hasText: "after each step" })).toContainText("output.n = input.n + 1");
  await expect(page.locator("figure[data-code]", { hasText: 'on screen "/orders"' })).toContainText('2. given click = "new order" expect header = "4 orders"');
  await expect(page.locator("figure[data-code]", { hasText: 'on api "POST /cart"' })).toContainText("and output.items <= 99");
  await page.getByRole("tab", { name: "LSL" }).click();
  await expect(page.locator("figure[data-code]", { hasText: '"op": "ite"' })).toBeVisible();
  await page.goto("#/cli/overview");
  await expect(page.getByRole("heading", { name: "show", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "derive --quotes", exact: true })).toBeVisible();
});

test("the desktop app page says what the app does with the port, and that notices still wait", async ({ page }) => {
  await page.goto("#/plugins/desktop");
  await expect(page.getByRole("heading", { name: "Desktop app", exact: true })).toBeVisible();
  await expect(page.locator("main")).toContainText("uses it, and never stops it");
  await expect(page.locator("main")).toContainText("Until then the app shows no notices");
});

test("the review app page shows lastro ui, and the plugin page says the review opens there", async ({ page }) => {
  await page.goto("#/plugins/review-app");
  await expect(page.locator("figure[data-code]", { hasText: "npx lastro ui shipping-fee" })).toContainText('"url": "http://127.0.0.1:5175/#/proposals/shipping-fee"');
  await expect(page.locator("main")).toContainText("stops by itself after 30 minutes without a request");
  await page.goto("#/plugins/agents");
  await expect(page.locator("main")).toContainText("starts the review app with lastro ui");
  await page.locator("main").getByRole("link", { name: "review app", exact: true }).first().click();
  await expect(page).toHaveURL(/#\/plugins\/review-app$/);
  await page.goto("#/cli/overview");
  await expect(page.locator("figure[data-code]", { hasText: "lastro <command>" })).toContainText("ui [<P>] [--port N]");
});

test("the runtime pages cover the feature map, state machines, drivers and evidence, linked from the CLI", async ({ page }) => {
  await page.goto("#/runtime/state-machines");
  await expect(page.locator("figure[data-code]", { hasText: '"method": "bfs"' })).toContainText('"actor": 2');
  await page.goto("#/runtime/drivers");
  for (const h of ["Web", "Android and iOS with Appium", "HTTP, commands and data", "JSON lines"]) await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  await page.goto("#/runtime/evidence");
  await expect(page.locator("figure[data-code]", { hasText: "waiting-for-review" })).toContainText('"signoffsDue"');
  await page.goto("#/cli/overview");
  await expect(page.getByRole("heading", { name: "map, snapshot and explore", exact: true })).toBeVisible();
  await page.locator("main").getByRole("link", { name: "feature map", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Features and the feature map" })).toBeVisible();
});
