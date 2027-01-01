// P-024 (F-104): each intent's demonstrations as `lastro demonstrate` stored them. No test writes a screenshot.
import { expect, test, type Page } from "@playwright/test";
import { resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

const tabs = (page: Page) => page.getByTestId("demo-tab");
const panel = (page: Page) => page.getByTestId("demo-panel");
const mode = (page: Page, m: string) => page.getByTestId("demo-modes").locator(`[data-mode="${m}"]`);

test("an intent shows one tab per demonstration, named by its kind, and each kind offers its own views", async ({ page }) => {
  // The views each kind offers, the first one open by default (compose-demonstrations-by-kind).
  const VIEWS: Record<string, string[]> = {
    terminal: ["Side by side", "Unified"],
    flowchart: ["Side by side", "Unified", "After only", "Code"],
    sequence: ["Side by side", "Unified", "After only", "Code"],
    statechart: ["Side by side", "Unified", "After only", "Code"],
    data: ["Differences", "Side by side", "Text"],
    api: ["Differences", "Side by side", "Text"],
  };
  await page.goto("#/proposals/raise-free-shipping-threshold/features/shipping-estimate/I3");
  await expect(tabs(page)).toHaveText(["Terminal", "Flowchart", "Sequence", "State machine", "Data", "API contract"]);
  for (const kind of ["terminal", "flowchart", "sequence", "statechart", "data", "api"]) {
    await tabs(page).and(page.locator(`[data-kind="${kind}"]`)).click();
    await expect(panel(page)).toHaveAttribute("data-kind", kind);
    await expect(page.getByTestId("demo-modes").getByRole("radio")).toHaveText(VIEWS[kind]!);
    // The first view is open by default.
    await expect(panel(page).getByTestId("compare").first()).toHaveAttribute("data-mode", kind === "data" || kind === "api" ? "diff" : "side");
    if (kind === "terminal") {
      await mode(page, "unified").click();
      await expect(panel(page).getByTestId("terminal").locator('[data-mark="added"]')).toContainText(["shipping: 9.90"]);
    } else if (kind === "data" || kind === "api") {
      await mode(page, "text").click();
      await expect(page.getByTestId("compare-unified").locator('[data-kind="added"]')).not.toHaveCount(0);
    } else {
      await mode(page, "code").click();
      await expect(page.getByTestId("compare-unified").locator('[data-kind="added"]')).not.toHaveCount(0);
      await mode(page, "after").click();
      await expect(panel(page).getByTestId("diagram-pane")).toHaveCount(1);
      await expect(panel(page).getByTestId("diagram").locator("svg")).toContainText(kind === "flowchart" ? "estimate" : kind === "sequence" ? "rates" : "estimated");
    }
  }
});

test("a screenshot compares side by side, with a slider, as onion skin or after only", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(tabs(page)).toHaveText(["Screenshot", "Examples"]);
  await expect(page.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Side by side", "Slider", "Onion skin", "After only"]);
  await expect(page.getByTestId("compare-side-by-side").getByRole("img")).toHaveCount(2);
  await mode(page, "slider").click();
  const after = page.getByTestId("compare-slider").getByRole("img").nth(1);
  await page.getByLabel("Uncover the after").fill("20");
  await expect(after).toHaveAttribute("style", /inset\(0px 80% 0px 0px\)|inset\(0 80% 0 0\)/);
  await mode(page, "onion").click();
  await page.getByLabel("Opacity of the after").fill("30");
  await expect(page.getByTestId("compare-onion").getByRole("img").nth(1)).toHaveAttribute("style", /opacity: 0\.3/);
  await mode(page, "after").click();
  await expect(page.getByTestId("compare").getByRole("img")).toHaveCount(1);
});

test("the examples table shows only the inputs whose value changes, and a toggle adds their edges", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await tabs(page).filter({ hasText: "Examples" }).click();
  const rows = page.getByTestId("compare-rows").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("total 120");
  await page.getByTestId("rows-edges").check();
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toHaveAttribute("data-changed", "false");
});

test("the viewer pans, zooms, fits, maximizes and closes with Esc, its dots following the zoom", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await page.getByTestId("demo-explore").click();
  const viewer = page.getByRole("dialog", { name: "Checkout with a total of 120" });
  await expect(viewer).toBeVisible();
  const scale = async () => Number(await viewer.getAttribute("data-scale"));
  await viewer.getByTestId("viewer-fit").click();
  const fitted = await scale();
  await viewer.getByTestId("viewer-zoom-in").click();
  expect(await scale()).toBeCloseTo(fitted * 1.25, 1);
  const frame = viewer.getByTestId("viewer-frame");
  // The dotted background follows the zoom: 16px dots at 100%.
  const dots = Number((await frame.getAttribute("style"))!.match(/background-size: ([\d.]+)px/)![1]);
  expect(dots / 16).toBeCloseTo(await scale(), 1);
  await viewer.getByTestId("viewer-zoom-out").click();
  await viewer.getByTestId("viewer-zoom-out").click();
  expect(await scale()).toBeLessThan(fitted);

  const content = viewer.getByTestId("viewer-content");
  const x0 = Number(await content.getAttribute("data-x"));
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 60, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await content.getAttribute("data-x"))).toBeGreaterThan(x0 + 50);

  await frame.dblclick();
  await expect.poll(scale).toBeCloseTo(fitted, 1);
  await viewer.getByTestId("viewer-maximize").click();
  await expect(viewer).toHaveAttribute("data-maximized", "true");
  const vp = page.viewportSize()!;
  expect((await viewer.boundingBox())!.width).toBeCloseTo(vp.width, -1);
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
});

test("a demonstration that could not be built shows its steps, what is missing, and the setup panel", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping");
  await expect(page.getByTestId("demos-need-setup")).toHaveText("1 demonstration needs setup");
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I2");
  const tab = tabs(page).first();
  await expect(tab).toHaveText("Recording");
  await expect(tab).toHaveAttribute("data-status", "failed");
  await expect(tab.getByLabel("Could not be built")).toBeVisible();
  const steps = page.getByTestId("demo-steps").getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toHaveAttribute("data-ok", "true");
  await expect(steps.nth(1)).toHaveAttribute("data-ok", "false");
  await expect(steps.nth(2).getByTestId("demo-missing")).toContainText("ffmpeg");

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("demo-command")).toContainText("lastro demonstrate raise-free-shipping-threshold --intents I2");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByTestId("demo-command")).toContainText("lastro demonstrate raise-free-shipping-threshold --skip I2");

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
