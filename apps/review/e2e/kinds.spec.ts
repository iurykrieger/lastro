// P-025: intent kinds in the review app. Kinds as chips in the intent's full text, a tab with a red X for each
// demonstration its kinds require that was never generated, a red mark in the side menu, and Amend editing kinds.
// No test writes a screenshot.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { REVIEWER_PORTS, WORK_DIR, card, more, openCard, projectLanguage, resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

const view = card;
const tabs = (page: Page) => card(page).getByTestId("demo-tab");
const onDisk = () => JSON.parse(readFileSync(join(WORK_DIR, "proposals", "P-002.json"), "utf8"));

test("an intent's kinds are chips in its full text, in the app's language", async ({ page }) => {
  await openCard(page, "#/proposals/P-002/features/F-001/I-01");
  const chips = view(page).getByTestId("intent-kinds");
  await expect(chips.locator("[data-kind]")).toHaveText(["UI", "Logic"]);
  // In the full text, which opens on a click.
  await expect(chips).toBeHidden();
  await view(page).getByTestId("full-text").locator("summary").click();
  await expect(chips).toBeVisible();
  await projectLanguage(page, "pt-BR");
  await expect(chips.locator("[data-kind]")).toHaveText(["UI", "Lógica"]);
  await openCard(page, "#/proposals/P-002/features/F-001/I-02");
  await expect(view(page).getByTestId("intent-kinds").locator("[data-kind]")).toHaveText(["Fluxo", "Lógica"]);
  await projectLanguage(page, "en-US");
});

test("an intent without kinds shows no chips", async ({ page }) => {
  await openCard(page, "#/proposals/P-002/features/F-003/I-03");
  await expect(view(page)).toBeVisible();
  await expect(card(page).getByTestId("intent-kinds")).toHaveCount(0);
});

test("a required demonstration never generated is a tab with a red X whose panel says it is missing and names the guide", async ({ page }) => {
  await openCard(page, "#/proposals/P-002/features/F-001/I-02");
  // Logic requires examples, and none was generated; the failed recording keeps its own tab.
  await expect(tabs(page)).toHaveText(["Recording", "Examples"]);
  const missing = tabs(page).and(page.locator('[data-status="missing"]'));
  await expect(missing).toHaveCount(1);
  await expect(missing).toHaveAttribute("data-kind", "examples");
  await expect(missing.getByLabel("Not generated")).toBeVisible();
  await missing.click();
  const panel = card(page).getByTestId("demo-missing-required");
  await expect(panel).toContainText("This demonstration was not generated");
  await expect(panel.getByTestId("demo-guide")).toContainText("docs/demonstrations/D-examples.md");
  // I-01 has every demonstration its kinds require: no missing tab.
  await openCard(page, "#/proposals/P-002/features/F-001/I-01");
  await expect(tabs(page)).toHaveText(["Screenshot", "Examples"]);
  await expect(card(page).locator('[data-testid="demo-tab"][data-status="missing"]')).toHaveCount(0);
});

test("the missing tab's button gives the lastro demonstrate --setup command that asks the agent to generate it", async ({ page }) => {
  await openCard(page, "#/proposals/P-002/features/F-001/I-02");
  await tabs(page).and(page.locator('[data-status="missing"]')).click();
  const panel = card(page).getByTestId("demo-missing-required");
  await expect(panel.getByTestId("demo-command")).toHaveCount(0);
  await panel.getByRole("button", { name: "Ask the agent to generate it" }).click();
  await expect(panel.getByTestId("demo-command")).toContainText("lastro demonstrate P-002 --intents I-02 --setup");
});

test("no required-demonstrations panel: the tabs alone show what is missing", async ({ page }) => {
  await openCard(page, "#/proposals/P-002/features/F-001/I-02");
  await expect(tabs(page)).toHaveCount(2);
  await expect(page.getByTestId("required-demonstrations")).toHaveCount(0);
  await expect(page.getByText(/Required by its kinds/)).toHaveCount(0);
});

test("an intent missing a demonstration its kinds require has a red mark in the Changes menu", async ({ page }) => {
  await page.goto("#/proposals/P-002/features/F-001");
  const row = (id: string) => page.locator(`[data-testid="menu-intent"][data-intent="P-002.${id}"]`);
  await expect(row("I-02").getByTestId("missing-required")).toBeVisible();
  await expect(row("I-01").getByTestId("missing-required")).toHaveCount(0);
  await page.goto("#/proposals/P-002/features/F-003");
  await expect(row("I-03").getByTestId("missing-required")).toHaveCount(0);
});

test("Amend changes an intent's kinds, and the intent shows them", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the side menu; a phone has the bar of numbers
  await openCard(page, `http://localhost:${REVIEWER_PORTS.carla}/#/proposals/P-002/features/F-003/I-03`);
  await expect(page.getByTestId("reviewer")).toHaveText("carla");
  await more(view(page), "Amend");
  const kinds = view(page).getByTestId("amend-kinds");
  await kinds.locator('input[data-kind="command"]').check();
  await kinds.locator('input[data-kind="ui"]').check();
  await view(page).getByRole("button", { name: "Save amendment" }).click();
  await expect(view(page).getByTestId("intent-status")).toHaveText("Amended");
  await expect(view(page).getByTestId("intent-kinds").locator("[data-kind]")).toHaveText(["UI", "Command"]);
  expect(onDisk().intents[2].kinds).toEqual(["ui", "command"]);
  // Its kinds now require a screenshot it lacks: a missing tab and the menu's mark.
  await expect(tabs(page).and(page.locator('[data-status="missing"]'))).toHaveAttribute("data-kind", "screenshot");
  await expect(page.locator('[data-testid="menu-intent"][data-intent="P-002.I-03"]').getByTestId("missing-required")).toBeVisible();
});
