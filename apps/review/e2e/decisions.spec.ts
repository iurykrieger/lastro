// one-intent-per-decision: an intent is one decision with every feature it affects. No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Proposal } from "../../../sdks/typescript/src/index.ts";
import { WORK_DIR, resetWorkspace } from "./fixture";

const FILE = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
const onDisk = (): Proposal => JSON.parse(readFileSync(FILE, "utf8"));
const NEW_RULE = "Standard orders whose total is over 150 ship for free; any other standard order pays the flat fee of 9.90.";
const ESTIMATE = "The estimate uses the threshold of 150.";

/** raise-free-shipping-threshold with I1 as a decision on two features: it changes a sentence of free-shipping and adds one to F-003, beside I3. */
test.beforeEach(() => {
  resetWorkspace();
  const p = onDisk();
  const [free, , estimate] = p.intents;
  const [f1, f3] = p.features;
  free!.sentence = { before: f1!.before!, after: NEW_RULE };
  free!.also = [{ change: "add", feature: "shipping-estimate", replaces: [], sentence: { before: "", after: ESTIMATE } }];
  estimate!.sentence = { before: "", after: f3!.after! };
  f3!.after = `${f3!.after} ${ESTIMATE}`;
  f3!.intents = ["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I3"];
  writeFileSync(FILE, JSON.stringify(p, null, 2));
});

const ENTRIES = { "raise-free-shipping-threshold.I1": ["free-shipping", "shipping-estimate"], "raise-free-shipping-threshold.I2": ["free-shipping"], "raise-free-shipping-threshold.I3": ["shipping-estimate"] };

test("the side menu lists every intent once with the features it affects inside, and no separate list of features", async ({ page }) => {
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

test("a feature opens its page from inside an intent and is marked in every intent that affects it", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const marked = page.getByTestId("side-menu").locator('[aria-current="page"]');
  await expect(marked).toHaveCount(1);
  await page.locator('[data-testid="menu-entry"][data-intent="raise-free-shipping-threshold.I1"] [data-testid="menu-feature"][data-feature="shipping-estimate"]').getByRole("link").click();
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
  await page.goto("#/proposals/raise-free-shipping-threshold/features/shipping-estimate/I3");
  const entry = page.getByTestId("menu-entry").first();
  for (const row of ["menu-intent", "menu-feature"]) {
    const name = entry.getByTestId(row).first().getByTestId("menu-name");
    await expect(name).toHaveAttribute("title", new RegExp(`^${long}`));
    const lines = await name.evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
    expect(lines).toBe(2);
  }
});

test("an intent's card shows the decision on top, then each affected feature with its sentence, which opens the feature's page", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const card = page.getByTestId("intent-view");
  await expect(card.getByRole("heading").first()).toHaveText("Threshold at 150");
  await expect(page.getByTestId("affects-count")).toHaveText("Affects 2 features");
  const affected = card.getByTestId("affected-feature");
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
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(page.getByTestId("demonstrations").getByTestId("demo-tab").first()).toBeVisible();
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

  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await page.getByTestId("intent-actions").getByRole("button", { name: "Amend" }).click();
  const save = page.getByRole("button", { name: "Save amendment" });
  await expect(save).toBeDisabled();
  await page.getByTestId("amend-features").locator('[data-feature="free-shipping"]').uncheck();
  await page.getByTestId("amend-features").locator('[data-feature="shipping-estimate"]').uncheck();
  await expect(save).toBeDisabled(); // a decision affects at least one feature
  await page.getByTestId("amend-features").locator('[data-feature="free-shipping"]').check();
  await save.click();
  await expect(page.getByTestId("affected-feature")).toHaveCount(1);
  const p = onDisk();
  expect(p.intents[0]).toMatchObject({ status: "amended", feature: "free-shipping", dropped: [{ feature: "shipping-estimate" }] });
  expect(p.features.map((c) => [c.feature, c.intents, !!c.stale])).toEqual([["free-shipping", ["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2"], true], ["shipping-estimate", ["raise-free-shipping-threshold.I3"], true]]);
});

test("an intent back for review because its features changed says which entered and which left", async ({ page }) => {
  const p = onDisk();
  p.intents[0]!.previous = { description: p.intents[0]!.description, feature: "free-shipping", features: ["free-shipping", "checkout-total"], approvals: ["bruno"] };
  writeFileSync(FILE, JSON.stringify(p, null, 2));
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await expect(page.getByTestId("previous")).toContainText("only because the features it affects changed");
  await expect(page.getByTestId("previous-features").getByRole("listitem")).toHaveText(["Now also affects: shipping-estimate", "No longer affects: checkout-total"]);
});
