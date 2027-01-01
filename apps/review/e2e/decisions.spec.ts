// one-intent-per-decision: an intent is one decision with every feature it affects. No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Proposal } from "../../../sdks/typescript/src/index.ts";
import { WORK_DIR, resetWorkspace, card, more, openCard, tab, twoFeatures, NEW_RULE, ESTIMATE } from "./fixture";

const FILE = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
const onDisk = (): Proposal => JSON.parse(readFileSync(FILE, "utf8"));

test.beforeEach(() => {
  resetWorkspace();
  twoFeatures();
});

const ENTRIES = { "raise-free-shipping-threshold.I1": ["free-shipping", "shipping-estimate"], "raise-free-shipping-threshold.I2": ["free-shipping"], "raise-free-shipping-threshold.I3": ["shipping-estimate"] };

test("the side menu lists every intent once with the features it affects inside, and no separate list of features", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the side menu; a phone has the bar of numbers
  for (const at of ["", "/shipping-estimate", "/shipping-estimate/I1"]) {
    await page.goto(`#/proposals/raise-free-shipping-threshold/features${at}`);
    const entries = page.getByTestId("menu-entry");
    await expect(entries).toHaveCount(3);
    const listed = await entries.evaluateAll((all) => all.map((e) => [e.getAttribute("data-intent"), [...e.querySelectorAll('[data-testid="menu-feature"]')].map((f) => f.getAttribute("data-feature"))]));
    expect(Object.fromEntries(listed)).toEqual(ENTRIES);
    // Every feature row is inside an intent, visible without opening anything, and indented under its name.
    await expect(page.getByTestId("side-menu").getByTestId("menu-feature")).toHaveCount(4);
    for (const row of await page.getByTestId("menu-feature").all()) await expect(row).toBeVisible();
    await expect(page.getByTestId("side-menu").getByRole("heading")).toHaveText(["Intents"]);
  }
  const x = (id: string) => page.getByTestId("menu-entry").first().getByTestId(id).first().getByTestId("menu-name").evaluate((e) => e.getBoundingClientRect().left);
  expect(await x("menu-feature")).toBeGreaterThanOrEqual(await x("menu-intent"));
});

test("a feature inside an intent opens the intent on it, and the feature's own page marks it in every intent that affects it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the side menu; a phone has the bar of numbers
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const marked = page.getByTestId("side-menu").locator('[aria-current="page"]');
  await expect(marked).toHaveCount(1);
  // In the menu it stays in the feed: the intent's Features tab, on that feature.
  await page.locator('[data-testid="menu-entry"][data-intent="raise-free-shipping-threshold.I1"] [data-testid="menu-feature"][data-feature="shipping-estimate"]').getByRole("link").click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/shipping-estimate\/I1$/);
  await expect(tab(card(page), "features")).toHaveAttribute("aria-selected", "true");
  await expect(marked).toHaveCount(2);
  // Its name in the card opens its page.
  await card(page).locator('[data-feature="shipping-estimate"]').getByTestId("affected-feature-link").click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/shipping-estimate$/);
  await expect(page.getByTestId("feature-view")).toHaveAttribute("data-feature", "shipping-estimate");
  await expect(marked).toHaveCount(2);
  for (const intent of ["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I3"]) {
    await expect(page.locator(`[data-testid="menu-entry"][data-intent="${intent}"] [data-testid="menu-feature"][data-feature="shipping-estimate"] a`)).toHaveAttribute("aria-current", "page");
  }
});

test("a long name in the side menu takes two lines, never three, and keeps the whole name in its title", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the menu beside the content, in its narrow column
  const long = "Free shipping over a threshold that depends on the country, on the season, on the customer's plan and on the weight of everything in the cart";
  const p = JSON.parse(readFileSync(FILE, "utf8"));
  p.intents[0].name = long;
  p.features[0].name = long;
  writeFileSync(FILE, JSON.stringify(p, null, 2));
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/shipping-estimate/I3");
  const entry = page.getByTestId("menu-entry").first();
  for (const row of ["menu-intent", "menu-feature"]) {
    const name = entry.getByTestId(row).first().getByTestId("menu-name");
    await expect(name).toHaveAttribute("title", new RegExp(`^${long}`));
    const lines = await name.evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
    expect(lines).toBe(2);
  }
});

test("an intent's Features tab shows each affected feature with its sentence, and a feature's name opens its page", async ({ page }) => {
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(card(page).getByRole("heading").first()).toHaveText("Threshold at 150");
  await expect(tab(card(page), "features")).toHaveText("Features2");
  await tab(card(page), "features").click();
  const affected = card(page).getByTestId("affected-feature");
  await expect(affected).toHaveCount(2);
  await expect(affected.nth(0)).toContainText(NEW_RULE);
  await expect(affected.nth(0)).toContainText("modify");
  await expect(affected.nth(1)).toContainText(ESTIMATE);
  await expect(affected.nth(1)).toContainText("add");
  // The other intent's sentence of the same feature is not this decision's.
  await expect(affected.nth(1)).not.toContainText("Before payment");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await affected.nth(1).getByTestId("affected-feature-link").click();
  await expect(page.getByTestId("feature-view")).toHaveAttribute("data-feature", "shipping-estimate");
});

test("the card keeps the intent's demonstrations, and each affected feature's page its own section with the global one", async ({ page }) => {
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(card(page).getByTestId("demonstrations").getByTestId("demo-tab").first()).toBeVisible();
  for (const feature of ["free-shipping", "shipping-estimate"]) {
    await page.goto(`#/proposals/raise-free-shipping-threshold/features/${feature}`);
    await expect(page.getByTestId("global-demonstration")).toBeVisible();
    await expect(page.locator('[data-testid="feature-intent"]').filter({ hasText: "Threshold at 150" })).toHaveCount(1);
  }
  await expect(page.getByTestId("global-demonstration").getByTestId("demo-tab")).toHaveText(["Flowchart"]);
});

test("amending takes a feature off the decision, and approving a feature names the others it changes", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/shipping-estimate");
  await page.getByTestId("approve-feature").click();
  await expect(page.getByTestId("approve-group")).toHaveCount(1);
  await expect(page.getByTestId("approve-also")).toHaveText(["Also changes Free shipping over a threshold"]);
  await page.getByTestId("approve-dialog").getByRole("button", { name: "Cancel" }).click();

  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await more(card(page), "Amend");
  const save = page.getByRole("button", { name: "Save amendment" });
  await expect(save).toBeDisabled();
  await page.getByTestId("amend-features").locator('[data-feature="free-shipping"]').uncheck();
  await page.getByTestId("amend-features").locator('[data-feature="shipping-estimate"]').uncheck();
  await expect(save).toBeDisabled(); // a decision affects at least one feature
  await page.getByTestId("amend-features").locator('[data-feature="free-shipping"]').check();
  await save.click();
  await expect(tab(card(page), "features")).toHaveText("Features1");
  const p = onDisk();
  expect(p.intents[0]).toMatchObject({ status: "amended", feature: "free-shipping", dropped: [{ feature: "shipping-estimate" }] });
  expect(p.features.map((c) => [c.feature, c.intents, !!c.stale])).toEqual([["free-shipping", ["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2"], true], ["shipping-estimate", ["raise-free-shipping-threshold.I3"], true]]);
});

test("an intent back for review because its features changed says which entered and which left", async ({ page }) => {
  const p = onDisk();
  p.intents[0]!.previous = { description: p.intents[0]!.description, feature: "free-shipping", features: ["free-shipping", "checkout-total"], approvals: ["bruno"] };
  writeFileSync(FILE, JSON.stringify(p, null, 2));
  await openCard(page, "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(card(page).getByTestId("previous")).toContainText("only because the features it affects changed");
  await expect(card(page).getByTestId("previous-features").getByRole("listitem")).toHaveText(["Now also affects: shipping-estimate", "No longer affects: checkout-total"]);
});
