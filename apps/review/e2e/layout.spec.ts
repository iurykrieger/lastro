// P-015: the review app across the screen's width (UC-085) and its typography (UC-086). No test writes a screenshot.
import { expect, test, type Page } from "@playwright/test";
import { resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());
// The widths are set by each test; the phone project already runs the rest of the suite at its own width.
test.skip(({ isMobile }) => isMobile, "sets its own window widths");

const CHANGES = "#/proposals/P-002/changes";

async function at(page: Page, width: number, url = CHANGES) {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Each rendered column's width in px, in order. */
const widths = (page: Page) => page.getByTestId("column").evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().width)));

test("the proposal page shows one column at 390 px, two at 1280 px and three at 1920 px, and never scrolls sideways", async ({ page }) => {
  await at(page, 390);
  await expect(page.getByTestId("columns")).toHaveAttribute("data-columns", "1");
  await expect(page.getByTestId("column-border")).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // The intent opens on top of the list.
  await page.locator('[data-intent="P-002.I-01"]').getByRole("link", { name: "Threshold at 150" }).click();
  await expect(page.getByTestId("intent-sheet")).toBeVisible();

  await at(page, 1280);
  await expect(page.getByTestId("columns")).toHaveAttribute("data-columns", "2");
  await expect(page.getByTestId("column")).toHaveCount(2);
  await expect(page.getByTestId("column-border")).toHaveCount(1);
  // The first intent that is not settled is open beside the list, with its Behavior panel under it.
  const detail = page.getByTestId("intent-detail");
  await expect(detail).toHaveAttribute("data-intent-detail", "P-002.I-01");
  await expect(detail.getByTestId("behavior")).toBeVisible();
  await expect(page.getByTestId("behavior-column")).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await at(page, 1920);
  await expect(page.getByTestId("columns")).toHaveAttribute("data-columns", "3");
  await expect(page.getByTestId("column")).toHaveCount(3);
  await expect(page.getByTestId("column-border")).toHaveCount(2);
  const third = page.getByTestId("behavior-column");
  await expect(third.getByTestId("behavior")).toBeVisible();
  await expect(third.getByTestId("intent-proofs")).toBeVisible();
  await expect(page.getByTestId("intent-detail").getByTestId("behavior")).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("pages fill the window's width beside a sidebar on the left, instead of a centered column", async ({ page }) => {
  for (const url of ["#/proposals", "#/usecases", CHANGES]) {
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

test("a selected intent opens in the column beside the list, and review works from there", async ({ page }) => {
  await at(page, 1280);
  await page.getByRole("button", { name: /Change reviewer/ }).or(page.getByLabel("Your name")).first().click();
  await page.getByLabel("Your name").fill("carol");
  await page.getByRole("button", { name: "Review as" }).click();
  await page.locator('[data-intent="P-002.I-02"]').getByRole("link", { name: /Express/ }).click();
  await expect(page).toHaveURL(/intent=P-002\.I-02$/);
  const detail = page.locator('[data-intent-detail="P-002.I-02"]');
  await expect(detail).toBeVisible();
  await expect(page.locator('[data-intent="P-002.I-02"]')).toHaveAttribute("aria-current", "true");
  await detail.getByRole("button", { name: "Approve" }).click();
  await expect(detail.locator('[data-sheet-intent="P-002.I-02"]').getByTestId("approvals")).toContainText("1 of 2 approvals");
  await expect(page.locator('[data-intent="P-002.I-02"]').getByTestId("approvals")).toContainText("1 of 2 approvals");
});

test("every border between rendered columns can be dragged, and the widths survive a reload", async ({ page }) => {
  await at(page, 1920);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const borders = page.getByTestId("column-border");
  await expect(borders).toHaveCount(2);
  const before = await widths(page);
  for (const [i, dx] of [
    [0, 120],
    [1, -90],
  ] as const) {
    const box = (await borders.nth(i).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx / 2, box.y + 40, { steps: 4 });
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + 40, { steps: 4 });
    await page.mouse.up();
  }
  const after = await widths(page);
  expect(after[0]! - before[0]!).toBeGreaterThan(100);
  expect(after[2]! - before[2]!).toBeGreaterThan(70);
  // The keyboard moves a border too.
  await borders.nth(0).focus();
  await page.keyboard.press("ArrowLeft");
  const keyed = await widths(page);
  expect(keyed[0]!).toBeLessThan(after[0]!);
  await page.reload();
  await expect(page.getByTestId("column")).toHaveCount(3);
  const reloaded = await widths(page);
  reloaded.forEach((w, i) => expect(Math.abs(w - keyed[i]!)).toBeLessThanOrEqual(2));
  // Two columns keep their own widths, also across a reload.
  await at(page, 1280);
  const b = (await borders.first().boundingBox())!;
  await page.mouse.move(b.x + 4, b.y + 40);
  await page.mouse.down();
  await page.mouse.move(b.x - 100, b.y + 40, { steps: 5 });
  await page.mouse.up();
  const two = await widths(page);
  await page.reload();
  await expect(page.getByTestId("column")).toHaveCount(2);
  (await widths(page)).forEach((w, i) => expect(Math.abs(w - two[i]!)).toBeLessThanOrEqual(2));
});

test("prose keeps a line length of about 75 characters, whatever the column's width", async ({ page }) => {
  await at(page, 1920, "#/proposals/P-002");
  const checks = await page.evaluate(() => {
    const els = [document.querySelector("[data-testid=prose] .measure"), document.querySelector("header .measure")].filter(Boolean) as HTMLElement[];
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
  expect(checks).toHaveLength(2);
  for (const c of checks) expect(c.width).toBeLessThanOrEqual(c.limit + 1);
  await at(page, 1920);
  const intent = await page.locator('[data-intent="P-002.I-01"] p.measure').first().evaluate((el) => {
    const em = parseFloat(getComputedStyle(el).fontSize);
    return { width: el.getBoundingClientRect().width, em, maxWidth: getComputedStyle(el).maxWidth };
  });
  expect(intent.maxWidth).not.toBe("none");
  expect(intent.width / intent.em).toBeLessThan(75);
});

test("the proposals and use cases lists show their facts as columns of each row", async ({ page }) => {
  await at(page, 1280, "#/proposals");
  const headers = page.getByTestId("proposals-table").getByRole("columnheader");
  await expect(headers).toHaveText(["Id", "Proposal", "Status", "Stage", "Intents settled", "Use cases", "Open threads", "Submitted by", "Last proof run"]);
  const row = page.getByTestId("proposal-row").filter({ hasText: "P-002" });
  const cells = row.getByRole("cell");
  await expect(cells).toHaveCount(9);
  // One line: the cells sit side by side, left to right, none wrapped under the name.
  const boxes = await cells.evaluateAll((cs) => cs.map((c) => c.getBoundingClientRect().toJSON() as DOMRect));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.left).toBeGreaterThanOrEqual(boxes[i - 1]!.right - 1);
  const bottom = Math.min(...boxes.map((b) => b.bottom));
  for (const b of boxes) expect(b.top).toBeLessThan(bottom);
  await expect(row.getByTestId("cell-intents")).toContainText("0/3");
  await expect(page.getByTestId("proposal-row").filter({ hasText: "P-003" }).getByRole("cell").last().locator("time")).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await at(page, 1280, "#/usecases");
  await expect(page.getByTestId("usecases-table").getByRole("columnheader")).toHaveText(["Id", "Use case", "Proofs", "Changes in review", "Last changed by"]);
  const uc = page.getByTestId("usecase-row").filter({ hasText: "UC-001" });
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
  await at(page, 1920);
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
  await at(page, 1920);
  const roles = await page.evaluate(() =>
    Object.fromEntries(
      ["type-title", "type-heading", "type-name", "type-label", "type-meta", "type-id"].map((r) => [
        r,
        [...new Set([...document.querySelectorAll(`.${r}`)].map((e) => `${getComputedStyle(e).fontSize} ${getComputedStyle(e).fontWeight}`))],
      ]),
    ),
  );
  for (const [role, styles] of Object.entries(roles)) expect(styles, role).toHaveLength(1);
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
