// The Decisions tab (aba-de-decisoes-e-pendencias): the only place to answer what depends on the reviewer. No test
// writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Proposal } from "@lastro/sdk";
import { WORK_DIR, resetWorkspace } from "./fixture";

const FILE = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
const change = (edit: (p: Proposal) => void) => {
  const p = JSON.parse(readFileSync(FILE, "utf8")) as Proposal;
  edit(p);
  writeFileSync(FILE, JSON.stringify(p, null, 2));
};
/** raise-free-shipping-threshold with a second decision, on its first intent. */
const twoDecisions = () => change((p) => p.decisions.push({ ...p.decisions[0]!, id: "D2", name: "Who sees the estimate", question: "Do guests see the shipping estimate?", intents: ["raise-free-shipping-threshold.I1"] }));
const tab = (page: Page) => page.getByRole("tab", { name: /^Decisions/ });

test.beforeEach(() => resetWorkspace());

test("tab-and-badge: the Decisions tab comes right after the Conversation, says how many depend on the reviewer and names the intents each one changes", async ({ page }) => {
  twoDecisions();
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(tab(page)).toBeVisible();
  const names = await page.getByRole("tab").allInnerTexts();
  expect(names.slice(0, 3).map((n) => n.split(/\s/)[0])).toEqual(["Summary", "Conversation", "Decisions"]);
  await expect(tab(page).getByTestId("tab-waiting")).toHaveText("2 for you");
  await expect(tab(page).getByTestId("tab-waiting")).toHaveAttribute("title", "2 decisions wait for your answer");
  await tab(page).click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/decisions$/);
  const header = page.getByTestId("decisions-header");
  await expect(header).toContainText("2 decisions depend on you");
  await expect(header).toContainText("the AI does not choose for you");
  await expect(page.getByTestId("decisions-progress")).toHaveText("0 of 2 answered");
  await expect(page.getByTestId("decision")).toHaveCount(2);
  // Each intent a decision changes is named and opens its own page.
  await page.locator('[data-decision="D2"]').getByTestId("decision-affects").getByRole("link").click();
  await expect(page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I1"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("answer-and-change: a decision is answered on its card, which then shows the option and who chose it, and lets the answer change", async ({ page }) => {
  twoDecisions();
  await page.goto("#/proposals/raise-free-shipping-threshold/decisions");
  const d = page.locator('[data-testid="decision"][data-decision="D1"]');
  await expect(d.getByTestId("decision-name")).toContainText("Decision D1");
  await expect(d).toContainText("Does the shipping estimate round to whole units?");
  await expect(d.getByRole("radio")).toHaveCount(2);
  await expect(d.getByRole("radio", { name: /Show cents/ })).toBeChecked();
  await expect(d.getByText("Recommended")).toBeVisible();
  await d.getByRole("radio", { name: /Round up/ }).click();
  await d.getByRole("button", { name: "Answer" }).click();
  await expect(d.getByTestId("decision-chosen")).toContainText("Round up");
  await expect(d.getByTestId("decision-by")).toContainText("dana chose this option");
  await expect(d.getByRole("radio")).toHaveCount(0);
  await expect(tab(page).getByTestId("tab-waiting")).toHaveText("1 for you");
  await expect(page.getByTestId("decisions-progress")).toHaveText("1 of 2 answered");
  await d.getByRole("button", { name: "Change answer" }).click();
  await d.getByRole("radio", { name: /Show cents/ }).click();
  await d.getByRole("button", { name: "Answer" }).click();
  await expect(d.getByTestId("decision-chosen")).toContainText("Show cents");
  // With every decision answered the tab shows only the total.
  await page.locator('[data-testid="decision"][data-decision="D2"]').getByRole("button", { name: "Answer" }).click();
  await expect(tab(page).getByTestId("tab-waiting")).toHaveCount(0);
  await expect(tab(page)).toHaveText(/Decisions\s*2/);
  await expect(page.getByTestId("decisions-header")).toContainText("Every decision answered");
});

test("no-decisions: a proposal without decisions has no Decisions tab", async ({ page }) => {
  change((p) => (p.decisions = []));
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(page.getByRole("tab", { name: /^Changes/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Decisions/ })).toHaveCount(0);
});

test("stage-link: the decisions to answer in the sidebar's stage lead to the Decisions tab", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 }); // the sidebar's own width; below it the strip has the same link
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  await page.getByTestId("review-box").getByRole("link", { name: "1 decision to answer" }).click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/decisions\/D1$/);
  await expect(tab(page)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-testid="decision"][data-decision="D1"]')).toBeInViewport();
});

test("decisions-column: from 1280 px up the Decisions tab shows the Conversation's column on the right, and below that the strip on top and the cards at full width", async ({ page }) => {
  await page.setViewportSize({ width: 1279, height: 900 });
  await page.goto("#/proposals/raise-free-shipping-threshold/decisions");
  await expect(page.getByTestId("decision")).toBeVisible();
  const column = page.getByTestId("conversation-sidebar");
  await expect(column).toBeHidden();
  await expect(page.getByTestId("proposal-strip")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(column).toBeVisible();
  for (const name of ["Reviewers", "Stage", "Kinds", "Features", "Implementation"]) await expect(column.getByRole("heading", { name, exact: true })).toBeVisible();
  const [card, side] = [(await page.getByTestId("decision").boundingBox())!, (await column.boundingBox())!];
  expect(side.x).toBeGreaterThanOrEqual(card.x + card.width);
});
