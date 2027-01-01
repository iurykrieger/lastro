// conversation-like-a-pull-request: the Conversation tab as a GitHub pull request's. One timeline at one width, a
// sticky sidebar beside it, both centered up to 80rem; the top keeps only the path, name, status, description, summary
// and tabs. No test writes a screenshot.
import { expect, test, type Page } from "@playwright/test";
import { REVIEWER_PORTS, WORK_DIR, resetWorkspace } from "./fixture";
import { reviewProposal } from "../../../sdks/typescript/src/index.ts";
import { openWorkspace } from "../../../sdks/typescript/src/workspace.ts";

test.beforeEach(() => resetWorkspace());

const items = (page: Page) => page.getByTestId("timeline").getByTestId("timeline-item");
const kinds = (page: Page) => items(page).evaluateAll((ls) => ls.map((l) => l.getAttribute("data-kind")));
const wide = (page: Page) => page.setViewportSize({ width: 1280, height: 900 });

test("the top holds only the path, name, status, description, summary and tabs", async ({ page }) => {
  await wide(page);
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const top = page.getByTestId("proposal-header");
  await expect(top).toContainText("Proposals");
  await expect(top).toContainText("raise-free-shipping-threshold");
  await expect(top.getByRole("heading", { level: 1 })).toContainText("Raise the free shipping threshold");
  await expect(top.getByTestId("proposal-status")).toBeVisible();
  await expect(top).toContainText("Free shipping starts at 150, express is never free");
  await expect(top.getByTestId("proposal-summary")).toContainText("ana wants to change");
  await expect(page.getByRole("tab", { name: /^Conversation/ })).toBeVisible();
  // The review card left the top: it is the Conversation's sidebar.
  await expect(top.getByTestId("review-box")).toHaveCount(0);
  await expect(top.getByTestId("stage-steps")).toHaveCount(0);
  await expect(page.getByTestId("conversation-sidebar").getByTestId("review-box")).toBeVisible();
});

test("the Conversation is one timeline: every item at the same width, joined by a line, each saying who and when", async ({ page }) => {
  await wide(page);
  await page.goto("#/proposals/discount-codes/conversation");
  await expect(items(page).last()).toHaveAttribute("data-kind", "comment-box");
  const all = await kinds(page);
  // In the order things happened: the opening, the review, the implementation, the runs; a comment box last.
  expect(all[0]).toBe("stage");
  expect(all[1]).toBe("opening");
  expect(all.at(-1)).toBe("comment-box");
  expect(all.indexOf("review")).toBeGreaterThan(all.indexOf("opening"));
  expect(all.indexOf("run")).toBeGreaterThan(all.lastIndexOf("review"));
  // One width for every item's body.
  const widths = await page.getByTestId("timeline").getByTestId("item-body").evaluateAll((ls) => ls.map((l) => Math.round(l.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1);
  // A vertical line runs behind the items' markers, from the first to the last.
  const line = (await page.getByTestId("timeline-line").boundingBox())!;
  const list = (await page.getByTestId("timeline").boundingBox())!;
  expect(line.width).toBeLessThanOrEqual(4);
  expect(line.height).toBeGreaterThanOrEqual(list.height - 1);
  // Each item says who: the opening, the review, the AI steps and the runs; dated items say when.
  for (const kind of ["opening", "review", "run"]) await expect(page.locator(`[data-testid="timeline-item"][data-kind="${kind}"]`).first().getByTestId("item-who")).toBeVisible();
  await expect(page.locator('[data-testid="timeline-item"][data-kind="opening"]').getByTestId("item-who")).toHaveText("bruno");
  await expect(page.locator('[data-testid="timeline-item"][data-kind="run"]').first().getByTestId("item-when")).toBeVisible();
  await expect(page.locator('[data-testid="timeline-item"][data-kind="opening"]').getByTestId("item-when")).toBeVisible();
});

test("the opening holds the prose up to the end of its first section, with Read more right below it and Not promised at the end", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const opening = page.getByTestId("timeline-opening");
  const prose = opening.getByTestId("prose");
  await expect(prose).toContainText("Free shipping now starts at 150");
  await expect(prose).not.toContainText("We have not decided");
  // No scroll of its own: the card grows with the text.
  expect(await prose.evaluate((el) => getComputedStyle(el).overflowY)).toBe("visible");
  const more = opening.getByRole("button", { name: "Read more" });
  const below = (await more.boundingBox())!;
  const text = (await prose.boundingBox())!;
  expect(below.y).toBeGreaterThanOrEqual(text.y + text.height - 1);
  await more.click();
  await expect(prose).toContainText("We have not decided whether the estimate rounds to whole units.");
  await opening.getByRole("button", { name: "Show less" }).click();
  await expect(prose).not.toContainText("We have not decided");
  // Not promised closes the card.
  const not = opening.getByTestId("not-promised");
  await expect(not).toContainText("Changing the flat fee of 9.90.");
  const box = (await opening.boundingBox())!;
  const end = (await not.boundingBox())!;
  expect(box.y + box.height - (end.y + end.height)).toBeLessThan(24);
});

test("each AI step is a short event in plain words, and its request and answer open only in a side panel", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const extract = page.getByTestId("ai-event").filter({ hasText: "extracted 3 intents" });
  await expect(extract).toContainText("The AI extracted 3 intents");
  // Each intent's name goes to the intent.
  await expect(extract.getByTestId("ai-intent")).toHaveCount(3);
  await expect(extract.getByRole("link", { name: /Express/ })).toHaveAttribute("href", /#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping\/I2$/);
  // No JSON on the page until the panel opens.
  await expect(page.getByTestId("timeline").locator("pre")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await extract.getByRole("button", { name: "See request and answer" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Extract the intents");
  await expect(panel).toContainText("<prose>");
  await expect(panel).toContainText('"slug": "raise-free-shipping-threshold"');
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // A derivation is one event too.
  await page.goto("#/proposals/express-fee/conversation");
  await expect(page.getByTestId("ai-event").filter({ hasText: "derived" })).toContainText("The AI derived 3 proofs");
  // Without the handoff files, the event says they stay on the machine that ran the proposal.
  await page.goto("#/proposals/discount-codes/conversation");
  await expect(page.getByTestId("transcript-absent")).toContainText("stay in .lastro/llm/ on the machine that ran it");
});

test("a new extraction says how many intents are new, changed and unchanged", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const events = page.getByTestId("ai-event").filter({ hasText: "extracted" });
  await expect(events).toHaveCount(2);
  await expect(events.nth(1)).toContainText("extracted the intents again: 1 new, 1 changed, 2 unchanged");
  // The intent the proposal no longer has is named, not linked.
  await expect(events.nth(1)).toContainText("The estimate includes taxes (not in the proposal now)");
});

test("each stage the proposal entered is a dated milestone in the timeline", async ({ page }) => {
  await page.goto("#/proposals/discount-codes/conversation");
  const stages = page.getByTestId("stage-milestone");
  await expect(stages).toHaveCount(4);
  expect(await stages.evaluateAll((ls) => ls.map((l) => l.getAttribute("data-stage")))).toEqual(["proposed", "in-review", "implementing", "testing"]);
  for (const stage of ["in-review", "testing"]) await expect(page.locator(`[data-testid="stage-milestone"][data-stage="${stage}"]`).getByTestId("item-when")).toBeVisible();
  // Drawn with the stage list's own marker: passed green, the running one yellow.
  await expect(page.locator('[data-testid="stage-milestone"][data-stage="in-review"]').getByTestId("milestone-marker")).toHaveAttribute("data-look", "passed");
  await expect(page.locator('[data-testid="stage-milestone"][data-stage="testing"]').getByTestId("milestone-marker")).toHaveAttribute("data-look", "running");
  // A step back to review is a milestone of its own.
  await page.goto("#/proposals/discount-codes-again/conversation");
  await expect(page.locator('[data-testid="stage-milestone"][data-stage="back"]')).toContainText("Sent back to In review");
});

test("in review, the review actions are grouped by person, with links to the intents", async ({ page }) => {
  const ws = openWorkspace(WORK_DIR);
  ws.writeProposal(reviewProposal(ws.proposal("raise-free-shipping-threshold"), "carla").approve("raise-free-shipping-threshold.I1").reject("raise-free-shipping-threshold.I3", "Not this release.").comment("raise-free-shipping-threshold.I2", "Every express order?").done());
  ws.writeProposal(reviewProposal(ws.proposal("raise-free-shipping-threshold"), "bruno").amend("raise-free-shipping-threshold.I2", "Express orders always pay the flat fee.").done());
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const carla = page.locator('[data-testid="review-actions"][data-person="carla"]');
  await expect(carla.locator('[data-action="approved"]')).toContainText("approved 1 intent");
  await expect(carla.locator('[data-action="approved"]').getByRole("link")).toHaveAttribute("href", /#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping\/I1$/);
  await expect(carla.locator('[data-action="rejected"]')).toContainText("rejected 1 intent");
  await expect(carla.locator('[data-action="requested"]')).toContainText("requested changes on 1 intent");
  const bruno = page.locator('[data-testid="review-actions"][data-person="bruno"]');
  await expect(bruno.locator('[data-action="amended"]')).toContainText("amended 1 intent");
  await expect(bruno.locator('[data-action="approved"]')).toHaveCount(0);
  // They sit after the In review milestone.
  await expect(items(page).last()).toHaveAttribute("data-kind", "comment-box");
  const all = await kinds(page);
  expect(all.indexOf("review")).toBeGreaterThan((await page.getByTestId("timeline").getByTestId("timeline-item").evaluateAll((ls) => ls.findIndex((l) => l.querySelector('[data-stage="in-review"]')))));
});

test("each decision is a short line with its question, and its answer or the notice that it waits for one, and opens the decision in the Decisions tab, the only place to answer", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const line = page.getByTestId("timeline").getByTestId("decision-line");
  await expect(line).toContainText("Does the shipping estimate round to whole units?");
  await expect(line).toContainText("Waiting for your answer. Answer in the Decisions tab");
  await expect(page.getByTestId("timeline").getByRole("radio")).toHaveCount(0);
  await line.click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/decisions\/D1$/);
  await page.getByTestId("decision").getByRole("radio", { name: /Round up/ }).click();
  await page.getByTestId("decision").getByRole("button", { name: "Answer" }).click();
  await expect(page.getByTestId("decision-chosen")).toContainText("Round up");
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  await expect(line).toContainText("dana chose Round up");
  await expect(line).not.toContainText("Waiting for your answer");
});

test("comments are cards at the timeline's width, with avatar, name and a link to what they are on", async ({ page }) => {
  const ws = openWorkspace(WORK_DIR);
  ws.writeProposal(reviewProposal(ws.proposal("raise-free-shipping-threshold"), "carla").comment("raise-free-shipping-threshold.I2", "Every express order?").done());
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const prose = page.locator('[data-testid="comment-card"][data-thread="T1"]');
  await expect(prose.getByTestId("avatar").first()).toHaveAttribute("title", "bruno");
  await expect(prose.getByTestId("item-who")).toHaveText("bruno");
  await expect(prose.getByTestId("comment-target")).toHaveText("the proposal");
  const onIntent = page.locator('[data-testid="comment-card"][data-thread="T2"]');
  await expect(onIntent.getByTestId("item-who")).toHaveText("carla");
  await expect(onIntent.getByTestId("comment-target")).toHaveAttribute("href", /#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping\/I2$/);
  await expect(onIntent).toContainText("Every express order?");
  const widths = await page.getByTestId("timeline").getByTestId("item-body").evaluateAll((ls) => ls.map((l) => Math.round(l.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1);
});

test("each proof run is a dated event that leads to the Runs tab, and the timeline ends in a comment box", async ({ page }) => {
  await page.goto("#/proposals/discount-codes/conversation");
  const runs = page.getByTestId("run-event");
  await expect(runs).toHaveCount(5);
  await expect(runs.first().getByTestId("item-when")).toBeVisible();
  await expect(runs.nth(2)).toContainText(/ran the proofs \(run 3\): \d+ of \d+ passed/);
  await runs.first().click();
  await expect(page).toHaveURL(/#\/proposals\/discount-codes\/runs$/);
  // The last item is the box to comment on the proposal.
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const last = page.getByTestId("timeline").getByTestId("timeline-item").last();
  await expect(last).toHaveAttribute("data-kind", "comment-box");
  await last.getByTestId("comment-box").getByLabel("Comment").fill("Taxes too?");
  await last.getByTestId("comment-box").getByRole("button", { name: "Comment" }).click();
  await expect(page.locator('[data-testid="comment-card"][data-thread="T2"]')).toContainText("Taxes too?");
  await expect(page.getByTestId("timeline").getByTestId("timeline-item").last()).toHaveAttribute("data-kind", "comment-box");
});

test("the sidebar stays in place and holds Reviewers, Stage, Kinds, Features and Implementation, split by dividers", async ({ page }) => {
  await wide(page);
  await page.goto("#/proposals/discount-codes/conversation");
  const sidebar = page.getByTestId("conversation-sidebar");
  await expect(sidebar.getByTestId("sidebar-section")).toHaveCount(5);
  expect(await sidebar.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
  const sections = await sidebar.getByTestId("sidebar-section").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-section")));
  expect(sections).toEqual(["reviewers", "stage", "kinds", "features", "implementation"]);
  for (const [section, heading] of [["reviewers", "Reviewers"], ["stage", "Stage"], ["kinds", "Kinds"], ["features", "Features"], ["implementation", "Implementation"]])
    await expect(sidebar.locator(`[data-section="${section}"]`).getByRole("heading").first()).toHaveText(heading);
  await expect(sidebar.getByTestId("sidebar-divider")).toHaveCount(4);
  await expect(sidebar.locator('[data-section="features"]').getByRole("link", { name: "Discount codes" })).toHaveAttribute("href", /#\/proposals\/discount-codes\/features\/discount-codes$/);
  // It stays in view while the timeline scrolls.
  const before = (await sidebar.boundingBox())!.y;
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => (await sidebar.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  expect(before).toBeGreaterThan(0);
});

test("Implementation shows the stack of pull requests as one line of linked nodes, in stack order", async ({ page }) => {
  await wide(page);
  await page.goto("#/proposals/discount-codes/conversation");
  const stack = page.getByTestId("pr-stack");
  const nodes = stack.getByTestId("pr-line").getByTestId("pr-node");
  await expect(nodes).toHaveCount(2);
  expect(await nodes.evaluateAll((ns) => ns.map((n) => n.getAttribute("data-number")))).toEqual(["41", "42"]);
  await expect(nodes.first().getByRole("link")).toHaveAttribute("href", "https://github.com/acme/shop/pull/41");
  await expect(nodes.nth(1)).toHaveAttribute("data-checks", "failing");
  // One line: the nodes side by side, joined by a link line.
  const a = (await nodes.first().boundingBox())!;
  const b = (await nodes.nth(1).boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(2);
  expect(b.x).toBeGreaterThan(a.x);
  await expect(nodes.nth(1).getByTestId("pr-node-line")).toBeVisible();
});

test("the stages are a vertical list joined by lines in the sidebar's Stage section, not in the top", async ({ page }) => {
  await wide(page);
  await page.goto("#/proposals/discount-codes/conversation");
  const stage = page.getByTestId("conversation-sidebar").getByTestId("sidebar-stage");
  await expect(stage.getByTestId("stage-node")).toHaveCount(5);
  await expect(page.getByTestId("proposal-header").getByTestId("stage-steps")).toHaveCount(0);
  const tops = await stage.getByTestId("stage-node").evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().top));
  expect(tops).toEqual([...tops].sort((x, y) => x - y));
  expect(new Set(tops).size).toBe(5);
  await expect(stage.getByTestId("stage-line")).toHaveCount(4);
});

test("the timeline and the sidebar sit together, centered up to 80rem, while the other tabs keep the window's width", async ({ page }) => {
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("#/proposals/discount-codes/conversation");
    const box = (await page.getByTestId("conversation").boundingBox())!;
    const main = (await page.getByTestId("main").boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(1280);
    // Centered in the content column: the same margin on both sides.
    const left = box.x - main.x;
    const right = main.x + main.width - (box.x + box.width);
    if (width === 1920) expect(Math.abs(left - right)).toBeLessThanOrEqual(40);
    // The sidebar right beside the timeline.
    const timeline = (await page.getByTestId("timeline").boundingBox())!;
    const sidebar = (await page.getByTestId("conversation-sidebar").boundingBox())!;
    expect(sidebar.x - (timeline.x + timeline.width)).toBeLessThanOrEqual(32);
  }
  // The other tabs keep the window's width.
  await page.goto("#/proposals/discount-codes/features");
  const features = (await page.getByRole("tabpanel", { name: /Changes/ }).boundingBox())!;
  expect(features.width).toBeGreaterThan(1280);
});

test("the top bar shows the reviewer and the project's language, and no language switch of each reviewer", async ({ page }) => {
  await page.goto(`http://localhost:${REVIEWER_PORTS.dana}/#/proposals/raise-free-shipping-threshold/conversation`);
  await expect(page.getByTestId("reviewer-badge")).toContainText("dana");
  // The project's language picker: in the header, or just under it on a phone.
  const language = (await page.getByTestId("language").isVisible()) ? page.getByTestId("language") : page.getByTestId("language-mobile");
  await expect(language).toBeVisible();
  // The language is the project's: no select, no combobox of each reviewer.
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.locator("header select")).toHaveCount(0);
});
