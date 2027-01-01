// mudancas-em-feed: the Changes tab as one feed of intents, each with a header that stays on top, three tabs, the
// demonstrations' toolbar and the conversation with the agent. No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { reviewProposal } from "../../../sdks/typescript/src/index.ts";
import { openWorkspace } from "../../../sdks/typescript/src/workspace.ts";
import { REVIEWER_PORTS, WORK_DIR, card, more, openCard, resetWorkspace, tab, twoFeatures } from "./fixture";

test.beforeEach(() => {
  resetWorkspace();
  twoFeatures();
});

const FILE = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
const onDisk = () => JSON.parse(readFileSync(FILE, "utf8"));
const of = (page: Page, id: string) => page.locator(`[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.${id}"]`);
const I01 = "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1";
/** The row (or, on a phone, the number) the menu marks. */
const marked = (page: Page) => page.locator('[data-testid="side-menu"] [data-testid="menu-intent"] [aria-current="page"], [data-testid="intent-bar"] [aria-current="page"]');
const box = async (l: Locator) => (await l.boundingBox())!;
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
/** Scrolls as a reader does: a key frees the feed from the intent it was opened on, then the page moves. */
async function scrollTo(page: Page, at: Locator) {
  await expect(at).toBeVisible();
  await page.keyboard.press("Shift");
  await at.evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 150, behavior: "instant" }));
}

test("every intent is on the page, one below the other, with a wide gap and no Next intent button", async ({ page, isMobile }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  const cards = page.getByTestId("feed").getByTestId("intent-view");
  await expect(cards).toHaveCount(3);
  expect(await cards.evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.intent))).toEqual(["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2", "raise-free-shipping-threshold.I3"]);
  for (let n = 1; n < 3; n++) {
    const above = await box(cards.nth(n - 1));
    const below = await box(cards.nth(n).locator("header > div"));
    expect(below.y - (above.y + above.height)).toBeGreaterThanOrEqual(24);
  }
  await expect(page.getByRole("button", { name: "Next intent" })).toHaveCount(0);
  await expect(page.getByTestId("next-intent")).toHaveCount(0);
  if (isMobile) return;
  // A demonstration taller than its pane does not hold the wheel: the page scrolls on.
  await openCard(page, "#/proposals/discount-codes/features/discount-codes/I2");
  const pane = card(page).getByTestId("demo-pane").first();
  await expect(pane.locator("svg")).toBeVisible();
  await pane.getByTestId("demo-picture").evaluate((e) => (e.style.height = "2000px"));
  await pane.hover();
  const before = await scrollY(page);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(before + 50);
  expect(await pane.evaluate((e) => e.scrollTop)).toBe(0);
});

test("the menu marks the intent and the feature on screen while the page scrolls, without filling the history", async ({ page, isMobile }) => {
  await openCard(page, I01);
  const history = await page.evaluate(() => window.history.length);
  await scrollTo(page, of(page, "I2"));
  await expect(page).toHaveURL(/free-shipping\/I2$/);
  await expect(marked(page)).toHaveAttribute("href", /I2$/);
  await scrollTo(page, of(page, "I3"));
  await expect(page).toHaveURL(/shipping-estimate\/I3$/);
  await expect(marked(page)).toHaveAttribute("href", /I3$/);
  expect(await page.evaluate(() => window.history.length)).toBe(history);
  if (isMobile) return;
  // With the Features tab open, the feature being read too.
  await openCard(page, I01);
  await tab(card(page), "features").click();
  await expect(page.locator('[data-testid="menu-entry"][data-intent="raise-free-shipping-threshold.I1"] [data-testid="menu-feature"] [aria-current="page"]')).toHaveCount(1);
});

test("a click on the menu goes to the intent, and one on a feature opens the intent's Features tab on it", async ({ page, isMobile }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  const link = isMobile ? page.getByTestId("intent-bar").getByRole("link").nth(1) : page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I2"]').getByRole("link");
  await link.click();
  await expect(of(page, "I2").getByRole("heading", { level: 2 })).toBeInViewport();
  await expect(page).toHaveURL(/I2$/);
  await expect(marked(page)).toHaveAttribute("href", /I2$/);
  if (isMobile) return;
  await page.locator('[data-testid="menu-entry"][data-intent="raise-free-shipping-threshold.I3"] [data-testid="menu-feature"] a').click();
  await expect(tab(of(page, "I3"), "features")).toHaveAttribute("aria-selected", "true");
  await expect(of(page, "I3").locator('[data-testid="affected-feature"][data-feature="shipping-estimate"]')).toBeInViewport();
  await page.goBack();
  await expect(marked(page)).toHaveAttribute("href", /I2$/);
});

test("a feature's name in the Features tab opens its page, which leads back to the feed", async ({ page }) => {
  await openCard(page, I01);
  await tab(card(page), "features").click();
  await card(page).getByTestId("affected-feature-link").first().click();
  await expect(page.getByTestId("feature-view")).toHaveAttribute("data-feature", "free-shipping");
  await expect(page.getByTestId("global-demonstration")).toBeVisible();
  await expect(page.getByTestId("feed")).toHaveCount(0);
  await page.getByTestId("back-to-feed").click();
  await expect(page.getByTestId("feed")).toBeVisible();
});

test("the header of an intent stays on top while its card scrolls, with its place, status, name and actions", async ({ page }) => {
  await openCard(page, I01);
  const head = card(page).getByTestId("intent-head");
  await expect(card(page).getByTestId("demo-tab").first()).toBeVisible();
  const top = (await box(head)).y;
  await page.keyboard.press("Shift");
  await page.evaluate(() => window.scrollBy({ top: 200, behavior: "instant" }));
  await expect.poll(async () => (await box(card(page))).y).toBeLessThan(top - 100);
  expect(Math.abs((await box(head)).y - top)).toBeLessThanOrEqual(2);
  await expect(head.getByTestId("intent-position")).toHaveText("Intent 1 of 3");
  await expect(head.getByTestId("intent-status")).toHaveText("To review");
  for (const at of [head.getByTestId("intent-position"), head.getByRole("heading", { name: "Threshold at 150" }), head.getByRole("button", { name: "Request changes" }), head.getByRole("button", { name: "Approve" })]) await expect(at).toBeInViewport();
  // The next intent's header takes its place.
  await scrollTo(page, of(page, "I2"));
  await expect(of(page, "I2").getByTestId("intent-position")).toHaveText("Intent 2 of 3");
  await expect(of(page, "I2").getByRole("button", { name: "Approve" })).toBeInViewport();
});

test("Amend and Reject are in the menu beside the actions, and the card has no footer", async ({ page }) => {
  await openCard(page, I01);
  const c = card(page);
  await expect(c.getByRole("button", { name: /^(Amend|Reject)/ })).toHaveCount(0);
  await expect(page.getByTestId("intent-footer")).toHaveCount(0);
  await c.getByTestId("intent-more").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Amend", "Reject"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await more(c, "Reject");
  await expect(c.getByLabel("Why should this not be built?")).toBeInViewport();
});

test("the notices come right below the header, and approving leaves the page where it is", async ({ page }) => {
  await page.goto(`http://localhost:${REVIEWER_PORTS.bruno}/${I01}`);
  const c = of(page, "I1");
  const notices = c.getByTestId("intent-notices");
  await expect(notices.getByTestId("replaces")).toContainText("replaces 1 existing proof");
  await expect(of(page, "I2").getByTestId("intent-notices").getByTestId("previous")).toBeVisible();
  const head = await box(c.getByTestId("intent-head"));
  const notice = await box(notices);
  expect(notice.y - (head.y + head.height)).toBeLessThan(40);
  expect(notice.y).toBeLessThan((await box(c.getByTestId("demonstrations"))).y);

  await expect(c.getByTestId("demo-tab").first()).toBeVisible();
  await page.keyboard.press("Shift");
  await page.evaluate(() => window.scrollBy({ top: 120, behavior: "instant" }));
  // What is read stays in place, even when the strip above the feed loses a line.
  const reading = async () => (await box(c.getByTestId("demonstrations"))).y;
  const before = await reading();
  await c.getByRole("button", { name: "Approve" }).click();
  await expect(c.getByText("You approved")).toBeVisible();
  expect(Math.abs((await reading()) - before)).toBeLessThanOrEqual(2);
});

test("each intent has three tabs, Demonstrations first, and changing one leaves the others as they are", async ({ page }) => {
  await openCard(page, I01);
  await expect(card(page).getByTestId("intent-tab")).toHaveText(["Demonstrations", "Features2", "Comments"]);
  for (const id of ["I1", "I2", "I3"]) await expect(tab(of(page, id), "demonstrations")).toHaveAttribute("aria-selected", "true");
  await tab(card(page), "comments").click();
  await expect(card(page).getByTestId("intent-comments")).toBeVisible();
  await expect(card(page).getByTestId("demonstrations")).toBeHidden();
  await expect(tab(of(page, "I2"), "demonstrations")).toHaveAttribute("aria-selected", "true");
  await expect(of(page, "I2").getByTestId("demonstrations")).toBeVisible();
});

test("the Features tab lists every feature the intent changes, each with only the part that changes and its words marked", async ({ page }) => {
  await openCard(page, I01);
  await tab(card(page), "features").click();
  const all = card(page).getByTestId("affected-feature");
  await expect(all).toHaveCount(2);
  await expect(all.nth(0)).toContainText("modify");
  await expect(all.nth(0).locator('[data-kind="removed"] del').filter({ hasText: "100" })).toHaveCount(1);
  await expect(all.nth(0).locator('[data-kind="added"] ins').filter({ hasText: "150" })).toHaveCount(1);
  // Not the part of the feature another intent changes.
  await expect(card(page)).not.toContainText("Before payment");
});

test("one switch shows the differences, only the before or only the after of every feature", async ({ page }) => {
  await openCard(page, I01);
  await tab(card(page), "features").click();
  const c = card(page);
  await expect(c.getByTestId("sentence-switch")).toHaveCount(1);
  await expect(c.getByTestId("sentence-switch").getByRole("radio")).toHaveText(["Differences", "Before only", "After only"]);
  for (const [name, mode] of [["Before only", "before"], ["After only", "after"], ["Differences", "diff"]] as const) {
    await c.getByRole("radio", { name }).click();
    expect(await c.getByTestId("sentence-text").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.mode))).toEqual([mode, mode]);
  }
});

test("the intent's full text is closed at the end of the demonstrations, and opens its description and kinds", async ({ page }) => {
  await openCard(page, I01);
  const c = card(page);
  const full = c.getByTestId("demonstrations").getByTestId("full-text");
  const text = full.getByText(onDisk().intents[0].description);
  await expect(full).toBeVisible();
  await expect(text).toBeHidden();
  await expect(full.getByTestId("intent-kinds")).toBeHidden();
  await expect(c.getByTestId("intent-head").getByTestId("intent-kinds")).toHaveCount(0);
  expect((await box(full)).height).toBeLessThan(48);
  await full.locator("summary").click();
  await expect(text).toBeVisible();
  await expect(full.getByTestId("intent-kinds").locator("[data-kind]")).toHaveText(["UI", "Logic"]);
});

test("the toolbar above a demonstration has its views, and the zoom only where there is a picture", async ({ page }) => {
  await openCard(page, I01);
  const c = card(page);
  const bar = c.getByTestId("demo-toolbar");
  await expect(bar.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Side by side", "Slider", "Onion skin", "Before only", "After only"]);
  expect((await box(bar)).y).toBeLessThan((await box(c.getByTestId("demo-pane").first())).y);
  const percent = bar.getByTestId("zoom-percent");
  await expect(percent).toHaveText("100%");
  const width = () => c.getByTestId("demo-picture").first().evaluate((e) => e.getBoundingClientRect().width);
  const at100 = await width();
  await bar.getByTestId("zoom-in").click();
  await expect(percent).toHaveText("125%");
  expect((await width()) / at100).toBeCloseTo(1.25, 1);
  await bar.getByTestId("zoom-out").click();
  await bar.getByTestId("zoom-out").click();
  await expect(percent).toHaveText("80%");
  await bar.getByTestId("zoom-in").click();
  await bar.getByTestId("zoom-in").click();
  await bar.getByTestId("zoom-fit").click();
  expect(parseInt((await percent.textContent())!)).toBeLessThanOrEqual(100);
  // A table has no zoom.
  await c.getByTestId("demo-tab").filter({ hasText: "Examples" }).click();
  await expect(bar.getByTestId("demo-modes")).toBeVisible();
  await expect(bar.getByTestId("demo-zoom")).toHaveCount(0);
  await expect(bar.getByTestId("demo-full")).toBeVisible();
});

test("side by side, moving one side moves the other", async ({ page }) => {
  await openCard(page, "#/proposals/discount-codes/features/discount-codes/I2");
  const panes = card(page).getByTestId("demo-pane");
  await expect(panes).toHaveCount(2);
  await expect(panes.nth(1).locator("svg")).toBeVisible();
  for (let n = 0; n < 5; n++) await card(page).getByTestId("zoom-in").click();
  await panes.nth(0).scrollIntoViewIfNeeded();
  const left = () => panes.evaluateAll((all) => all.map((e) => Math.round(e.scrollLeft)));
  const [was] = await left();
  const b = await box(panes.nth(0));
  await page.mouse.move(b.x + b.width / 2, b.y + 40);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - 60, b.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await left())[0]! - was!).toBeGreaterThan(40);
  await expect.poll(async () => new Set(await left()).size).toBe(1);
});

test("full screen opens the demonstration over the whole window with the same view and zoom, and closes by the button or Esc", async ({ page }) => {
  await openCard(page, I01);
  const stage = card(page).getByTestId("demo-stage");
  await stage.locator('[data-mode="after"]').click();
  await stage.getByTestId("zoom-in").click();
  await stage.getByTestId("demo-full").click();
  const full = page.getByRole("dialog", { name: "Checkout with a total of 120" });
  await expect(full).toBeVisible();
  const vp = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: window.innerHeight }));
  const b = await box(full);
  expect(b.width).toBeGreaterThanOrEqual(vp.width - 1);
  expect(b.height).toBeGreaterThanOrEqual(vp.height - 1);
  await expect(full.locator('[data-mode="after"]').first()).toHaveAttribute("aria-checked", "true");
  await expect(full.getByTestId("zoom-percent")).toHaveText("125%");
  // Nothing of the page is over it: its own button takes the click.
  await full.getByRole("button", { name: "Leave full screen" }).click();
  await expect(full).toHaveCount(0);
  await stage.getByTestId("demo-full").click();
  await expect(full).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full).toHaveCount(0);
  await expect(stage.getByTestId("zoom-percent")).toHaveText("125%");
});

test("the Summary's gallery has the same toolbar, and no Explore button", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold");
  const gallery = page.getByTestId("summary-demonstrations");
  await gallery.getByTestId("carousel-thumb").nth(1).click();
  await expect(gallery.getByTestId("demo-modes")).toBeVisible();
  await expect(gallery.getByTestId("demo-zoom")).toBeVisible();
  await expect(gallery.getByTestId("demo-full")).toBeVisible();
  await expect(page.getByRole("button", { name: "Explore" })).toHaveCount(0);
});

test("each side of a demonstration says in a sentence what happens there", async ({ page }) => {
  await openCard(page, I01);
  const c = card(page);
  const says = c.getByTestId("demo-caption");
  await expect(says).toHaveText(["An order of 120 ships for free.", "An order of 120 pays the fee of 9.90."]);
  expect((await box(says.first())).y).toBeLessThan((await box(c.getByTestId("demo-pane").first())).y);
  await c.locator('[data-mode="before"]').click();
  await expect(says).toHaveText(["An order of 120 ships for free."]);
  await c.locator('[data-mode="slider"]').click();
  await expect(says).toHaveCount(2);
});

test("an older demonstration without sentences opens as before", async ({ page }) => {
  await openCard(page, "#/proposals/discount-codes/features/discount-codes/I2");
  await expect(card(page).getByTestId("demo-pane")).toHaveCount(2);
  await expect(card(page).getByTestId("demo-stage")).toContainText("Before");
  await expect(card(page).getByTestId("demo-caption")).toHaveCount(0);
});

const comments = async (page: Page, name = "bruno") => {
  await page.goto(`http://localhost:${REVIEWER_PORTS[name]}/${I01}`);
  const c = of(page, "I1");
  await tab(c, "comments").click();
  return c;
};
/** The intent's dot in the menu, or in the bar of numbers on a phone. */
const dot = (page: Page) => page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I1"] [role="img"], [data-testid="intent-bar"] a:first-child [role="img"]');

test("the Comments tab says it is the conversation with the agent, and Request changes in the header leads to its field", async ({ page }) => {
  await page.goto(`http://localhost:${REVIEWER_PORTS.bruno}/${I01}`);
  const c = of(page, "I1");
  await c.getByRole("button", { name: "Request changes" }).click();
  await expect(tab(c, "comments")).toHaveAttribute("aria-selected", "true");
  await expect(c.getByTestId("comments-intro")).toContainText("Talk to the agent about this intent");
  await expect(c.getByLabel("Comment on this intent")).toBeFocused();
  await expect(c.getByRole("button", { name: "Ask", exact: true })).toBeDisabled();
  await expect(c.getByRole("button", { name: "Request a change" })).toBeDisabled();
});

test("a question is recorded as one and leaves the intent's color as it was", async ({ page }) => {
  const c = await comments(page);
  await expect(dot(page)).toHaveAttribute("data-tone", "amber");
  await c.getByLabel("Comment on this intent").fill("Is it before discounts?");
  await c.getByRole("button", { name: "Ask", exact: true }).click();
  const thread = c.getByTestId("thread");
  await expect(thread).toHaveAttribute("data-type", "question");
  await expect(thread.getByTestId("thread-type")).toHaveText("Question");
  await expect(thread.getByTestId("thread-state")).toBeVisible();
  await expect(tab(c, "comments")).toHaveText("Comments1");
  await expect(dot(page)).toHaveAttribute("data-tone", "amber");
  expect(onDisk().threads.at(-1)).toMatchObject({ on: "raise-free-shipping-threshold.I1", type: "question", by: "bruno" });
});

test("a change request turns the intent red until it is resolved", async ({ page }) => {
  const c = await comments(page);
  await c.getByLabel("Comment on this intent").fill("Say it is after discounts.");
  await c.getByRole("button", { name: "Request a change" }).click();
  const thread = c.getByTestId("thread");
  await expect(thread.getByTestId("thread-type")).toHaveText("Change request");
  await expect(dot(page)).toHaveAttribute("data-tone", "red");
  expect(onDisk().threads.at(-1)).toMatchObject({ on: "raise-free-shipping-threshold.I1", type: "change" });
  await thread.getByRole("button", { name: "Resolve thread" }).click();
  await expect(thread).toContainText("Resolved by bruno");
  await expect(dot(page)).toHaveAttribute("data-tone", "amber");
});

test("the agent's answer shows in the intent's conversation, with its name and the part it changed", async ({ page, isMobile }) => {
  const c = await comments(page);
  await c.getByLabel("Comment on this intent").fill("Say it is after discounts.");
  await c.getByRole("button", { name: "Request a change" }).click();
  await expect(c.getByTestId("thread")).toHaveCount(1);
  // The agent rewrites the intent and answers under its own name, as `lastro review --as claude reply` does.
  const ws = openWorkspace(WORK_DIR);
  const p = onDisk();
  p.intents[0].description = "Orders whose total after discounts is over 150 ship for free; orders up to 150 pay the flat fee.";
  writeFileSync(FILE, JSON.stringify(p, null, 2));
  ws.writeProposal(reviewProposal(ws.proposal("raise-free-shipping-threshold"), "claude").reply(p.threads.at(-1).id, "Done: it counts after discounts.").done());
  const answer = c.getByTestId("comment").last();
  await expect(answer).toContainText("claude");
  await expect(answer).toContainText("Done: it counts after discounts.");
  await expect(answer.getByTestId("comment-change").locator('[data-kind="added"]')).toContainText("after discounts");
  await expect(answer.getByTestId("comment-change").locator('[data-kind="removed"]')).toBeVisible();
  await expect(c.getByTestId("thread-state")).toHaveAttribute("data-state", "answered");
  if (!isMobile) await expect(page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I1"]').getByTestId("agent-answered")).toBeVisible();
  // It approves nothing and resolves nothing.
  expect(onDisk().intents[0].approvals).toEqual([]);
  expect(onDisk().threads.at(-1).resolved).toBe(false);
});
