// P-024 (F-104): each intent's demonstrations as `lastro demonstrate` stored them. No test writes a screenshot.
import { expect, test, type Page } from "@playwright/test";
import { card, openCard, resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

const tabs = (page: Page) => card(page).getByTestId("demo-tab");
const panel = (page: Page) => card(page).getByTestId("demo-panel");
const mode = (page: Page, m: string) => card(page).getByTestId("demo-modes").locator(`[data-mode="${m}"]`);

test("an intent shows one tab per demonstration, named by its kind, and each kind offers its own views", async ({ page }) => {
  // The views each kind offers, the first one open by default (compose-demonstrations-by-kind).
  const VIEWS: Record<string, string[]> = {
    terminal: ["Side by side", "Unified", "Before only", "After only"],
    flowchart: ["Side by side", "Unified", "Before only", "After only", "Code"],
    sequence: ["Unified", "Side by side", "Before only", "After only", "Code"],
    statechart: ["Side by side", "Unified", "Before only", "After only", "Code"],
    data: ["Differences", "Side by side", "Text"],
    api: ["Differences", "Side by side", "Text"],
  };
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/shipping-estimate/I3");
  await expect(tabs(page)).toHaveText(["Terminal", "Flowchart", "Sequence", "State machine", "Data", "API contract"]);
  for (const kind of ["terminal", "flowchart", "sequence", "statechart", "data", "api"]) {
    await tabs(page).and(page.locator(`[data-kind="${kind}"]`)).click();
    await expect(panel(page)).toHaveAttribute("data-kind", kind);
    await expect(card(page).getByTestId("demo-modes").getByRole("radio")).toHaveText(VIEWS[kind]!);
    // The first view is open by default.
    await expect(panel(page).getByTestId("compare").first()).toHaveAttribute("data-mode", kind === "data" || kind === "api" ? "diff" : kind === "sequence" ? "unified" : "side");
    if (kind === "terminal") {
      await mode(page, "unified").click();
      await expect(panel(page).getByTestId("terminal").locator('[data-mark="added"]')).toContainText(["shipping: 9.90"]);
    } else if (kind === "data" || kind === "api") {
      await mode(page, "text").click();
      await expect(card(page).getByTestId("compare-unified").locator('[data-kind="added"]')).not.toHaveCount(0);
    } else {
      await mode(page, "code").click();
      await expect(card(page).getByTestId("compare-unified").locator('[data-kind="added"]')).not.toHaveCount(0);
      await mode(page, "after").click();
      await expect(panel(page).getByTestId("diagram-pane")).toHaveCount(1);
      await expect(panel(page).getByTestId("diagram").locator("svg")).toContainText(kind === "flowchart" ? "estimate" : kind === "sequence" ? "rates" : "estimated");
    }
  }
});

test("a screenshot compares side by side, with a slider, as onion skin, or shows one side only", async ({ page }) => {
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(tabs(page)).toHaveText(["Screenshot", "Examples"]);
  await expect(card(page).getByTestId("demo-modes").getByRole("radio")).toHaveText(["Side by side", "Slider", "Onion skin", "Before only", "After only"]);
  await expect(card(page).getByTestId("compare-side-by-side").getByRole("img")).toHaveCount(2);
  await mode(page, "slider").click();
  const after = card(page).getByTestId("compare-slider").getByRole("img").nth(1);
  await page.getByLabel("Uncover the after").fill("20");
  await expect(after).toHaveAttribute("style", /inset\(0px 80% 0px 0px\)|inset\(0 80% 0 0\)/);
  await mode(page, "onion").click();
  await page.getByLabel("Opacity of the after").fill("30");
  await expect(card(page).getByTestId("compare-onion").getByRole("img").nth(1)).toHaveAttribute("style", /opacity: 0\.3/);
  for (const side of ["before", "after"]) {
    await mode(page, side).click();
    await expect(card(page).getByTestId("compare").getByRole("img")).toHaveCount(1);
  }
});

test("the examples table shows only the inputs whose value changes, and a toggle adds their edges", async ({ page }) => {
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await tabs(page).filter({ hasText: "Examples" }).click();
  const rows = card(page).getByTestId("compare-rows").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("total 120");
  await card(page).getByTestId("rows-edges").check();
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toHaveAttribute("data-changed", "false");
});

test("a demonstration that could not be built shows its steps, what is missing, and the setup panel", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping");
  await expect(page.getByTestId("demos-need-setup")).toHaveText("1 demonstration needs setup");
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I2");
  const tab = tabs(page).first();
  await expect(tab).toHaveText("Recording");
  await expect(tab).toHaveAttribute("data-status", "failed");
  await expect(tab.getByLabel("Could not be built")).toBeVisible();
  const steps = card(page).getByTestId("demo-steps").getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toHaveAttribute("data-ok", "true");
  await expect(steps.nth(1)).toHaveAttribute("data-ok", "false");
  await expect(steps.nth(2).getByTestId("demo-missing")).toContainText("ffmpeg");

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(card(page).getByTestId("demo-command")).toContainText("lastro demonstrate raise-free-shipping-threshold --intents I2");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(card(page).getByTestId("demo-command")).toContainText("lastro demonstrate raise-free-shipping-threshold --skip I2");

  await page.getByRole("button", { name: "Set up this demonstration" }).click();
  const setup = page.getByTestId("setup-panel");
  await expect(setup.getByTestId("setup-tool")).toHaveCount(4);
  const video = setup.locator('[data-tool="video"]');
  await expect(video).toHaveAttribute("data-status", "missing");
  await expect(video.getByTestId("setup-users")).toContainText("I2 Recording");
  await expect(setup.getByTestId("demo-command")).toContainText("lastro demonstrate raise-free-shipping-threshold --setup");
});

test("a feature's global demonstration waits for its intents, then shows the whole feature", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping");
  await expect(page.getByTestId("global-waits")).toContainText("1 of its intents");
  await page.goto("#/proposals/raise-free-shipping-threshold/features/shipping-estimate");
  const global = page.getByTestId("global-demonstration");
  await expect(global.getByTestId("demo-tab")).toHaveText(["Flowchart"]);
  await expect(global.getByTestId("diagram").locator("svg")).toContainText("estimate");
  // A proposal with no demonstrations shows nothing about setup.
  await page.goto("#/proposals/express-fee/features/free-shipping");
  await expect(page.getByTestId("demos-need-setup")).toHaveCount(0);
});
