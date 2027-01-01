import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { WORK_DIR, resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

const OPEN = "raise-free-shipping-threshold";
const slugs = (page: Page, row: string) => page.getByTestId(row).getByTestId("slug").allTextContents();
const mono = (page: Page) => page.getByTestId("page-names").getByTestId("slug").evaluate((e) => getComputedStyle(e).fontFamily);

test("the top of a proposal's, a feature's and a proof's page shows the slug and the id", async ({ page }) => {
  // The id and the old forms open the page the slug opens.
  for (const at of [OPEN, "P2", "p2", `P-${OPEN}`]) {
    await page.goto("about:blank");
    await page.goto(`#/proposals/${at}`);
    await expect(page.getByTestId("page-names").getByTestId("slug")).toHaveText(OPEN);
    await expect(page.getByTestId("page-names").getByTestId("id-pill")).toHaveText("P2");
  }
  expect(await mono(page)).toContain("Mono");
  await page.goto("#/features/F1");
  await expect(page.getByTestId("page-names").getByTestId("slug")).toHaveText("free-shipping");
  await expect(page.getByTestId("page-names").getByTestId("id-pill")).toHaveText("F1");
  await page.goto("#/proposals/P-order-counter/proofs/I-01/PRF41");
  await expect(page.getByTestId("proof-detail").getByTestId("slug")).toHaveText("count-is-exact");
  await expect(page.getByTestId("proof-detail").getByTestId("id-pill")).toHaveText("PRF41");
});

test("the proposal's page names its branch only when it is not the slug", async ({ page }) => {
  const file = join(WORK_DIR, "proposals", `${OPEN}.json`);
  const p = JSON.parse(readFileSync(file, "utf8"));
  await page.goto(`#/proposals/${OPEN}`);
  await expect(page.getByTestId("page-names")).toBeVisible();
  await expect(page.getByTestId("proposal-branch")).toHaveCount(0);
  writeFileSync(file, JSON.stringify({ ...p, branch: "claude/keen-austin" }, null, 2));
  await expect(page.getByTestId("proposal-branch")).toContainText("claude/keen-austin");
});

test("the command palette shows and finds slugs", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByTestId("proposal-row").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/^Type an id/).fill(OPEN);
  const item = page.getByTestId("palette-item").filter({ hasText: "Raise the free shipping threshold" }).first();
  await expect(item.getByTestId("slug")).toHaveText(OPEN);
  await expect(item.getByTestId("id-pill")).toHaveText("P2");
  await item.click();
  await expect(page).toHaveURL(new RegExp(`#/proposals/${OPEN}$`));
});

test("the slug's button copies it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await page.goto("#/proposals");
  await page.getByTestId("proposal-row").filter({ hasText: OPEN }).getByRole("button", { name: "Copy the slug" }).click();
  await expect.poll(copied).toBe(OPEN);
  // The row's link did not open.
  await expect(page).toHaveURL(/#\/proposals$/);
  await page.goto("#/features/free-shipping");
  await page.getByTestId("page-names").getByRole("button", { name: "Copy the slug" }).click();
  await expect.poll(copied).toBe("free-shipping");
  await expect(page.getByTestId("page-names").getByRole("button", { name: "Copied" })).toBeVisible();
});

test("the id is a discreet pill, and what has no id yet is marked new", async ({ page }) => {
  await page.goto("#/proposals");
  const row = page.getByTestId("proposal-row").filter({ hasText: OPEN });
  await expect(row.getByTestId("id-pill")).toHaveText("P2");
  const size = (id: string) => row.getByTestId(id).evaluate((e) => parseInt(getComputedStyle(e).fontWeight));
  expect(await size("id-pill")).toBeLessThan(await size("slug"));
  // A feature the proposal adds has a slug and no number until it is applied.
  await page.goto(`#/proposals/${OPEN}/features/shipping-estimate`);
  await expect(page.getByTestId("feature-view").getByTestId("id-pill").first()).toHaveText("new");
  await expect(page.getByTestId("feature-view").getByTestId("slug")).toHaveText("shipping-estimate");
});

test("sentences use the name, never the slug or the id", async ({ page }) => {
  await page.goto("#/features");
  await expect(page.getByTestId("feature-row").filter({ hasText: "Free shipping over a threshold" })).toContainText("in Raise the free shipping threshold");
  await page.goto("#/features/free-shipping");
  await expect(page.getByRole("region", { name: "Proposed changes" }).getByRole("link", { name: "Raise the free shipping threshold", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "History" }).getByRole("link", { name: "Free shipping", exact: true })).toBeVisible();
  await page.goto(`#/proposals/${OPEN}`);
  await expect(page).toHaveTitle("Raise the free shipping threshold · Lastro Review");
  const sentence = page.getByTestId("proposal-summary");
  await expect(sentence).toContainText("wants to change");
  await expect(sentence).not.toContainText(/P\d|raise-free/);
});

test("every proposal's row shows its slug", async ({ page }) => {
  await page.goto("#/proposals");
  await expect(page.getByTestId("proposal-row")).toHaveCount(7);
  const shown = await slugs(page, "proposal-row");
  expect(shown).toHaveLength(7);
  expect(shown).toContain(OPEN);
});

test("every feature's row shows its slug", async ({ page }) => {
  await page.goto("#/features");
  await expect(page.getByTestId("feature-row")).toHaveCount(2);
  expect(await slugs(page, "feature-row")).toEqual(["checkout-total", "free-shipping"]);
});

test("no list shows an old prefix", async ({ page }) => {
  for (const [at, row] of [["proposals", "proposal-row"], ["features", "feature-row"]] as const) {
    await page.goto(`#/${at}`);
    await expect(page.getByTestId(row).first()).toBeVisible();
    for (const text of await page.getByTestId(row).allTextContents()) expect(text).not.toMatch(/\b[PF]-[a-z0-9]/);
  }
});

test("choosing a column sorts, choosing it again inverts, and the address keeps the order", async ({ page }) => {
  const ids = () => page.getByTestId("proposal-row").getByTestId("id-pill").allTextContents();
  const sort = page.getByTestId("sort");
  await page.goto("#/proposals");
  await expect(page.getByTestId("proposal-row")).toHaveCount(7);
  const numbers = (await ids()).map((x) => Number(x.slice(1)));
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
  await sort.getByRole("button", { name: "Slug" }).click();
  await expect(page).toHaveURL(/sort=slug/);
  const up = [...(await slugs(page, "proposal-row"))].sort();
  await expect.poll(() => slugs(page, "proposal-row")).toEqual(up);
  await sort.getByRole("button", { name: "Slug" }).click();
  await expect(page).toHaveURL(/sort=-slug/);
  await expect.poll(() => slugs(page, "proposal-row")).toEqual([...up].reverse());
  await page.reload();
  await expect(sort.getByRole("button", { name: "Slug" })).toHaveAttribute("data-dir", "desc");
  await expect.poll(() => slugs(page, "proposal-row")).toEqual([...up].reverse());
  // The filters and the order live together, and a whole id brings its item first.
  await page.getByLabel("Search proposals", { exact: true }).fill("p2");
  await expect(page.getByTestId("proposal-row").first().getByTestId("id-pill")).toHaveText("P2");
  await expect(page).toHaveURL(/q=p2&sort=-slug/);
});
