// compose-demonstrations-by-kind: each kind of demonstration composed as it fits (diagrams drawn by Mermaid, data
// compared by path, CSV as a table, the API header, the terminal, examples in all rows), and the selected intent as one
// card. The fixture's discount-codes holds one demonstration of each composition. No test writes a screenshot.
import { expect, test, type Page } from "@playwright/test";
import { resetWorkspace, projectLanguage } from "./fixture";

test.beforeEach(() => resetWorkspace());

/** discount-codes's tabs by name: I1 has record, codes, api and cli; I2 flow, sequence, states and broken. */
const tab = (page: Page, title: string) => page.getByTestId("demo-tab").nth(TITLES.indexOf(title) % 4);
const view = (page: Page, m: string) => page.getByTestId("demo-modes").locator(`[data-mode="${m}"]`);
const panel = (page: Page) => page.getByTestId("demo-panel");
const TITLES = ["record", "codes", "api", "cli", "flow", "sequence", "states", "broken"];
const I01 = "#/proposals/discount-codes/features/discount-codes/I1";
const I02 = "#/proposals/discount-codes/features/discount-codes/I2";

test("a flowchart, a sequence and a state machine are drawn with their nodes", async ({ page }) => {
  await page.goto(I02);
  await expect(page.getByTestId("demo-tab")).toHaveText(["Flowchart", "Sequence", "State machine", "Flowchart"]);
  await expect(page.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Side by side", "Unified", "After only", "Code"]);
  // Side by side: both drawings, each a Mermaid SVG with its nodes.
  const panes = panel(page).getByTestId("diagram-pane");
  await expect(panes).toHaveCount(2);
  await expect(panes.nth(1).getByTestId("diagram")).toHaveAttribute("data-state", "drawing");
  await expect(panes.nth(1).locator("svg")).toContainText("Report expired");
  await expect(panes.nth(0).locator("svg")).toContainText("Refuse");
  await tab(page, "sequence").click();
  await expect(panel(page).getByTestId("diagram-pane").nth(1).locator("svg")).toContainText("clock");
  await tab(page, "states").click();
  await expect(panel(page).getByTestId("diagram-pane").nth(1).locator("svg")).toContainText("applied");
  // A diagram with one side says the other does not exist.
  await expect(panel(page).getByTestId("diagram-missing")).toHaveText("This side does not exist.");
  await view(page, "after").click();
  await expect(panel(page).getByTestId("diagram-pane")).toHaveCount(1);
  await expect(panel(page).getByTestId("diagram").locator("svg")).toContainText("expired");
});

test("the unified diagram marks the node that entered and the one that left", async ({ page }) => {
  await page.goto(I02);
  await view(page, "unified").click();
  const unified = panel(page).getByTestId("diagram-unified");
  await expect(unified.getByTestId("diagram")).toHaveAttribute("data-state", "drawing");
  // One drawing: the after, with the removed node drawn back and marked.
  await expect(unified.locator("svg")).toHaveCount(1);
  await expect(unified.locator('svg g[id*="-flowchart-expired-"]')).toHaveAttribute("data-mark", "added");
  await expect(unified.locator('svg g[id*="-flowchart-refuse-"]')).toHaveAttribute("data-mark", "removed");
  await expect(unified.locator('svg path[data-id^="L_check_refuse_"]')).toHaveAttribute("data-mark", "removed");
  await expect(unified.locator('svg g[id*="-flowchart-apply-"]')).not.toHaveAttribute("data-mark", /.+/);
  const legend = unified.getByTestId("diagram-legend");
  await expect(legend.locator('[data-mark="added"][data-element="node"]')).toHaveAttribute("data-name", "expired");
  await expect(legend.locator('[data-mark="removed"][data-element="node"]')).toHaveAttribute("data-name", "refuse");
  // Code is the Mermaid text with its line diff.
  await view(page, "code").click();
  await expect(panel(page).getByTestId("compare-unified").locator('[data-kind="added"]')).toContainText("Report expired");
});

test("a Mermaid file that cannot be drawn shows its error and its text", async ({ page }) => {
  await page.goto(I02);
  await tab(page, "broken").click();
  const pane = panel(page).getByTestId("diagram-pane").nth(1);
  await expect(pane.getByTestId("diagram")).toHaveAttribute("data-state", "error");
  await expect(pane.getByTestId("diagram-error")).toContainText("Mermaid could not draw this file");
  await expect(pane.locator("pre")).toContainText("a[Code --> {{");
});

test("Data in JSON marks a field that entered, one that left and one that changed, folding the rest", async ({ page }) => {
  await page.goto(I01);
  await expect(page.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Differences", "Side by side", "Text"]);
  const diff = panel(page).getByTestId("json-diff");
  await expect(diff.locator('[data-path="$.appliedTo"]')).toHaveAttribute("data-mark", "added");
  await expect(diff.locator('[data-path="$.reason"]')).toHaveAttribute("data-mark", "removed");
  const discount = diff.locator('[data-path="$.discount"]');
  await expect(discount).toHaveAttribute("data-mark", "changed");
  await expect(discount.getByTestId("json-old")).toHaveText("0");
  await expect(discount.getByTestId("json-new")).toHaveText("12");
  // code, items, shipping and currency did not change: folded, with their count.
  await expect(diff.getByTestId("json-fold")).toHaveAttribute("data-count", "4");
  await expect(diff.getByTestId("json-fold")).toContainText("4 unchanged fields");
  await view(page, "side").click();
  await expect(panel(page).getByTestId("json-tree")).toHaveCount(2);
  await view(page, "text").click();
  await expect(panel(page).getByTestId("compare-unified")).toBeVisible();
});

test("a CSV data file is a table with its changed rows and cells marked", async ({ page }) => {
  await page.goto(I01);
  await tab(page, "codes").click();
  const rows = panel(page).getByTestId("csv-table").locator("tbody tr");
  await expect(panel(page).getByTestId("csv-table").locator("thead th")).toHaveText(["code", "discount", "state"]);
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "SAVE10" })).toHaveAttribute("data-mark", "changed");
  await expect(rows.filter({ hasText: "SAVE10" }).locator("td[data-changed]")).toHaveCount(1);
  await expect(rows.filter({ hasText: "OLD5" })).toHaveAttribute("data-mark", "removed");
  await expect(rows.filter({ hasText: "NEW15" })).toHaveAttribute("data-mark", "added");
  await expect(rows.filter({ hasText: "WELCOME" })).toHaveAttribute("data-mark", "same");
});

test("an API contract shows its method, path and status, marking what changed", async ({ page }) => {
  await page.goto(I01);
  await tab(page, "api").click();
  const header = panel(page).getByTestId("api-header");
  await expect(header.locator('[data-part="method"]')).toHaveAttribute("data-marked", "true");
  await expect(header.locator('[data-part="method"]')).toContainText("POST");
  await expect(header.locator('[data-part="path"]')).toHaveAttribute("data-marked", "false");
  await expect(header.locator('[data-part="path"]')).toHaveText("/discount");
  await expect(header.locator('[data-part="status"]')).toHaveAttribute("data-marked", "true");
  await expect(header.locator('[data-part="status"]')).toContainText("201");
  // The JSON body is compared by path, like Data.
  const body = panel(page).getByTestId("api-body");
  await expect(body).toHaveAttribute("data-mark", "changed");
  await expect(body.locator('[data-path="$.discount"]')).toHaveAttribute("data-mark", "changed");
});

test("a terminal sets the command line apart and marks the lines that changed", async ({ page }) => {
  await page.goto(I01);
  await tab(page, "cli").click();
  await expect(page.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Side by side", "Unified"]);
  await expect(panel(page).getByTestId("terminal")).toHaveCount(2);
  await view(page, "unified").click();
  const term = panel(page).getByTestId("terminal");
  await expect(term.locator("[data-command]")).toHaveText("$ shop discount SAVE10");
  await expect(term.locator('[data-mark="removed"]')).toHaveText(["−no discount", "−total: 129.90"]);
  await expect(term.locator('[data-mark="added"]')).toHaveText(["+discount: 12.00", "+total: 117.90"]);
  // Dark, monospaced: a terminal.
  const look = await term.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, font: getComputedStyle(el).fontFamily }));
  expect(look.font).toMatch(/mono/i);
  const [r, g, b] = look.bg.match(/\d+/g)!.map(Number);
  expect(r! + g! + b!).toBeLessThan(120);
});

test("examples open on the table, and All rows shows the whole table with the changes marked", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  await page.getByTestId("demo-tab").filter({ hasText: "Examples" }).click();
  await expect(page.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Changed rows", "All rows"]);
  const rows = page.getByTestId("compare-rows").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await view(page, "all").click();
  await expect(rows).toHaveCount(5);
  await expect(rows.and(page.locator('[data-marked="true"]'))).toHaveCount(2);
  await expect(page.getByTestId("demo-panel")).not.toContainText("Nothing on this side");
});

// The selected intent as one card (I13 to I17).
const card = (page: Page) => page.getByTestId("intent-view");

test("the selected intent is one card with its name, kinds, id, sentence, demonstrations and review actions, and nothing below it", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const c = card(page);
  await expect(c).toHaveCount(1);
  await expect(c.getByRole("heading", { level: 2 })).toHaveText("Threshold at 150");
  await expect(c.getByTestId("intent-kinds")).toBeVisible();
  await expect(c.locator("header").getByTestId("id-pill")).toHaveText("I1");
  await expect(c.getByTestId("intent-sentence")).toBeVisible();
  await expect(c.getByTestId("demonstrations").getByTestId("demo-tabs")).toBeVisible();
  // The footer holds the approvals and every action, Next intent included.
  const footer = c.getByTestId("intent-footer");
  await expect(footer.getByTestId("approvals")).toBeVisible();
  for (const name of ["Comment", "Amend", "Request changes", "Approve", "Reject"]) await expect(footer.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(footer.getByTestId("next-intent")).toBeVisible();
  // The card's sections are separated by dividers, with one inner spacing.
  const sections = await c.locator("[data-card-section]").evaluateAll((els) => els.map((e) => [getComputedStyle(e).paddingLeft, getComputedStyle(e).paddingTop, getComputedStyle(e).borderTopWidth]));
  expect(sections).toHaveLength(4);
  expect(new Set(sections.map(([l, t]) => `${l} ${t}`)).size).toBe(1);
  expect(sections.slice(1).every(([, , border]) => border === "1px")).toBe(true);
  // Nothing after the card in its column.
  expect(await c.evaluate((el) => el.nextElementSibling === null && el.parentElement!.children.length === 1)).toBe(true);
});

test("the sentence switch opens on Differences and shows the sentence before or after", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const section = card(page).getByTestId("intent-sentence");
  const sw = section.getByTestId("sentence-switch");
  await expect(sw.getByRole("radio")).toHaveText(["Differences", "Before", "After"]);
  await expect(sw.getByRole("radio", { name: "Differences" })).toHaveAttribute("aria-checked", "true");
  await expect(section.getByTestId("line-diff").locator('[data-kind="removed"]')).toContainText("100");
  await sw.getByRole("radio", { name: "Before" }).click();
  await expect(section.getByTestId("sentence-text")).toContainText("100");
  await expect(section.getByTestId("line-diff")).toHaveCount(0);
  await sw.getByRole("radio", { name: "After" }).click();
  await expect(section.getByTestId("sentence-text")).toContainText("150");
  await expect(section.getByTestId("sentence-text")).not.toContainText("over 100");
  await projectLanguage(page, "pt-BR");
  await expect(sw.getByRole("radio")).toHaveText(["Diferenças", "Antes", "Depois"]);
  await projectLanguage(page, "en-US");
});

test("the card shows no prose quote, intent description or behavior panel", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const c = card(page);
  await expect(c.getByTestId("intent-sentence")).toBeVisible();
  await expect(page.getByTestId("from-prose")).toHaveCount(0);
  await expect(page.getByTestId("intent-text")).toHaveCount(0);
  await expect(page.getByTestId("behavior")).toHaveCount(0);
  await expect(page.getByTestId("behavior-pending")).toHaveCount(0);
  // Not the feature's whole description: only the sentence this intent changes.
  await expect(c).not.toContainText("Express shipping always pays its fee");
});
