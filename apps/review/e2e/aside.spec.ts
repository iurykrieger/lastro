// proposta-sempre-a-vista: a proposal's reviewers, stage, kinds, features and pull requests always in sight. From
// 1280 px they are a column beside the Summary, the Conversation and the Decisions; below that, a one-line strip on every tab
// that opens the same sections downwards. No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Proposal } from "@lastro/sdk";
import { WORK_DIR, features, projectLanguage, resetWorkspace } from "./fixture";
import { approveProposal } from "../../../sdks/typescript/src/index.ts";

// The widths are set by each test; the phone project already runs the rest of the suite at its own width.
test.skip(({ isMobile }) => isMobile, "sets its own window widths");

test.beforeEach(() => {
  resetWorkspace();
  // discount-codes (testing, approved by ana, two pull requests) with two kinds, a revision and an answered decision, so every tab
  // and count exists.
  const file = join(WORK_DIR, "proposals", "discount-codes.json");
  const p = JSON.parse(readFileSync(file, "utf8")) as Proposal;
  p.intents[0]!.kinds = ["ui"];
  p.intents[1]!.kinds = ["logic"];
  const intents = p.intents.map((i) => ({ id: i.id, slug: i.slug, name: i.name, description: i.description }));
  Object.assign(p, { revisions: [{ n: 1, at: "2026-11-10T09:00:00.000Z", by: "bruno", prose: p.prose, intents, added: intents.map((i) => i.id), changed: [], removed: [] }] });
  p.decisions = [{ id: "D1", origin: "extraction", slug: "who-sees-it", name: "Who sees it", question: "Do guests see it?", options: [{ label: "Yes", consequence: "Everyone sees it." }, { label: "No", consequence: "Only who signed in." }], recommended: 0, intents: [p.intents[0]!.id], chosen: 0, answeredBy: "ana" }];
  // The kinds and the decision are part of what ana approved.
  const { status, proofs, lastRun } = p;
  writeFileSync(file, JSON.stringify({ ...approveProposal(p, features()), status, proofs, lastRun }));
});

/** Opens a tab of discount-codes at a width, long enough to scroll whatever it holds. */
async function open(page: Page, width: number, tab: string) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`#/proposals/discount-codes/${tab}`);
  await expect(page.locator("[role=tabpanel][data-state=active]").first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: "[role=tabpanel][data-state=active] > div { min-height: 2000px }" });
}

const strip = (page: Page) => page.getByTestId("proposal-strip");
const toggle = (page: Page) => strip(page).getByRole("button").first();
/** Presses the strip where it is: a locator's click scrolls a sticky element into view first, which moves the page. */
const press = async (page: Page) => {
  const box = (await toggle(page).boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + box.height / 2);
};
const panel = (page: Page) => page.getByTestId("proposal-panel");
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const headerBottom = (page: Page) => page.evaluate(() => document.querySelector("header")!.getBoundingClientRect().bottom);

test("from 1280 px the Summary, the Conversation and the Decisions show the same column in the same place, and it stays while the page scrolls", async ({ page }) => {
  for (const width of [1280, 1440]) {
    const places: { x: number; y: number; width: number }[] = [];
    for (const tab of ["summary", "conversation", "decisions"]) {
      await open(page, width, tab);
      const column = page.getByTestId("conversation-sidebar");
      await expect(column).toBeVisible();
      await expect(page.getByTestId("proposal-strip")).toBeHidden();
      const sections = await column.getByTestId("sidebar-section").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-section")));
      expect(sections).toEqual(["reviewers", "stage", "kinds", "features", "implementation"]);
      const box = (await column.boundingBox())!;
      places.push({ x: box.x, y: box.y, width: box.width });
      // On the right of the tab's content, inside the window.
      const content = (await page.getByTestId(tab === "conversation" ? "timeline" : tab).first().boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(content.x + content.width);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await page.evaluate(() => window.scrollTo(0, 700));
      await expect.poll(() => scrollY(page)).toBe(700);
      const top = (await column.boundingBox())!.y;
      expect(top).toBeGreaterThanOrEqual(await headerBottom(page));
      expect(top).toBeLessThan(100);
    }
    for (const place of places) expect(place, `${width} px`).toEqual(places[0]);
  }
});

test("from 1280 px the detail tabs show neither the column nor the strip", async ({ page }) => {
  for (const tab of ["features", "proofs", "runs", "revisions"]) {
    await open(page, 1280, tab);
    await expect(page.getByTestId("conversation-sidebar")).toHaveCount(0);
    await expect(page.getByTestId("proposal-strip")).toBeHidden();
  }
});

test("the stages' names and progress follow the project's language, in the column and in the strip", async ({ page }) => {
  await open(page, 1280, "summary");
  await expect(page.getByTestId("conversation-sidebar").getByTestId("stage-node").first()).toContainText("Proposed");
  await projectLanguage(page, "pt-BR");
  const nodes = page.getByTestId("conversation-sidebar").getByTestId("stage-node");
  await expect(nodes).toHaveCount(5);
  for (const [n, name] of ["Proposta", "Em revisão", "Implementando", "Testando", "Concluída"].entries()) await expect(nodes.nth(n)).toContainText(name);
  // The marker's progress, read by screen readers, too.
  await expect(page.getByTestId("conversation-sidebar").getByTestId("sidebar-stage")).not.toContainText(/passed|running|waiting/);
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(page.getByTestId("strip-stage")).toContainText("Testando");
});

test("below 1280 px every tab shows the strip in one line that stays in sight while the page scrolls, instead of the column", async ({ page }) => {
  test.slow();
  for (const width of [1279, 768, 390])
    for (const tab of ["summary", "conversation", "decisions", "features", "proofs", "runs", "revisions"]) {
      await open(page, width, tab);
      await expect(strip(page), `${tab} at ${width} px`).toBeVisible();
      await expect(page.getByTestId("conversation-sidebar").filter({ visible: true })).toHaveCount(0);
      expect((await strip(page).boundingBox())!.height).toBeLessThanOrEqual(48);
      await page.evaluate(() => window.scrollTo(0, 700));
      await expect.poll(() => scrollY(page)).toBe(700);
      // Right under the app's header, over the tab's content.
      expect(Math.abs((await strip(page).boundingBox())!.y - (await headerBottom(page))), `${tab} at ${width} px`).toBeLessThanOrEqual(1);
    }
});

test("the strip says the stage and its position, the reviewers and the review, the kinds, the features and the pull requests", async ({ page }) => {
  await open(page, 1000, "features");
  await expect(page.getByTestId("strip-stage")).toHaveText(/Testing\s*4\/5/);
  await expect(page.getByTestId("strip-review")).toContainText("Approved");
  await expect(page.getByTestId("strip-review").getByTitle("ana")).toBeVisible();
  await expect(page.getByTestId("strip-kinds")).toContainText("2 kinds");
  await expect(page.getByTestId("strip-features")).toContainText("1 feature");
  await expect(page.getByTestId("strip-prs")).toContainText("2 PRs");
  // In review: how many intents still wait.
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  await expect(page.getByTestId("strip-stage")).toHaveText(/In review\s*2\/5/);
  await expect(page.getByTestId("strip-review")).toContainText(/\d+ pending/);
});

test("what does not fit the strip becomes a count, the stage comes first and the page never gets wider because of it", async ({ page }) => {
  test.slow();
  await open(page, 1000, "summary");
  await expect(page.getByTestId("strip-kind-names")).toBeVisible();
  await expect(page.getByTestId("strip-kinds")).toBeHidden();
  for (const width of [1279, 768, 390])
    for (const tab of ["summary", "conversation", "decisions", "features", "proofs", "runs", "revisions"]) {
      await open(page, width, tab);
      const [button, stage, review] = [(await toggle(page).boundingBox())!, (await page.getByTestId("strip-stage").boundingBox())!, (await page.getByTestId("strip-review").boundingBox())!];
      expect(stage.x - button.x).toBeLessThanOrEqual(24);
      expect(stage.x + stage.width).toBeLessThanOrEqual(review.x);
      expect(await toggle(page).evaluate((b) => b.scrollWidth - b.clientWidth), `${tab} at ${width} px`).toBeLessThanOrEqual(0);
      // The page is as wide with the strip as without it.
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
      const before = await wide();
      await strip(page).evaluate((s) => (s.style.display = "none"));
      expect(before, `${tab} at ${width} px`).toBe(await wide());
      await strip(page).evaluate((s) => (s.style.display = ""));
    }
  await open(page, 390, "summary");
  await expect(page.getByTestId("strip-kind-names")).toBeHidden();
  await expect(page.getByTestId("strip-kinds")).toBeVisible();
  await expect(page.getByTestId("strip-kinds").locator("[aria-hidden]").last()).toHaveText("2");
});

test("pressing the strip opens the column's sections side by side over the page, in fewer columns as the screen narrows, without moving it", async ({ page }) => {
  for (const [width, columns] of [[1279, 3], [768, 2], [390, 1]] as const) {
    await open(page, width, "summary");
    await page.evaluate(() => window.scrollTo(0, 500));
    await expect.poll(() => scrollY(page)).toBe(500);
    const content = page.getByTestId("summary");
    const before = (await content.boundingBox())!;
    await press(page);
    await expect(panel(page)).toBeVisible();
    const sections = await panel(page).getByTestId("sidebar-section").evaluateAll((ls) => ls.map((l) => ({ id: l.getAttribute("data-section"), x: Math.round(l.getBoundingClientRect().x) })));
    expect(sections.map((s) => s.id)).toEqual(["reviewers", "stage", "kinds", "features", "implementation"]);
    expect(new Set(sections.map((s) => s.x)).size, `${width} px`).toBe(columns);
    // Right below the strip, within the window; the page under it did not move.
    const [bar, box] = [(await strip(page).boundingBox())!, (await panel(page).boundingBox())!];
    expect(Math.abs(box.y - (bar.y + bar.height))).toBeLessThanOrEqual(2);
    expect(box.y + box.height).toBeLessThanOrEqual(801);
    expect(await scrollY(page)).toBe(500);
    expect(await content.boundingBox()).toEqual(before);
    await page.keyboard.press("Escape");
  }
});

test("the strip, the Close button, Escape and a press outside close the panel, without moving the page", async ({ page }) => {
  await open(page, 768, "conversation");
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(() => scrollY(page)).toBe(500);
  const ways: Record<string, () => Promise<void>> = {
    strip: () => press(page),
    close: () => panel(page).getByRole("button", { name: "Close" }).click(),
    escape: () => page.keyboard.press("Escape"),
    outside: () => page.mouse.click(4, 780), // the page's margin: in the middle there can be a link
  };
  for (const [name, close] of Object.entries(ways)) {
    await press(page);
    await expect(panel(page), name).toBeVisible();
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
    await close();
    await expect(panel(page), name).toHaveCount(0);
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    expect(await scrollY(page), name).toBe(500);
  }
});

test("the panel opens, is walked through and closes by keyboard, and the focus goes back to the strip", async ({ page }) => {
  await open(page, 768, "summary");
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  // Tab goes into the panel: its Close button first, then what its sections hold.
  await page.keyboard.press("Tab");
  await expect(panel(page).getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await panel(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();
});
