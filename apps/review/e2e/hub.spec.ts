import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { HUB_LOOSE, HUB_PORT, HUB_REPO, HUB_WORKTREE } from "./fixture";

// The repository's persistent server (`lastro ui --hub`): one address for every worktree, and one list with all their proposals (P62).
const HUB = `http://localhost:${HUB_PORT}/`;
const SIDE = basename(HUB_WORKTREE);
const LOOSE = basename(HUB_LOOSE);
const RAISE = "raise-free-shipping-threshold";
const row = (page: Page, slug: string) => page.locator(`[data-testid="all-row"][data-slug="${slug}"]`);
const state = (page: Page, name: string) => page.locator(`[data-state-filter="${name}"]`);
const record = (root: string, slug: string) => join(root, ".lastro", "proposals", `${slug}.json`);

test("the persistent server's home is the app, with the open proposals of every worktree", async ({ page }) => {
  await page.goto(HUB);
  await expect(page.getByTestId("reviewer")).toHaveText("dana");
  await expect(page.locator("[data-worktree]")).toHaveCount(0);
  // A worktree without .lastro.yaml counts too.
  const express = row(page, "tracked-parcels");
  await expect(express.getByTestId("row-link")).toHaveText("A tracked parcel");
  await expect(express.getByTestId("id-pill")).toHaveText("P90");
  await expect(express.getByTestId("worktree-pill")).toHaveText(LOOSE);
  await expect(express).toContainText(/\d of \d+ intents settled/);
  await expect(express).toContainText("Changed on Nov 13");
  await expect(express).toContainText("waiting for you");
  await expect(express.getByTestId("proposal-status")).toHaveText("In review");
  // One row for a proposal that three worktrees hold, and the name opens its newest copy.
  await expect(row(page, RAISE)).toHaveCount(1);
  await row(page, RAISE).getByTestId("row-link").click();
  await expect(page).toHaveURL(new RegExp(`/w/${SIDE}/#/proposals/${RAISE}$`));
  await expect(page.getByRole("heading", { name: "Raise the free shipping threshold" }).first()).toBeVisible();
});

test("the list opens on what is in progress, and the filter shows the done ones and all", async ({ page }) => {
  await page.goto(HUB);
  await expect(state(page, "open")).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, RAISE)).toBeVisible();
  // Applied on main, and closed without being applied: neither is in progress.
  await expect(row(page, "free-shipping")).toHaveCount(0);
  await expect(row(page, "discount-codes-closed")).toHaveCount(0);
  await state(page, "done").click();
  await expect(page).toHaveURL(/state=done/);
  await expect(page.getByTestId("all-row")).toHaveCount(2);
  await expect(state(page, "done")).toContainText("2");
  await expect(row(page, "free-shipping").getByTestId("proposal-status")).toHaveText("Done");
  // Its document is on main: no worktree is shown, though two hold the record.
  await expect(row(page, "free-shipping").getByTestId("worktree-pill")).toHaveCount(0);
  await state(page, "all").click();
  await expect(row(page, "discount-codes-closed").getByTestId("proposal-status")).toHaveText("Closed");
  const n = await page.getByTestId("all-row").count();
  await expect(state(page, "all")).toContainText(String(n));
  await page.goBack();
  await expect(state(page, "done")).toHaveAttribute("aria-pressed", "true");
});

test("the worktree pill opens a menu with every worktree, the newest first, and choosing one opens the proposal there", async ({ page }) => {
  await page.goto(HUB);
  const pill = row(page, RAISE).getByTestId("worktree-pill");
  await expect(pill).toHaveText(`${SIDE}+2`);
  await pill.click();
  const menu = page.getByTestId("worktree-menu");
  await expect(menu.getByRole("menuitem")).toHaveCount(3);
  await expect(menu.getByRole("menuitem").nth(0)).toContainText(SIDE);
  await expect(menu.getByRole("menuitem").nth(0)).toContainText("newest");
  await expect(menu.getByRole("menuitem").nth(1)).toContainText("Nov 11");
  await menu.getByRole("menuitem").nth(2).click();
  await expect(page).toHaveURL(new RegExp(`/w/${basename(HUB_REPO)}/#/proposals/${RAISE}$`));
});

test("a proposal's page shows its worktree beside the name, only while it is not on main", async ({ page }) => {
  await page.goto(`${HUB}w/${SIDE}/#/proposals/${RAISE}`);
  await expect(page.getByTestId("proposal-heading").getByTestId("worktree-pill")).toHaveText(`${SIDE}+2`);
  await page.goto(`${HUB}w/${SIDE}/#/proposals/free-shipping`);
  await expect(page.getByTestId("proposal-heading").getByRole("heading")).toContainText("Free shipping");
  await expect(page.getByTestId("worktree-pill")).toHaveCount(0);
});

test("the search finds a proposal by name, number or shown worktree, and a filter leaves what waits for the reviewer", async ({ page }) => {
  await page.goto(HUB);
  const search = page.getByRole("searchbox");
  for (const q of ["tracked parcel", "p90", LOOSE]) {
    await search.fill(q);
    await expect(row(page, "tracked-parcels")).toBeVisible();
  }
  await search.fill("p90");
  await expect(page.getByTestId("all-row")).toHaveCount(1);
  await search.fill("nothing like this");
  await expect(page.getByText("No proposal with this search and these filters.")).toBeVisible();
  await search.fill("");
  await page.getByTestId("mine-filter").click();
  await expect(page).toHaveURL(/mine=on/);
  await expect(row(page, "tracked-parcels")).toBeVisible();
  await expect(page.getByTestId("all-row").filter({ hasNotText: "waiting for you" })).toHaveCount(0);
});

test("Features groups what the open proposals change: more than one, one, and the rest", async ({ page }) => {
  await page.goto(`${HUB}#/features`);
  const groups = page.getByTestId("feature-group");
  await expect(groups.first()).toHaveAttribute("data-group", "several");
  await expect(groups.last()).toHaveAttribute("data-group", "none");
  const shared = page.locator('[data-group="several"] [data-slug="free-shipping"]');
  await expect(shared).toContainText("A tracked parcel");
  await expect(shared).toContainText("Raise the free shipping threshold");
  await shared.getByRole("link", { name: "A tracked parcel" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${LOOSE}/#/proposals/tracked-parcels/features/free-shipping$`));
});

test("the list follows a proposal that changes in a worktree, without reloading", async ({ page }) => {
  const file = record(HUB_LOOSE, "tracked-parcels");
  const before = readFileSync(file, "utf8");
  await page.goto(HUB);
  await expect(row(page, "tracked-parcels")).toBeVisible();
  await page.evaluate(() => ((window as unknown as { same: boolean }).same = true));
  try {
    writeFileSync(file, before.replace("A tracked parcel", "Every parcel tracked"));
    await expect(row(page, "tracked-parcels").getByTestId("row-link")).toHaveText("Every parcel tracked");
    expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
  } finally {
    writeFileSync(file, before);
  }
});

test("a worktree that cannot be read shows its error, and the other proposals stay", async ({ page }) => {
  const file = record(HUB_LOOSE, "broken");
  writeFileSync(file, "{ not json");
  try {
    await page.goto(HUB);
    await expect(page.getByTestId("worktree-error")).toContainText(LOOSE);
    await expect(row(page, RAISE)).toBeVisible();
  } finally {
    rmSync(file);
  }
});

test("a done proposal that no worktree keeps opens its document on main", async ({ page }) => {
  await page.goto(`${HUB}#/proposals?state=done`);
  await row(page, "flat-fee").getByTestId("row-link").click();
  const doc = page.getByTestId("main-document");
  await expect(doc.getByTestId("proposal-status")).toHaveText("Done");
  await expect(doc).toContainText("What it does.");
  await expect(doc).toContainText("Applied");
});

test("a worktree's address opens its proposal, and the navigation leads back to every worktree's list", async ({ page }) => {
  await page.goto(`${HUB}w/${LOOSE}/#/proposals/tracked-parcels`);
  await expect(page.getByRole("heading", { name: "A tracked parcel" }).first()).toBeVisible();
  await page.getByTestId("proposal-heading").getByRole("link", { name: "Proposals" }).click();
  await expect(page).toHaveURL(`${HUB}#/proposals`);
  await expect(row(page, RAISE)).toBeVisible();
  // At the server's own address the proposal opens where its newest copy is.
  await page.goto(`${HUB}#/proposals/${RAISE}/proofs`);
  await expect(page).toHaveURL(new RegExp(`/w/${SIDE}/#/proposals/${RAISE}/proofs$`));
});

test("the list never scrolls sideways", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(HUB);
    await expect(row(page, RAISE)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("a worktree's page on the persistent server reviews that worktree's workspace", async ({ page }) => {
  // One intent at a time, at its own address (P-024).
  await page.goto(`${HUB}w/${SIDE}/#/proposals/raise-free-shipping-threshold/features/I2`);
  await expect(page.getByTestId("reviewer")).toHaveText("dana");
  const i2 = page.locator('[data-intent="raise-free-shipping-threshold.I2"]');
  await i2.getByRole("button", { name: "Approve" }).click();
  await expect(i2.getByTestId("approvals")).toContainText("1 of 2 approvals");
  const onDisk = (root: string) => JSON.parse(readFileSync(record(root, RAISE), "utf8")).intents[1].approvals;
  expect(onDisk(HUB_WORKTREE)).toEqual(["dana"]);
  // The main checkout's copy is another workspace: untouched.
  expect(onDisk(HUB_REPO)).toEqual([]);
  // A folder that is not a worktree of the repository is not served.
  expect((await page.request.get(`${HUB}w/elsewhere/`)).status()).toBe(404);
});
