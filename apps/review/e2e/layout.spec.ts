// P-015, P-020 and P-024: the review app across the screen's width (F-101) and its typography (F-086). No test writes a screenshot.
import { expect, test, type Page } from "@playwright/test";
import { REVIEWER_PORTS, resetWorkspace, tab } from "./fixture";

test.beforeEach(() => resetWorkspace());
// The widths are set by each test; the phone project already runs the rest of the suite at its own width.
test.skip(({ isMobile }) => isMobile, "sets its own window widths");

const CHANGES = "#/proposals/raise-free-shipping-threshold/features";

async function at(page: Page, width: number, url = CHANGES) {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Each rendered column's width in px, in order. */
const widths = (page: Page) => page.getByTestId("column").evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().width)));

test("the features tab stacks its side menu above the content at 390 px and puts it beside the content at 1280 and 1920 px, never scrolling sideways", async ({ page }) => {
  await at(page, 390);
  await expect(page.getByTestId("menu-layout")).toHaveAttribute("data-columns", "1");
  await expect(page.getByTestId("column-border")).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // Above the feed, the list of intents is a bar with one number each.
  await expect(page.getByTestId("menu-intent")).toHaveCount(0);
  await page.getByTestId("intent-bar").getByRole("link", { name: "2. " }).click();
  await expect(page.locator('[data-intent="raise-free-shipping-threshold.I2"]').getByRole("heading", { level: 2 })).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  for (const width of [1280, 1920]) {
    await at(page, width);
    await expect(page.getByTestId("menu-layout")).toHaveAttribute("data-columns", "2");
    await expect(page.getByTestId("column")).toHaveCount(2);
    await expect(page.getByTestId("column-border")).toHaveCount(1);
    // The menu is the narrower column, beside the feed of intents.
    const [menu, content] = await widths(page);
    expect(menu!).toBeLessThan(content!);
    await expect(page.getByTestId("feed").getByTestId("intent-view")).toHaveCount(3);
    expect(await overflow(page), `${width} px`).toBeLessThanOrEqual(0);
  }
});

test("an intent's view holds its sentence, demonstrations and review; its proofs and evidence are in the Proofs tab", async ({ page }) => {
  await at(page, 1920, "#/proposals/order-counter/features/I1");
  const view = page.locator('[data-testid="intent-view"][data-intent="order-counter.I1"]');
  await expect(view.getByTestId("demonstrations")).toBeVisible();
  await tab(view, "features").click();
  await expect(view.getByTestId("intent-sentence")).toBeVisible();
  await expect(view.getByTestId("approvals")).toBeVisible();
  await expect(view.getByTestId("evidence")).toHaveCount(0);
  await expect(view.getByTestId("intent-proofs")).toHaveCount(0);
  await at(page, 1920, "#/proposals/order-counter/proofs/I1");
  const overview = page.locator('[data-testid="proofs-intent"][data-intent="order-counter.I1"]');
  await expect(overview.getByTestId("proof-counts")).toBeVisible();
  await expect(overview.getByTestId("proofs-table")).toBeVisible();
  await expect(overview.getByTestId("evidence").getByTestId("evidence-map")).toContainText("Orders page");
  await expect(overview.getByTestId("evidence-map")).toContainText("Depends on: free-shipping");
  // Threads and comments on the intent are in its view, while the proposal is in review.
  await at(page, 1920, "#/proposals/raise-free-shipping-threshold/features/I1");
  const i1 = page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I1"]');
  await tab(i1, "comments").click();
  await expect(i1.getByLabel("Comment on this intent")).toBeVisible();
});

// conversation (I1, I9): the review card left the top; it is the Conversation's sidebar, right of the timeline
// from 1280 px; below that, the strip under the tabs takes its place (proposta-sempre-a-vista, e2e/aside.spec.ts).
test("the review card is the Conversation's sidebar: beside the timeline when wide, in the strip above it when narrow", async ({ page }) => {
  for (const width of [1280, 1920]) {
    await at(page, width, "#/proposals/raise-free-shipping-threshold/conversation");
    const card = (await page.getByTestId("conversation-sidebar").boundingBox())!;
    const timeline = (await page.getByTestId("timeline").boundingBox())!;
    expect(card.x, `${width}`).toBeGreaterThan(timeline.x + timeline.width - 1);
    await expect(page.getByTestId("proposal-header").getByTestId("review-box")).toHaveCount(0);
  }
  await at(page, 390, "#/proposals/raise-free-shipping-threshold/conversation");
  await expect(page.getByTestId("conversation-sidebar")).toBeHidden();
  const card = (await page.getByTestId("proposal-strip").boundingBox())!;
  const timeline = (await page.getByTestId("timeline").boundingBox())!;
  expect(card.y + card.height).toBeLessThanOrEqual(timeline.y + 1);
});

test("pages fill the window's width beside a sidebar on the left, instead of a centered column", async ({ page }) => {
  for (const url of ["#/proposals", "#/features", CHANGES]) {
    await at(page, 1920, url);
    const sidebar = await page.getByTestId("sidebar").boundingBox();
    const main = await page.getByTestId("main").boundingBox();
    expect(sidebar!.x).toBe(0);
    expect(main!.x).toBeGreaterThanOrEqual(sidebar!.width - 1);
    // A fixed side margin, not a column at most 80 rem (1280 px) wide in the middle.
    expect(main!.x + main!.width).toBeGreaterThanOrEqual(1920 - 1);
    const content = await page.getByTestId("main").evaluate((m) => {
      const r = m.firstElementChild!.getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    expect(1920 - content.right).toBeLessThanOrEqual(32);
    expect(content.right - content.left).toBeGreaterThan(1280);
  }
});

test("an intent selected in the side menu opens beside it, review works from there, and its dot follows", async ({ page }) => {
  // carol's own server (P-014): the page cannot switch reviewer.
  await at(page, 1280, `http://localhost:${REVIEWER_PORTS.carol}/${CHANGES}`);
  const entry = page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I2"]');
  await expect(entry.getByRole("img")).toHaveAttribute("data-tone", "amber");
  await entry.getByRole("link").click();
  await expect(page).toHaveURL(/features\/free-shipping\/I2$/);
  await expect(entry.getByRole("link")).toHaveAttribute("aria-current", "page");
  const view = page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I2"]');
  await view.getByRole("button", { name: "Approve" }).click();
  await expect(view.getByTestId("approvals")).toContainText("1 of 2 approvals");
  // Approved by carol, still waiting for a second reviewer.
  await expect(entry.getByRole("img")).toHaveAttribute("data-tone", "gray");
});

test("the border between the side menu and the content can be dragged, and its width survives a reload", async ({ page }) => {
  for (const width of [1920, 1280]) {
    await at(page, width);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const border = page.getByTestId("column-border");
    await expect(border).toHaveCount(1);
    const before = await widths(page);
    const box = (await border.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 60, box.y + 40, { steps: 4 });
    await page.mouse.move(box.x + box.width / 2 - 120, box.y + 40, { steps: 4 });
    await page.mouse.up();
    const after = await widths(page);
    expect(before[0]! - after[0]!).toBeGreaterThan(100);
    expect(after[1]! - before[1]!).toBeGreaterThan(100);
    // The keyboard moves it too.
    await border.focus();
    await page.keyboard.press("ArrowRight");
    const keyed = await widths(page);
    expect(keyed[0]!).toBeGreaterThan(after[0]!);
    await page.reload();
    await expect(page.getByTestId("column")).toHaveCount(2);
    (await widths(page)).forEach((w, i) => expect(Math.abs(w - keyed[i]!)).toBeLessThanOrEqual(2));
  }
});

test("prose keeps a line length of about 75 characters, whatever the column's width", async ({ page }) => {
  await at(page, 1920, "#/proposals/raise-free-shipping-threshold/conversation");
  const checks = await page.evaluate(() => {
    // The Conversation's prose uses its card's whole width (conversation I11); the header's description keeps the measure.
    const els = [document.querySelector("header .measure")].filter(Boolean) as HTMLElement[];
    return els.map((el) => {
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
      probe.style.font = getComputedStyle(el).font;
      probe.textContent = "0".repeat(75);
      document.body.append(probe);
      const limit = probe.getBoundingClientRect().width;
      probe.remove();
      return { width: el.getBoundingClientRect().width, limit };
    });
  });
  expect(checks).toHaveLength(1);
  for (const c of checks) expect(c.width).toBeLessThanOrEqual(c.limit + 1);
  await at(page, 1920, "#/proposals/raise-free-shipping-threshold/features/I1");
  // The intent's card: the feature's sentence, read before or after, keeps the same measure.
  const i1 = page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I1"]');
  await tab(i1, "features").click();
  await i1.getByTestId("sentence-switch").getByRole("radio", { name: "After only" }).click();
  const intent = await i1.getByTestId("sentence-text").first().locator("p").evaluate((el) => {
    const em = parseFloat(getComputedStyle(el).fontSize);
    return { width: el.getBoundingClientRect().width, em, maxWidth: getComputedStyle(el).maxWidth };
  });
  expect(intent.maxWidth).not.toBe("none");
  expect(intent.width / intent.em).toBeLessThan(75);
});

test("the proposals and features lists show their facts as columns of each row", async ({ page }) => {
  // Nine columns need a wide window beside the sidebar; below 1536 px the rows stack.
  await at(page, 1600, "#/proposals");
  const headers = page.getByTestId("proposals-table").getByRole("columnheader");
  await expect(headers).toHaveText(["Id", "Proposal", "Status", "Stage", "Intents settled", "Features", "Open threads", "Submitted by", "Last proof run"]);
  const row = page.getByTestId("proposal-row").filter({ hasText: "raise-free-shipping-threshold" });
  const cells = row.getByRole("cell");
  await expect(cells).toHaveCount(9);
  // One line: the cells sit side by side, left to right, none wrapped under the name.
  const boxes = await cells.evaluateAll((cs) => cs.map((c) => c.getBoundingClientRect().toJSON() as DOMRect));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.left).toBeGreaterThanOrEqual(boxes[i - 1]!.right - 1);
  const bottom = Math.min(...boxes.map((b) => b.bottom));
  for (const b of boxes) expect(b.top).toBeLessThan(bottom);
  await expect(row.getByTestId("cell-intents")).toContainText("0/3");
  await expect(page.locator('[data-testid="proposal-row"][data-slug="discount-codes"]').getByRole("cell").last().locator("time")).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // The name keeps room to read.
  expect(boxes[1]!.width).toBeGreaterThan(200);

  await at(page, 1280, "#/proposals");
  await expect(page.getByTestId("proposals-table").getByRole("columnheader").first()).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await at(page, 1280, "#/features");
  await expect(page.getByTestId("features-table").getByRole("columnheader")).toHaveText(["Id", "Feature", "Proofs", "Changes in review", "Last changed by"]);
  const uc = page.locator('[data-testid="feature-row"][data-slug="free-shipping"]');
  await expect(uc.getByRole("cell")).toHaveCount(5);
  await expect(uc.getByRole("cell").nth(2)).toContainText("proof");
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // At phone width the same rows stack, still without sideways scroll.
  await at(page, 390, "#/proposals");
  await expect(page.getByTestId("proposals-table").getByRole("columnheader").first()).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("text is set in the bundled Inter, ids in the bundled JetBrains Mono, and counts in tabular figures, with no font from the network", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "font" && !r.url().startsWith("http://localhost")) external.push(r.url());
  });
  await at(page, 1920, `${CHANGES}/free-shipping`);
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => ({
    body: getComputedStyle(document.body).fontFamily,
    id: getComputedStyle(document.querySelector(".type-id")!).fontFamily,
    inter: document.fonts.check('16px "Inter Variable"'),
    mono: document.fonts.check('12px "JetBrains Mono Variable"'),
    loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")),
    count: getComputedStyle(document.querySelector("[data-count]")!).fontVariantNumeric,
  }));
  expect(fonts.body).toMatch(/^"?Inter Variable/);
  expect(fonts.id).toMatch(/^"?JetBrains Mono Variable/);
  expect(fonts.loaded).toEqual(expect.arrayContaining(["Inter Variable", "JetBrains Mono Variable"]));
  expect(fonts.count).toContain("tabular-nums");
  expect(external).toEqual([]);
  // Every id on the page is in the mono font.
  const ids = await page.locator(".type-id").evaluateAll((els) => els.map((e) => getComputedStyle(e).fontFamily));
  expect(ids.length).toBeGreaterThan(3);
  for (const f of ids) expect(f).toMatch(/JetBrains Mono/);
});

test("each role of the type scale has one size and weight", async ({ page }) => {
  await at(page, 1920, `${CHANGES}/free-shipping`);
  const roles = await page.evaluate(() =>
    Object.fromEntries(
      ["type-title", "type-heading", "type-name", "type-label", "type-meta", "type-id"].map((r) => [
        r,
        [...new Set([...document.querySelectorAll(`.${r}`)].map((e) => `${getComputedStyle(e).fontSize} ${getComputedStyle(e).fontWeight}`))],
      ]),
    ),
  );
  for (const [role, styles] of Object.entries(roles)) expect(styles.length, role).toBeLessThanOrEqual(1);
  for (const role of ["type-title", "type-name", "type-meta", "type-id"]) expect(roles[role], role).toHaveLength(1);
  const size = (s: string) => parseFloat(s);
  expect(size(roles["type-title"]![0]!)).toBeGreaterThan(size(roles["type-name"]![0]!));
  expect(size(roles["type-name"]![0]!)).toBeGreaterThan(size(roles["type-meta"]![0]!));
});

/** WCAG contrast of two colors given as computed `rgb(...)` strings. */
function contrast(a: string, b: string) {
  const lum = (c: string) => {
    const [r, g, b2] = c.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b2!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

for (const scheme of ["light", "dark"] as const) {
  test(`text keeps a contrast of at least 4.5:1 on its surfaces in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await at(page, 1280);
    const colors = await page.evaluate(() => {
      const probe = (cls: string) => {
        const el = document.createElement("div");
        el.className = cls;
        document.body.append(el);
        const s = getComputedStyle(el);
        const out = { color: s.color, background: s.backgroundColor };
        el.remove();
        return out;
      };
      return {
        bg: probe("bg-background").background,
        card: probe("bg-card").background,
        muted: probe("bg-muted").background,
        fg: probe("text-foreground").color,
        mutedFg: probe("text-muted-foreground").color,
      };
    });
    for (const surface of [colors.bg, colors.card, colors.muted])
      for (const text of [colors.fg, colors.mutedFg]) expect(contrast(text, surface), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  });
}
