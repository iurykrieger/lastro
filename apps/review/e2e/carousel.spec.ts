// The Summary tab's demonstrations as a carousel (demonstrations-carousel): one at a time, thumbnails above the title,
// and a page that stays still. raise-free-shipping-threshold of the fixture has nine built demonstrations. No test writes a screenshot.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { WORK_DIR, demonstrations, resetWorkspace } from "./fixture";

// Every test can swipe, on the desktop project too.
test.use({ hasTouch: true });
test.beforeEach(() => resetWorkspace());

const section = (page: Page) => page.getByTestId("summary-demonstrations");
const thumbs = (page: Page) => section(page).getByTestId("carousel-thumb");
const thumb = (page: Page, title: string) => section(page).getByRole("tab", { name: title, exact: true });
const position = (page: Page) => section(page).getByTestId("carousel-position");

async function open(page: Page) {
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(section(page)).toBeVisible();
}

/** A finger dragged across the screen at a height, as the browser gets it from a touch screen. */
async function swipe(page: Page, from: number, to: number, y: number) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  await send("touchStart", from);
  for (let i = 1; i <= 5; i++) await send("touchMove", from + ((to - from) * i) / 5);
  await send("touchEnd");
  await cdp.detach();
}

/** Swipes over the open demonstration: to the next one, or back. */
async function swipePanel(page: Page, way: "next" | "previous") {
  const box = (await section(page).getByTestId("compare").boundingBox())!;
  const [left, right] = [box.x + box.width * 0.2, box.x + box.width * 0.8];
  await swipe(page, way === "next" ? right : left, way === "next" ? left : right, box.y + Math.min(box.height / 2, 40));
}

test("thumbnails: one per demonstration above the title; a click opens its demonstration, marked and in view", async ({ page }) => {
  await open(page);
  await expect(section(page).getByTestId("carousel-strip")).toBeVisible();
  await expect(thumbs(page)).toHaveCount(9);
  await expect(section(page).getByTestId("demo-built")).toHaveCount(1);
  await expect(section(page).getByTestId("demo-title")).toHaveText("The whole checkout");
  const last = thumbs(page).last();
  await expect(last).toHaveAttribute("title", "GET /estimate");
  await last.click();
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect(section(page).getByRole("tab", { selected: true })).toHaveCount(1);
  await expect(section(page).getByTestId("demo-title")).toHaveText("GET /estimate");
  await expect(position(page)).toHaveText("9 / 9");
  // Back to the first with the buttons: the strip follows, so the open one is always in view.
  for (let k = 0; k < 8; k++) await section(page).getByTestId("carousel-previous").click();
  await expect(thumbs(page).first()).toHaveAttribute("aria-selected", "true");
  await expect(thumbs(page).first()).toBeInViewport({ ratio: 0.9 });
  const [strip, title] = await Promise.all([section(page).getByTestId("carousel-strip").boundingBox(), section(page).getByTestId("demo-title").boundingBox()]);
  expect(strip!.y + strip!.height).toBeLessThanOrEqual(title!.y);
});

test("icon-thumbnail: a screenshot shows its after picture, and one without a picture its kind's icon and title", async ({ page }) => {
  // The fixture's picture under the name `lastro demonstrate` gives it.
  const set = demonstrations();
  writeFileSync(join(WORK_DIR, "demonstrations", "I1-after.png"), "");
  Object.assign(set.demonstrations[0]!, { after: [".lastro/demonstrations/I1-after.png"] });
  writeFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.demonstrations.json"), JSON.stringify(set));
  await open(page);
  const picture = thumb(page, "Checkout with a total of 120");
  await expect(picture.locator("img")).toHaveAttribute("src", /I1-after\.png/);
  const table = thumb(page, "Fee by order total");
  await expect(table.locator("img")).toHaveCount(0);
  await expect(table.locator("svg")).toBeVisible();
  await expect(table).toHaveText("Fee by order total");
});

test("buttons: Previous and Next go one by one, off at the first and at the last", async ({ page }) => {
  await open(page);
  const next = section(page).getByTestId("carousel-next");
  const previous = section(page).getByTestId("carousel-previous");
  await expect(position(page)).toHaveText("1 / 9");
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(position(page)).toHaveText("2 / 9");
  await expect(section(page).getByTestId("demo-title")).toHaveText("Checkout with a total of 120");
  await previous.click();
  await expect(position(page)).toHaveText("1 / 9");
  await thumbs(page).last().click();
  await expect(next).toBeDisabled();
  await expect(previous).toBeEnabled();
});

test("arrow-keys: the left and right arrows go one by one from anywhere in the carousel", async ({ page }) => {
  await open(page);
  await thumbs(page).first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText("2 / 9");
  // The focus goes with the open thumbnail.
  await expect(thumbs(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(position(page)).toHaveText("1 / 9");
  await page.keyboard.press("ArrowLeft");
  await expect(position(page)).toHaveText("1 / 9");
  // At the end the button is off, but the keyboard still works from it.
  await thumbs(page).nth(7).click();
  await section(page).getByTestId("carousel-next").focus();
  await page.keyboard.press("Enter");
  await expect(position(page)).toHaveText("9 / 9");
  await page.keyboard.press("ArrowLeft");
  await expect(position(page)).toHaveText("8 / 9");
});

test("swipe: a finger across the demonstration goes to the next or back, but not where it already moves something", async ({ page }) => {
  await open(page);
  await thumb(page, "Checkout with a total of 120").click();
  await expect(section(page).locator('[data-testid="compare"] img').first()).toBeVisible();
  await section(page).scrollIntoViewIfNeeded();
  await swipePanel(page, "next");
  await expect(position(page)).toHaveText("3 / 9");
  await expect(section(page).getByTestId("compare-rows")).toBeVisible();
  await swipePanel(page, "previous");
  await expect(position(page)).toHaveText("2 / 9");
  // Up or down is the page's scroll, and in the slider the finger moves the comparison.
  const box = (await section(page).getByTestId("compare").boundingBox())!;
  await swipe(page, box.x + 20, box.x + 45, box.y + 20);
  await expect(position(page)).toHaveText("2 / 9");
  await section(page).locator('[data-mode="slider"]').first().click();
  await swipePanel(page, "next");
  await expect(section(page).getByTestId("compare-slider")).toBeVisible();
  await expect(position(page)).toHaveText("2 / 9");
});

test("one-only: a single demonstration has no position, buttons or thumbnails", async ({ page }) => {
  const set = demonstrations();
  writeFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.demonstrations.json"), JSON.stringify({ ...set, demonstrations: set.demonstrations.slice(1, 2) }));
  await open(page);
  await expect(section(page).getByTestId("demo-title")).toHaveText("Fee by order total");
  await expect(section(page).getByTestId("carousel-thumb")).toHaveCount(0);
  await expect(section(page).getByTestId("carousel-next")).toHaveCount(0);
  await expect(section(page).getByTestId("carousel-position")).toHaveCount(0);
});

test("only-the-strip-scrolls: at 390 px the thumbnails scroll sideways and the page does not", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const sideways = (testId?: string) => page.evaluate((id) => ((e) => e.scrollWidth - e.clientWidth)(id ? document.querySelector(`[data-testid="${id}"]`)! : document.documentElement), testId);
  expect(await sideways("carousel-strip")).toBeGreaterThan(0);
  for (let k = 0; k < 9; k++) {
    await thumbs(page).nth(k).click();
    await expect(position(page)).toHaveText(`${k + 1} / 9`);
    expect(await sideways()).toBeLessThanOrEqual(0);
  }
});

test("still-page: going between a tall and a short demonstration, however it is done, never moves the page", async ({ page }) => {
  // The screenshot is tall and slow to load; its neighbours, a flowchart and a table, are short.
  const tall = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600"><rect width="900" height="1600" fill="teal"/></svg>`;
  await page.route(/api\/files.*\.png/, async (route) => {
    await new Promise((r) => setTimeout(r, 300));
    await route.fulfill({ contentType: "image/svg+xml", body: tall });
  });
  await open(page);
  const strip = section(page).getByTestId("carousel-strip");
  const picture = section(page).locator('[data-testid="compare"] img').first();
  const tallShown = () => expect.poll(async () => (await picture.boundingBox())?.height ?? 0).toBeGreaterThan(400);
  const go = {
    thumbnail: (to: "short" | "tall") => thumbs(page).nth(to === "short" ? 2 : 1).evaluate((e: HTMLElement) => e.click()),
    button: (to: "short" | "tall") => section(page).getByTestId(to === "short" ? "carousel-next" : "carousel-previous").evaluate((e: HTMLElement) => e.click()),
    arrow: async (to: "short" | "tall") => {
      await section(page).getByRole("tab", { selected: true }).evaluate((e: HTMLElement) => e.focus({ preventScroll: true }));
      await page.keyboard.press(to === "short" ? "ArrowRight" : "ArrowLeft");
    },
    swipe: (to: "short" | "tall") => swipePanel(page, to === "short" ? "next" : "previous"),
  };
  for (const way of ["thumbnail", "button", "arrow", "swipe"] as const) {
    await page.reload();
    await thumbs(page).nth(1).click();
    await tallShown();
    await page.evaluate(() => document.fonts.ready);
    // The reader is on the demonstration, with the strip at the top of the screen.
    await strip.evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 90));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    // The farthest the strip and the page got from where they were, in any frame.
    await strip.evaluate((e) => {
      const at = () => [e.getBoundingClientRect().top, window.scrollY] as const;
      const [top, y] = at();
      const moved = ((window as unknown as { moved: { strip: number; page: number } }).moved = { strip: 0, page: 0 });
      const frame = () => {
        const now = at();
        moved.strip = Math.max(moved.strip, Math.round(Math.abs(now[0] - top)));
        moved.page = Math.max(moved.page, Math.round(Math.abs(now[1] - y)));
        requestAnimationFrame(frame);
      };
      frame();
    });
    await go[way]("short");
    await expect(position(page)).toHaveText("3 / 9");
    await expect(section(page).getByTestId("compare-rows")).toBeVisible();
    await go[way]("tall");
    await expect(position(page)).toHaveText("2 / 9");
    await tallShown();
    expect(await page.evaluate(() => (window as unknown as { moved: unknown }).moved), way).toEqual({ strip: 0, page: 0 });
  }
});
