import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { MACHINE_PORTS, REVIEWER_PORTS, WORK_DIR, handoffs, resetWorkspace } from "./fixture";
import { reviewProposal } from "../../../sdks/typescript/src/index.ts";
import { openWorkspace, readProjectConfig, setYamlKey } from "../../../sdks/typescript/src/workspace.ts";

/** The fixture project's .lastro.yaml, next to its .lastro/. */
const YAML = join(WORK_DIR, "..", ".lastro.yaml");

/** Fails the test on any uncaught error, and on console errors other than the API's expected 4xx answers. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

/** Review as `name`: the same page on that reviewer's own server (the page itself cannot change who reviews). */
async function reviewAs(page: Page, name: string) {
  const url = new URL(page.url());
  url.port = String(REVIEWER_PORTS[name]);
  await page.goto(url.toString());
  await expect(page.getByTestId("reviewer")).toHaveText(name);
}

/** The open intent (P-024): one at a time, at #/proposals/<P>/features/<I>. */
const intent = (page: Page, id: string, p = "raise-free-shipping-threshold") => page.locator(`[data-testid="intent-view"][data-intent="${p}.${id}"]`);
const feature = (page: Page, uc: string) => page.locator(`[data-testid="feature-view"][data-feature="${uc}"]`);

/** Opens a path of the same page (its server, so its reviewer, stays). */
async function openHash(page: Page, hash: string) {
  const url = new URL(page.url());
  url.hash = hash;
  await page.goto(url.toString());
}

async function openIntent(page: Page, id: string, p = "raise-free-shipping-threshold") {
  await openHash(page, `#/proposals/${p}/features/${id}`);
  await expect(intent(page, id, p)).toBeVisible();
  return intent(page, id, p);
}

async function openFeature(page: Page, uc: string, p = "raise-free-shipping-threshold") {
  await openHash(page, `#/proposals/${p}/features/${uc}`);
  await expect(feature(page, uc)).toBeVisible();
  return feature(page, uc);
}

async function expectOpenIntent(page: Page, id: string) {
  await expect(page.getByTestId("intent-view")).toHaveAttribute("data-intent", id);
}
const proposalOnDisk = () => JSON.parse(readFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json"), "utf8"));

async function openChanges(page: Page, name: string) {
  await page.goto(`http://localhost:${REVIEWER_PORTS[name]}/#/proposals/raise-free-shipping-threshold/features`);
  await expect(page.getByTestId("reviewer")).toHaveText(name);
  await expect(page.getByTestId("feature-view")).toBeVisible();
}

async function newReviewer(browser: Browser, name: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await openChanges(page, name);
  return { ctx, page };
}

test.beforeEach(() => resetWorkspace());

test("proposals list, proposal and features render without errors or horizontal scroll", async ({ page }) => {
  const errors = watchErrors(page);
  for (const [url, heading] of [
    ["#/proposals", "Proposals"],
    ["#/proposals/raise-free-shipping-threshold", "Raise the free shipping threshold"],
    ["#/proposals/raise-free-shipping-threshold/changes", "Raise the free shipping threshold"],
    ["#/proposals/raise-free-shipping-threshold/proofs", "Raise the free shipping threshold"],
    ["#/proposals/raise-free-shipping-threshold/timeline", "Raise the free shipping threshold"],
    ["#/proposals/discount-codes/timeline", "Discount codes"],
    ["#/proposals/express-fee/behavior", "Express fee"],
    ["#/proposals/raise-free-shipping-threshold/behavior", "Raise the free shipping threshold"],
    ["#/proposals/raise-free-shipping-threshold/features/free-shipping", "Raise the free shipping threshold"],
    ["#/proposals/raise-free-shipping-threshold/features/free-shipping/I1", "Raise the free shipping threshold"],
    ["#/proposals/express-fee/proofs/I1", "Express fee"],
    ["#/proposals/express-fee/proofs/I1/free-above-150", "Express fee"],
    ["#/proposals/discount-codes/runs", "Discount codes"],
    ["#/proposals/order-counter", "Order counter"],
    ["#/features", "Features"],
    ["#/features/free-shipping", "Free shipping over a threshold"],
  ] as const) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${url} must not scroll sideways`).toBeLessThanOrEqual(0);
    // A phone browser zooms out to fit a page wider than its screen, so the layout must fit the screen itself.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `${url} must fit the screen`).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  expect(errors).toEqual([]);
});

test("the proposals list shows status and progress, and opens a proposal", async ({ page }) => {
  await page.goto("./");
  const rows = page.getByTestId("proposal-row");
  await expect(rows).toHaveCount(7);
  await expect(page.locator('[data-testid="proposal-row"][data-slug="discount-codes"]')).toContainText("Proving");
  const p2 = page.locator('[data-testid="proposal-row"][data-slug="raise-free-shipping-threshold"]');
  await expect(p2).toContainText("In review");
  await expect(p2.getByTestId("cell-intents")).toContainText("0/3");
  await expect(page.locator('[data-testid="proposal-row"][data-slug="free-shipping"]')).toContainText("Applied");
  await p2.getByTestId("row-link").click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold$/);
  await expect(page.getByRole("tab", { name: "Summary" })).toHaveAttribute("aria-selected", "true");
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  await expect(page.getByTestId("prose")).toContainText("Free shipping now starts at 150");
  await expect(page.getByTestId("decision-line")).toContainText("Does the shipping estimate round to whole units?");
  await expect(page.getByTestId("review-box")).toContainText("0 of 3 intents settled");
  await expect(page.getByTestId("review-box")).toContainText("2 approvals per intent; the submitter (ana) does not count");
});

test("features show their proofs, history and the changes proposed to them", async ({ page }) => {
  await page.goto("#/features");
  await expect(page.getByTestId("feature-row")).toHaveCount(2);
  await page.getByLabel("Search features").fill("checkout");
  await expect(page.getByTestId("feature-row")).toHaveCount(1);
  await page.getByLabel("Search features").fill("");
  await page.getByRole("link", { name: "Free shipping over a threshold" }).click();
  await expect(page.getByTestId("proof")).toContainText("Free over 100");
  await expect(page.getByRole("region", { name: "Proposed changes" })).toContainText("Raise the free shipping threshold");
  await expect(page.getByTestId("diff").locator("ins").first()).toBeVisible();
  await page.getByRole("link", { name: "Raise the free shipping threshold" }).click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping$/);
});

test("a feature shows its text as a line diff whose changed lines open their intent, and an intent the proofs it replaces", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping");
  const uc1 = feature(page, "free-shipping");
  await expect(uc1.locator('[data-kind="removed"]').first()).toContainText("100");
  await expect(uc1.locator('[data-kind="added"]').first()).toBeVisible();
  await uc1.getByRole("radio", { name: "Before" }).click();
  await expect(uc1).toContainText("Orders whose total is over 100 ship for free");
  await uc1.getByRole("radio", { name: "Diff" }).click();
  await uc1.getByTestId("diff-line").first().click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping\/I\d$/);
  await expect(page.getByTestId("intent-view")).toBeVisible();
  const i1 = await openIntent(page, "I1");
  await expect(i1.getByTestId("replaces")).toContainText("Approving I1 replaces 1 existing proof");
  await expect(i1.getByTestId("replaces")).toContainText("Free over 100");
  await expect(await openFeature(page, "shipping-estimate")).toContainText("Shipping estimate at checkout");
});

test("an agent's name cannot review, and the submitter cannot approve under this policy", async ({ page }) => {
  await openChanges(page, "claude");
  await (await openIntent(page, "I2")).getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("flash")).toContainText("intents are reviewed by people");
  expect(proposalOnDisk().intents[1].approvals).toEqual([]);

  await reviewAs(page, "ana");
  await expect(intent(page, "I2").getByRole("button", { name: "Approve" })).toBeDisabled();
});

test("two reviewers approve an intent, and each sees the other's approval live", async ({ page, browser }) => {
  await openChanges(page, "bruno");
  const carla = await newReviewer(browser, "carla");
  await openIntent(page, "I2");
  await openIntent(carla.page, "I2");

  await intent(page, "I2").getByRole("button", { name: "Approve" }).click();
  await expect(intent(page, "I2").getByTestId("approvals")).toContainText("1 of 2 approvals");
  await expect(intent(page, "I2").getByText("You approved")).toBeVisible();
  // Carla's page updates without a reload (server-sent events on file changes).
  await expect(intent(carla.page, "I2").getByTestId("approvals")).toContainText("1 of 2 approvals");

  await intent(carla.page, "I2").getByRole("button", { name: "Approve" }).click();
  await expect(intent(page, "I2").getByTestId("approvals")).toContainText("2 of 2 approvals");
  expect(proposalOnDisk().intents[1]).toMatchObject({ status: "approved", approvals: ["bruno", "carla"] });
  await carla.ctx.close();
});

test("rejecting an intent makes the feature's after stale until a reviewer rewrites it", async ({ page }) => {
  await openChanges(page, "bruno");
  await (await openIntent(page, "I1")).getByRole("button", { name: "Approve" }).click();
  await expect(intent(page, "I1").getByTestId("approvals")).toContainText("1 of 2");

  await (await openIntent(page, "I2")).getByRole("button", { name: "Reject", exact: true }).click();
  await intent(page, "I2").getByLabel("Why should this not be built?").fill("Express pricing is out of scope.");
  await intent(page, "I2").getByRole("button", { name: "Reject intent" }).click();
  await expect(intent(page, "I2").getByTestId("intent-status")).toHaveText("Rejected");
  const uc1 = await openFeature(page, "free-shipping");
  await expect(uc1.getByTestId("stale")).toBeVisible();
  await expect(page.getByTestId("proposal-status")).toHaveText("Changes requested");

  await uc1.getByRole("button", { name: "Edit after" }).click();
  await uc1.getByLabel(/free-shipping after this proposal/).fill("Orders whose total is over 150 ship for free; any other order pays the flat fee of 9.90.");
  await uc1.getByRole("button", { name: "Save after" }).click();
  await expect(uc1.getByTestId("stale")).toHaveCount(0);
  // A new after needs review again: Bruno's approval of I1 is withdrawn.
  await expect((await openIntent(page, "I1")).getByTestId("intent-status")).toHaveText("To review");
  expect(proposalOnDisk().features[0].after).toContain("over 150");
});

test("an intent that came back after an approval shows the approved wording and what changed", async ({ page }) => {
  await openChanges(page, "carla");
  const box = (await openIntent(page, "I2")).getByTestId("previous");
  await expect(box).toContainText("the text changed since bruno approved it");
  await expect(box.locator("del")).toContainText("fee.");
  await expect(box.locator("ins")).toContainText("whatever the order total.");
  await expect((await openIntent(page, "I1")).getByTestId("previous")).toHaveCount(0);
  // Reviewing it again clears what came back.
  await (await openIntent(page, "I2")).getByRole("button", { name: "Approve" }).click();
  await expect(intent(page, "I2").getByTestId("previous")).toHaveCount(0);
});

test("amending an intent keeps the extracted wording and counts as the amender's approval", async ({ page }) => {
  await openChanges(page, "carla");
  await (await openIntent(page, "I3")).getByRole("button", { name: "Amend" }).click();
  await intent(page, "I3").getByLabel(/New wording/).fill("Before payment, the checkout shows the exact shipping fee the order will pay.");
  await intent(page, "I3").getByRole("button", { name: "Save amendment" }).click();
  await expect(intent(page, "I3").getByTestId("intent-status")).toHaveText("Amended");
  await expect(intent(page, "I3")).toContainText("Extracted as: Before payment, the checkout shows the shipping fee");
  await expect(intent(page, "I3").getByTestId("approvals")).toContainText("1 of 2 approvals");
  await expect((await openFeature(page, "shipping-estimate")).getByTestId("stale")).toBeVisible();
});

test("decisions are answered, and threads are resolved only by their author or the submitter", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/decisions");
  await reviewAs(page, "carla");
  const d = page.getByTestId("decision");
  await d.getByRole("radio", { name: /Round up/ }).click();
  await d.getByRole("button", { name: "Answer" }).click();
  await expect(d).toContainText("carla chose this option");
  await expect(d).toContainText("→ Round up");
  expect(proposalOnDisk().decisions[0]).toMatchObject({ chosen: 1, answeredBy: "carla" });

  await page.getByRole("tab", { name: /^Conversation/ }).click();
  const t1 = page.locator('[data-thread="T1"]');
  await t1.getByLabel("Reply").fill("Before discounts.");
  await t1.getByRole("button", { name: "Reply" }).click();
  await expect(t1).toContainText("Before discounts.");
  await expect(t1).toContainText("Only bruno or ana can resolve this thread.");

  const box = page.getByTestId("comment-box");
  await box.getByLabel("Comment").fill("Should the estimate include taxes?");
  await box.getByRole("button", { name: "Comment" }).click();
  await expect(page.locator('[data-thread="T2"]')).toContainText("Should the estimate include taxes?");

  await reviewAs(page, "ana");
  await t1.getByRole("button", { name: "Resolve thread" }).click();
  await expect(t1).toContainText("Resolved by ana");
});

test("once every intent, decision and thread is settled, the proposal is approved", async ({ page, browser }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/decisions");
  await reviewAs(page, "bruno");
  await page.getByTestId("decision").getByRole("button", { name: "Answer" }).click();
  await page.getByRole("tab", { name: /^Conversation/ }).click();
  await page.locator('[data-thread="T1"]').getByRole("button", { name: "Resolve thread" }).click();
  await page.getByRole("tab", { name: /^Changes/ }).click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features$/);
  for (const id of ["I1", "I2", "I3"]) await (await openIntent(page, id)).getByRole("button", { name: "Approve" }).click();
  // The review card is the Conversation's sidebar.
  await page.getByRole("tab", { name: /^Conversation/ }).click();
  await expect(page.getByTestId("review-box")).toContainText("3 items block approval");

  const carla = await newReviewer(browser, "carla");
  for (const id of ["I1", "I2", "I3"]) await (await openIntent(carla.page, id)).getByRole("button", { name: "Approve" }).click();
  await expect(carla.page.getByTestId("reviewed-count")).toContainText("You reviewed 3 of 3 intents");
  await expect(carla.page.getByTestId("flash")).toContainText("Raise the free shipping threshold is approved");
  await expect(page.getByTestId("proposal-status")).toHaveText("Approved");
  await page.getByRole("tab", { name: /^Conversation/ }).click();
  await expect(page.getByTestId("review-box")).toContainText("Approved: the intents are the brief");
  expect(proposalOnDisk()).toMatchObject({ status: "approved", supersedes: ["free-over-100"] });
  expect(proposalOnDisk().hash).toMatch(/^sha256:/);
  // An approved proposal is read-only here.
  await expect((await openIntent(page, "I1")).getByRole("button", { name: "Amend" })).toHaveCount(0);
  await carla.ctx.close();
});

test("recombining without an API key writes a handoff request for an agent to answer", async ({ page }) => {
  await openChanges(page, "bruno");
  const uc1 = await openFeature(page, "free-shipping");
  await uc1.getByRole("button", { name: "Recombine with the LLM" }).click();
  await uc1.getByLabel("Instructions for the LLM (optional)").fill("Keep it to one sentence.");
  await uc1.getByRole("button", { name: "Recombine", exact: true }).click();
  await expect(page.getByTestId("flash")).toContainText("The LLM has not answered yet");
  const known = new Set(handoffs().map((t) => `${t.id}.request.json`));
  const requests = readdirSync(join(WORK_DIR, "llm")).filter((f) => f.endsWith(".request.json") && !known.has(f));
  expect(requests).toHaveLength(1);
  const req = JSON.parse(readFileSync(join(WORK_DIR, "llm", requests[0]!), "utf8"));
  expect(req.user).toContain("Keep it to one sentence.");
  expect(existsSync(join(WORK_DIR, "llm", requests[0]!.replace(".request.json", ".answer.json")))).toBe(false);
});

test.describe("proof time-lapse", () => {
  const cell = (page: Page, row: string, run: number) => page.getByRole("gridcell", { name: new RegExp(`^${row}, run ${run}:`) });

  test("shows every prove run as a Gantt of the intents, from failing to passing", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("#/proposals/discount-codes/timeline");
    const t = page.getByTestId("timeline");
    await expect(t).toContainText("5 runs over 48 min");
    await expect(t).toContainText("All proofs passed first at run 4");
    await expect(t).toContainText("2 of 2 intents passing now");
    const i1 = page.locator('[data-group="discount-codes.I1"]');
    await expect(i1.getByTestId("passing-since")).toHaveText("passes since run 3");
    await expect(page.locator('[data-group="discount-codes.I2"]').getByTestId("passing-since")).toHaveText("passes since run 4");
    await expect(cell(page, "Ten percent off the items", 1)).toHaveAttribute("data-state", "fail");
    await expect(cell(page, "Ten percent off the items", 2)).toHaveAttribute("data-state", "pass");
    // The feature's existing proof broke in run 3: a regression.
    await expect(cell(page, "free-shipping", 3)).toHaveAttribute("data-state", "fail");
    await expect(page.getByTestId("run-detail")).toContainText("Run 5");
    expect(errors).toEqual([]);
  });

  test("clicking a run and a proof shows what was tested, the counterexample and what changed", async ({ page }) => {
    await page.goto("#/proposals/discount-codes/timeline");
    await cell(page, "Expired codes change nothing", 2).click();
    const run = page.getByTestId("run-detail");
    await expect(run).toContainText("Run 2");
    await expect(run).toContainText("1/3 proposal proofs pass");
    await expect(run.getByTestId("flips")).toContainText("Ten percent off the items now passes");
    const proof = page.getByTestId("proof-detail");
    await expect(proof).toContainText("Expired codes change nothing");
    await expect(proof).toContainText('in.code = "expired"');
    await expect(proof.getByTestId("counterexample")).toContainText('{"code":"expired","items":50}');

    await page.getByRole("columnheader", { name: /^Run 3 at/ }).click();
    await expect(run).toContainText("1 regression(s)");
    await expect(run.getByTestId("flips")).toContainText("Free over 100 now fails (violated)");
    await proof.getByRole("button", { name: "Run 4: evidenced" }).click();
    await expect(run).toContainText("Run 4");
    await expect(run).toContainText("+ uncommitted changes");
  });

  test("plays the time-lapse from the first run to the last", async ({ page }) => {
    await page.goto("#/proposals/discount-codes/timeline");
    await page.getByRole("button", { name: "First run" }).click();
    await expect(page.getByTestId("run-detail")).toContainText("Run 1");
    await expect(cell(page, "Ten percent off the items", 5)).toHaveClass(/opacity-25/);
    await page.getByRole("button", { name: "Play the time-lapse" }).click();
    await expect(page.getByTestId("run-detail")).toContainText("Run 5", { timeout: 8000 });
    await expect(page.getByRole("button", { name: "Play the time-lapse" })).toBeVisible();
    await expect(cell(page, "Ten percent off the items", 5)).not.toHaveClass(/opacity-25/);
  });

  test("a new run appears live while the code is being written", async ({ page }) => {
    await page.goto("#/proposals/discount-codes/timeline");
    await expect(page.getByTestId("run-detail")).toContainText("Run 5");
    const file = join(WORK_DIR, "proposals", "discount-codes.runs.jsonl");
    const last = JSON.parse(readFileSync(file, "utf8").trim().split("\n").pop()!);
    appendFileSync(file, JSON.stringify({ ...last, run: 6, at: "2026-11-11T15:00:00.000Z" }) + "\n");
    await expect(page.getByTestId("run-detail")).toContainText("Run 6");
    await expect(page.getByTestId("timeline")).toContainText("6 runs");
  });

  test("a proposal without runs explains where they come from", async ({ page }) => {
    await page.goto("#/proposals/raise-free-shipping-threshold/timeline");
    await expect(page.getByText("No proof runs yet.")).toBeVisible();
    await expect(page.getByText("raise-free-shipping-threshold.runs.jsonl")).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Behavior (P-009): pictures computed from the proposal, the models and the proofs, plus the AI's views
// ---------------------------------------------------------------------------

test.describe("proof notation", () => {
  test("each intent shows its proofs as rules; a condition highlights the words it comes from, and a toggle shows the LSL JSON", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("#/proposals/express-fee/proofs/I1/free-above-150");
    await expect(page.locator('[data-testid="menu-proof-intent"][data-intent="express-fee.I1"]').getByTestId("menu-proof")).toHaveCount(2);
    const card = page.getByTestId("proof-detail");
    await card.getByTestId("proof-rule-fold").locator("summary").click();
    // This part is about focus: the pointer leaves the rule it just unfolded.
    await page.mouse.move(0, 0);
    const rule = card.locator('[data-testid="proof-rule"][data-proof="free-above-150"]');
    // One block per line, so the text reads (and copies) as the notation.
    await expect.poll(() => rule.getByTestId("proof-notation").innerText()).toBe(
      [
        "proof free-above-150 on shipping",
        "when",
        '  -- "above 150"',
        "  input.total > 150",
        '  -- "Standard orders"',
        "  and not input.express",
        "ensures",
        '  -- "ship free"',
        "  output.fee = 0",
      ].join("\n"),
    );

    // Hovering or focusing a condition marks its quote in the intent's text.
    const text = card.getByTestId("intent-text");
    await expect(text.getByTestId("quote-highlight")).toHaveCount(0);
    await rule.locator('[data-quote="above 150"]').focus();
    await expect(text.getByTestId("quote-highlight")).toHaveText("above 150");
    await rule.locator('[data-quote="Standard orders"]').focus();
    await expect(text.getByTestId("quote-highlight")).toHaveText("Standard orders");
    await page.keyboard.press("Tab");
    await expect(text.getByTestId("quote-highlight")).toHaveText("ship free");
    await rule.locator('[data-quote="ship free"]').blur();
    await expect(text.getByTestId("quote-highlight")).toHaveCount(0);
    await expect(text).toHaveText("Standard orders above 150 ship free; orders up to 150 pay 9.90.");

    // The raw LSL the engines prove, and back.
    await rule.getByRole("button", { name: "Show Free above 150 as LSL JSON" }).click();
    await expect(rule.getByTestId("proof-notation")).toHaveCount(0);
    const json = JSON.parse((await rule.getByTestId("proof-json").textContent()) ?? "");
    expect(json.requires).toEqual({ op: "and", args: [{ op: "gt", args: [{ var: "in.total" }, { const: 150 }] }, { op: "not", args: [{ var: "in.express" }] }] });
    await rule.getByRole("button", { name: "Show Free above 150 as a rule" }).click();
    await expect(rule.getByTestId("proof-notation")).toContainText("proof free-above-150 on shipping");
    expect(errors).toEqual([]);
  });

  test("hovering a condition highlights its quote, and a proof derived without quotes renders without comments", async ({ page, isMobile }) => {
    test.skip(isMobile, "no hover on touch screens; focus is covered above");
    await page.goto("#/proposals/express-fee/proofs/I1/pays-up-to-150");
    const card = page.getByTestId("proof-detail");
    await card.getByTestId("proof-rule-fold").locator("summary").click();
    const pays = card.locator('[data-testid="proof-rule"][data-proof="pays-up-to-150"]');
    await pays.locator('[data-quote="orders up to 150"]').hover();
    await expect(card.getByTestId("intent-text").getByTestId("quote-highlight")).toHaveText("orders up to 150");
    await page.mouse.move(0, 0);
    await expect(card.getByTestId("intent-text").getByTestId("quote-highlight")).toHaveCount(0);

    await page.goto("#/proposals/express-fee/proofs/I2/express-pays");
    await page.getByTestId("proof-rule-fold").locator("summary").click();
    const express = page.locator('[data-testid="proof-rule"][data-proof="express-pays"]');
    await expect.poll(() => express.getByTestId("proof-notation").innerText()).toBe("proof express-pays on shipping\nwhen\n  input.express\nensures\n  output.fee = 9.9");
    await expect(express.locator("[data-quote]")).toHaveCount(0);
  });
});

test.describe("behavior", () => {
  // The selected intent's card draws no behavior panel (compose-demonstrations-by-kind): a proposal that was never
  // demonstrated shows its intents' computed pictures in the feature's global demonstration.
  test("a feature's demonstration draws what each intent decides as a heat map and a decision table over the whole input space, with the rule beside it", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("#/proposals/express-fee/behavior");
    await expect(page.getByRole("tab", { name: /^Changes/ })).toHaveAttribute("aria-selected", "true");
    await page.goto("#/proposals/express-fee/features/free-shipping");
    const decides = feature(page, "free-shipping").getByTestId("global-demonstration").getByRole("region", { name: "What I1 decides over shipping" });
    // Runs of totals with the same outcome merge into ranges: up to 150 pays, above 150 is free unless express.
    await expect(decides.getByTestId("heat-cell")).toHaveCount(4);
    await expect(decides.getByRole("columnheader", { name: "0–150" })).toBeVisible();
    await expect(decides.getByRole("columnheader", { name: "151–200" })).toBeVisible();
    await expect(decides.getByLabel("total 151–200, express false: 0")).toHaveAttribute("data-outcome", "0");
    await expect(decides.getByLabel("total 0–150, express true: 9.9")).toBeVisible();
    // I1 alone does not say what an express order above 150 pays.
    await expect(decides.getByLabel("total 151–200, express true: any output")).toBeVisible();
    await expect(decides.getByTestId("decision-row")).toHaveCount(4);
    await expect(decides.getByTestId("space")).toHaveText("Covers all 402 input combinations, the whole space the proof checks.");
    await expect(decides.getByTestId("legend")).toContainText("any output");
    await expect(decides.getByTestId("rule")).toHaveText(
      [
        "proof free-above-150 on shipping",
        "when",
        '  -- "above 150"',
        "  input.total > 150",
        '  -- "Standard orders"',
        "  and not input.express",
        "ensures",
        '  -- "ship free"',
        "  output.fee = 0",
        "",
        "proof pays-up-to-150 on shipping",
        "when",
        '  -- "orders up to 150"',
        "  input.total <= 150",
        "ensures",
        '  -- "pay 9.90"',
        "  output.fee = 9.9",
      ].join("\n"),
    );
    await expect(decides).toHaveAttribute("data-origin", "computed");
    expect(errors).toEqual([]);
  });

  test("a modified feature shows the same picture before and after, side by side", async ({ page }) => {
    await page.goto("#/proposals/express-fee/features/free-shipping");
    const pair = feature(page, "free-shipping").getByRole("region", { name: "Behavior of Express pays" }).getByTestId("before-after");
    const before = pair.getByRole("region", { name: "Free shipping over a threshold: before" });
    const after = pair.getByRole("region", { name: "Free shipping over a threshold: after" });
    // Before: only free-over-100 (over 100 is free); after: express-fee's three proofs take its place.
    await expect(before.getByLabel("total 101–200, express true: 0")).toBeVisible();
    await expect(before.getByLabel("total 0–100, express false: any output")).toBeVisible();
    await expect(before.getByTestId("rule")).toHaveText("proof free-over-100 on shipping\nwhen\n  input.total > 100\nensures\n  output.fee = 0");
    await expect(after.getByLabel("total 0–150, express false: 9.9")).toBeVisible();
    await expect(after.getByLabel("total 151–200, express true: 9.9")).toBeVisible();
    await expect(after.getByTestId("rule")).not.toContainText("free-over-100");
    const [b, a] = [await before.boundingBox(), await after.boundingBox()];
    if (page.viewportSize()!.width >= 1536) expect(Math.abs(b!.y - a!.y)).toBeLessThan(2);
    else expect(a!.y).toBeGreaterThan(b!.y);
  });

  test("the same files always give the same pictures", async ({ page }) => {
    await page.goto("#/proposals/express-fee/features/free-shipping");
    const panels = page.getByTestId("global-demonstration").getByTestId("behavior");
    await expect(panels).not.toHaveCount(0);
    const count = await panels.count();
    const first = await panels.allInnerTexts();
    await page.reload();
    await expect(panels).toHaveCount(count);
    await expect.poll(() => panels.allInnerTexts()).toEqual(first);
  });
});

test.describe("navigation", () => {
  test("Ctrl+K opens a palette that finds a proposal, an intent, a feature or a proof by id or name and goes to it", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("#/proposals");
    await expect(page.getByTestId("proposal-row").first()).toBeVisible();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Go to" });
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder("Type an id, a slug or a name…").fill("free-over-100");
    await expect(dialog.getByTestId("palette-item").first().getByTestId("slug")).toHaveText("free-over-100");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/features\/free-shipping$/);
    await page.keyboard.press("Meta+k");
    await page.getByPlaceholder("Type an id, a slug or a name…").fill("express is never");
    await expect(page.getByTestId("palette-item").first()).toContainText("P2.I2");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/I2$/);
    await expectOpenIntent(page, "raise-free-shipping-threshold.I2");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Go to" })).toBeVisible();
    await page.getByPlaceholder("Type an id, a slug or a name…").fill("discount");
    await expect(page.getByTestId("palette-item").filter({ hasText: "discount-codes" }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
  });

  test("below 1024 px the side menu sits above the content; an intent opens from it, review works there, and Next intent goes on", async ({ page }) => {
    await page.setViewportSize({ width: Math.min(page.viewportSize()!.width, 900), height: 900 });
    await openChanges(page, "carol");
    await expect(page.getByTestId("menu-layout")).toHaveAttribute("data-columns", "1");
    await page.getByTestId("menu-intent").filter({ hasText: "Threshold at 150" }).getByRole("link").click();
    await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping\/I1$/);
    const view = intent(page, "I1");
    await expect(view.getByRole("heading", { name: /Threshold at 150/ }).first()).toBeVisible();
    await expect(view.getByTestId("replaces")).toContainText("free-over-100");
    await view.getByRole("button", { name: "Approve" }).click();
    await expect(view.getByTestId("approvals")).toContainText("1 of 2 approvals");
    expect(proposalOnDisk().intents[0].approvals).toEqual(["carol"]);
    await expect(page.getByTestId("reviewed-count")).toContainText("You reviewed 1 of 3 intents");
    await expect(page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I1"] [role="img"]')).toHaveAttribute("data-tone", /green|gray/);
    await view.getByTestId("next-intent").click();
    await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/features\/free-shipping\/I2$/);
  });
});

test.describe("evidence", () => {
  test("during review an intent shows its place in the feature map and only its before snapshots", async ({ page }) => {
    await page.goto("#/proposals/raise-free-shipping-threshold/proofs/I1");
    const ev = page.getByTestId("proofs-intent").getByTestId("evidence");
    await expect(ev.getByTestId("evidence-map")).toContainText("free-shipping");
    await expect(ev.getByTestId("snapshots")).toContainText("the after snapshots come with the proof run");
    await expect(ev.getByTestId("snapshots")).toContainText("before/model-shipping.json");
    await expect(ev.getByTestId("comparison")).toHaveCount(0);
    await expect(ev.getByTestId("statechart")).toHaveCount(0);
  });

  test("after the run an intent shows its statechart, the comparisons for each kind and the counterexample", async ({ page }) => {
    await page.goto("#/proposals/order-counter/proofs/I1");
    const i1 = page.locator('[data-testid="proofs-intent"][data-intent="order-counter.I1"]').getByTestId("evidence");
    await expect(i1.getByTestId("evidence-map")).toContainText("Orders page");
    await expect(i1.getByTestId("evidence-map")).toContainText("Depends on: free-shipping");
    const chart = i1.getByTestId("statechart");
    await expect(chart).toContainText("Statechart · counter");
    await expect(chart.locator("[data-counterexample]")).toHaveCount(3);
    await expect(i1.locator('[data-view="diff"]')).toContainText("out.total");
    await expect(i1.locator('[data-view="diff"]')).toContainText("breaking");
    await expect(i1.locator('[data-view="rows"]')).toContainText('{"total":"1"}');
    await expect(i1.getByTestId("counterexample")).toContainText('{"n":1}');
    await page.goto("#/proposals/order-counter/proofs/I2");
    const i2 = page.locator('[data-testid="proofs-intent"][data-intent="order-counter.I2"]').getByTestId("evidence");
    const images = i2.locator('[data-view="images"]');
    await expect(images).toContainText("100.00% of pixels changed");
    await expect(images.getByRole("img")).toHaveCount(2);
    const loaded = await images.getByRole("img").evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth === 40));
    expect(loaded).toBe(true);
  });

  test("a reviewer accepts the unexpected change and signs off the intent beyond proof", async ({ page }) => {
    await page.goto("#/proposals/order-counter/proofs/I1");
    await reviewAs(page, "carla");
    const i1 = page.locator('[data-testid="proofs-intent"][data-intent="order-counter.I1"]');
    await i1.getByTestId("unexpected").getByRole("button", { name: "Accept" }).click();
    await expect(i1.getByTestId("unexpected")).toContainText("accepted");
    await openHash(page, "#/proposals/order-counter/proofs/I2");
    const signoff = page.locator('[data-testid="proofs-intent"][data-intent="order-counter.I2"]').getByTestId("signoff");
    await expect(signoff).toHaveAttribute("data-state", "due");
    await signoff.getByRole("button", { name: "Sign off" }).click();
    await expect(signoff).toHaveAttribute("data-state", "signed-off");
    await expect(signoff).toContainText("signed off");
    expect(existsSync(join(WORK_DIR, "docs/order-counter/checkout-total/I2/reference/orders-header-1.png"))).toBe(true);
  });

  test("a reviewer waives a regression that could not run here, with a reason; an agent cannot", async ({ page }) => {
    await page.goto("#/proposals/order-counter/proofs");
    await reviewAs(page, "claude");
    const item = page.getByTestId("not-run").locator('[data-proof="free-over-100"]');
    await expect(item).toContainText("setup: go is not on PATH");
    await item.getByRole("button", { name: "Waive" }).click();
    await item.getByLabel("Why can it be applied without this proof?").fill("runs on CI");
    await item.getByRole("button", { name: "Waive" }).click();
    await expect(page.getByTestId("flash")).toContainText("intents are reviewed by people");
    const onDisk = () => JSON.parse(readFileSync(join(WORK_DIR, "proposals", "order-counter.json"), "utf8"));
    expect(onDisk().waivers).toBeUndefined();

    await reviewAs(page, "carla");
    await item.getByRole("button", { name: "Waive" }).click();
    await item.getByLabel("Why can it be applied without this proof?").fill("runs on CI");
    await item.getByRole("button", { name: "Waive" }).click();
    await expect(item.getByTestId("waiver")).toContainText("Waived by");
    await expect(item.getByTestId("waiver")).toContainText("carla");
    await expect(item.getByTestId("waiver")).toContainText("runs on CI");
    expect(onDisk().waivers).toMatchObject([{ proof: "free-over-100", by: "carla", reason: "runs on CI" }]);
    // The proposal's own violated proof is not one a reviewer can waive.
    await expect(page.getByTestId("not-run").locator('[data-proof="count-is-exact"]')).toHaveCount(0);
  });

  test("snapshot files are served from docs/ only", async ({ request }) => {
    expect((await request.get("/api/files?path=docs/order-counter/checkout-total/I2/after/orders-header-1.png")).headers()["content-type"]).toBe("image/png");
    expect((await request.get("/api/files?path=config.json")).status()).toBe(404);
    expect((await request.get("/api/files?path=docs/../config.json")).status()).toBe(404);
    expect((await request.get("/api/files?path=../.lastro.yaml")).status()).toBe(404);
  });
});

test.describe("project language (P-013)", () => {
  // The header's dropdown, or on a phone the one just under the header.
  const languageTrigger = (page: Page) => page.locator('[data-testid="language"]:visible, [data-testid="language-mobile"]:visible');
  const configOnDisk = () => readProjectConfig(readFileSync(YAML, "utf8")).config;

  test("the header dropdown shows the current language, opens the others on click, and switches the project for every reviewer", async ({ page, browser }) => {
    const errors = watchErrors(page);
    await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
    const trigger = languageTrigger(page);
    await expect(trigger).toHaveAccessibleName(/Project language: English \(US\)/);
    await expect(page.getByRole("menuitemradio")).toHaveCount(0);
    await trigger.click();
    const options = page.getByRole("menuitemradio");
    await expect(options).toHaveCount(2);
    await expect(page.getByRole("menuitemradio", { name: /English \(US\)/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("menuitemradio", { name: /Português \(Brasil\)/ }).click();

    // The app redraws in pt-BR at once, and the setting is written for everyone.
    await expect(page.getByRole("tab", { name: /Conversa/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Propostas" }).first()).toBeVisible();
    await expect(page.getByTestId("review-box")).toContainText("0 de 3 intents resolvidos");
    await expect(page.getByTestId("proposal-status").first()).toHaveText("Em revisão");
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(trigger).toHaveAccessibleName(/Idioma do projeto: Português \(Brasil\)/);
    expect(configOnDisk().language).toBe("pt-BR");
    expect(configOnDisk().review).toBeTruthy(); // every other key is kept

    // What people and the AI wrote is never translated.
    await expect(page.getByTestId("prose")).toContainText("Free shipping now starts at 150");

    // Another reviewer opening the workspace sees the project's language.
    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await other.goto("#/proposals");
    await expect(other.getByRole("heading", { level: 1 })).toHaveText("Propostas");
    await ctx.close();

    // And back, from the keyboard.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitemradio", { name: /English \(US\)/ }).click();
    await expect(page.getByRole("tab", { name: /Conversation/ })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
    expect(configOnDisk().language).toBe("en-US");
    expect(errors).toEqual([]);
  });

  test("a language Lastro does not ship keeps the app's texts in en-US and shows the tag in the dropdown", async ({ page }) => {
    writeFileSync(YAML, setYamlKey(readFileSync(YAML, "utf8"), ["language"], "es-ES"));
    await page.goto("#/proposals");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Proposals");
    await expect(languageTrigger(page)).toHaveAccessibleName(/es-ES/);
    await languageTrigger(page).click();
    await expect(page.getByRole("menuitemradio", { name: /es-ES/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("menuitemradio", { name: /es-ES/ })).toContainText("texts in en-US");
  });

  test("the language API refuses a tag that is not BCP 47", async ({ request }) => {
    const r = await request.put("api/language", { data: { language: "not a tag" } });
    expect(r.status()).toBe(400);
    expect(configOnDisk().language).toBeUndefined();
  });
});

test.describe("translate earlier texts (P-022)", () => {
  const configOnDisk = () => readProjectConfig(readFileSync(YAML, "utf8")).config;
  const setLanguage = (language: string) => writeFileSync(YAML, setYamlKey(readFileSync(YAML, "utf8"), ["language"], language));
  const P002 = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
  const snapshot = () => {
    const files: Record<string, string> = {};
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else files[p] = readFileSync(p, "utf8");
      }
    };
    walk(WORK_DIR);
    return files;
  };
  /** The browser's built-in translator, stood in for by one that marks each text with the target language. */
  const mockTranslator = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { Translator: unknown; __translated: string[] };
      w.__translated = [];
      w.Translator = {
        availability: async () => "available",
        create: async ({ targetLanguage }: { targetLanguage: string }) => ({
          translate: async (text: string) => {
            w.__translated.push(text);
            return `«${targetLanguage}» ${text}`;
          },
        }),
      };
    });
  const engineCalls = (page: Page) => page.evaluate(() => (window as unknown as { __translated: string[] }).__translated);
  /** Every request the page makes, to check none leaves this machine. */
  const watchRequests = (page: Page) => {
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    return urls;
  };

  test("the button translates a page written in another language, marks it, keeps ids, and offers the original back", async ({ page }) => {
    const errors = watchErrors(page);
    await mockTranslator(page);
    setLanguage("pt-BR");
    const before = snapshot();
    await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Raise the free shipping threshold");
    await expect(page.getByTestId("translated-mark")).toHaveCount(0);
    const urls = watchRequests(page);
    await page.getByTestId("translate").filter({ visible: true }).first().click();

    await expect(page.getByTestId("translated-mark").first()).toHaveText("Tradução automática de en-US para pt-BR");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("«pt» Raise the free shipping threshold");
    await expect(page.getByTestId("prose")).toContainText("«pt»");
    // Ids and code never reach the engine, and come back as they were.
    const sent = await engineCalls(page);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.join("\n")).not.toMatch(/\bP-002\.I0\d\b|\bUC-00\d\b/);
    await expect(page.locator("body")).not.toContainText("⟦");

    await page.getByTestId("show-original").filter({ visible: true }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(?!«).*Raise the free shipping threshold/);
    await expect(page.getByTestId("translate").first()).toBeVisible();

    // Nothing was written to .lastro, and translating sent nothing off this machine.
    expect(snapshot()).toEqual(before);
    expect(urls.filter((u) => !u.startsWith("http://localhost:4176/"))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("a page shown translated opens translated again from this browser's cache, without the engine", async ({ page }) => {
    await mockTranslator(page);
    setLanguage("pt-BR");
    await page.goto("#/proposals");
    await page.getByTestId("translate").click();
    await expect(page.getByTestId("proposal-row").filter({ hasText: "raise-free-shipping-threshold" })).toContainText("«pt» Raise the free shipping threshold");
    await page.reload();
    await expect(page.getByTestId("translated-mark")).toBeVisible();
    await expect(page.getByTestId("proposal-row").filter({ hasText: "raise-free-shipping-threshold" })).toContainText("«pt» Raise the free shipping threshold");
    expect(await engineCalls(page)).toEqual([]);
    // A page in the project's language has nothing to translate.
    setLanguage("en-US");
    await page.reload();
    await expect(page.getByTestId("proposal-row").first()).toBeVisible();
    await expect(page.getByTestId("translate-bar")).toHaveCount(0);
  });

  test("a review sent from a translated page is recorded on the original, and the proposal notes the read in translation", async ({ page }) => {
    await mockTranslator(page);
    const p = JSON.parse(readFileSync(P002, "utf8"));
    writeFileSync(P002, JSON.stringify({ ...p, language: "pt-BR" }, null, 2));
    await openChanges(page, "carla");
    await page.goto(`http://localhost:${REVIEWER_PORTS.carla}/#/proposals/raise-free-shipping-threshold/features/free-shipping/I1`);
    await page.getByTestId("translate").filter({ visible: true }).first().click();
    await expect(page.getByTestId("translated-mark").filter({ visible: true }).first()).toHaveText("Machine translation from pt-BR into en-US");
    // The card shows the intent's name, translated; its description stays in the proposal.
    await expect(intent(page, "I1")).toContainText("«en»");
    await intent(page, "I1").getByRole("button", { name: "Approve" }).click();
    await expect(intent(page, "I1").getByTestId("approvals")).toContainText("carla");
    // The note is in the review card, the Conversation's sidebar.
    await page.getByRole("tab", { name: /^Conversation/ }).click();
    await expect(page.getByTestId("read-in-translation")).toContainText("carla reviewed it in a machine translation from pt-BR into en-US");

    const after = proposalOnDisk();
    expect(after.readInTranslation).toEqual([{ by: "carla", from: "pt-BR", to: "en-US" }]);
    const i01 = after.intents.find((i: { id: string }) => i.id === "raise-free-shipping-threshold.I1");
    expect(i01.description).toBe(p.intents.find((i: { id: string }) => i.id === "raise-free-shipping-threshold.I1").description);
    expect(i01.approvals).toContain("carla");
    expect(JSON.stringify(after)).not.toContain("«");
  });

  test("with no local engine the page says so and stays in the original", async ({ page }) => {
    // No built-in translator, and the bundled model cannot be fetched.
    await page.addInitScript(() => delete (window as { Translator?: unknown }).Translator);
    await page.route(/^(?!http:\/\/localhost:4176\/).*/, (r) => r.abort());
    setLanguage("pt-BR");
    await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
    await page.getByTestId("translate").filter({ visible: true }).first().click();
    await expect(page.getByTestId("translate-error").filter({ visible: true }).first()).toContainText("Não foi possível traduzir: the local translation model could not load", { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1 })).not.toContainText("«");
    await expect(page.getByTestId("translated-mark")).toHaveCount(0);
  });
});

test.describe("stages (P-017)", () => {
  const node = (page: Page, stage: string) => page.getByTestId("stage-steps").locator(`[data-testid="stage-node"][data-stage="${stage}"]`);
  const looks = async (page: Page) => page.getByTestId("stage-steps").getByTestId("stage-node").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-look")));
  const lines = async (page: Page) => page.getByTestId("stage-steps").getByTestId("stage-line").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-reached")));
  const states = async (page: Page) => page.getByTestId("stage-steps").getByTestId("stage-node").evaluateAll((ns) => ns.map((n) => `${n.getAttribute("data-stage")}:${n.getAttribute("data-state")}`));

  test("the review card lists the stages vertically, joined by a line: passed green, running yellow, not started gray", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const errors = watchErrors(page);
    const want: [string, string, string[]][] = [
      ["free-shipping", "done", ["proposed:done", "in-review:done", "implementing:done", "testing:done", "done:current"]],
      ["raise-free-shipping-threshold", "in-review", ["proposed:done", "in-review:current", "implementing:todo", "testing:todo", "done:todo"]],
      ["express-fee", "implementing", ["proposed:done", "in-review:done", "implementing:current", "testing:todo", "done:todo"]],
      ["discount-codes", "testing", ["proposed:done", "in-review:done", "implementing:done", "testing:current", "done:todo"]],
    ];
    for (const [id, current, all] of want) {
      await page.goto(`#/proposals/${id}/conversation`);
      await expect(page.getByTestId("review-box").getByTestId("stage-steps")).toBeVisible();
      await expect(node(page, current)).toHaveAttribute("aria-current", "step");
      expect(await states(page)).toEqual(all);
    }
    // The big graph is gone: the stages live in the review card, one under the other.
    await expect(page.locator(".react-flow").filter({ has: page.getByTestId("stage-node") })).toHaveCount(0);
    const boxes = await page.getByTestId("stage-node").evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().top));
    expect(boxes).toEqual([...boxes].sort((x, y) => x - y));
    expect(new Set(boxes).size).toBe(5);
    // discount-codes is testing: three passed, the running one yellow, the rest gray; the line is green up to Testing.
    expect(await looks(page)).toEqual(["passed", "passed", "passed", "running", "waiting"]);
    expect(await lines(page)).toEqual(["true", "true", "true", "false"]);
    await expect(node(page, "testing").getByTestId("stage-marker")).toHaveClass(/border-evidence/);
    await expect(node(page, "done").getByTestId("stage-marker")).toHaveClass(/border-border/);
    await expect(node(page, "proposed").getByTestId("stage-marker")).toHaveClass(/border-proved/);
    // In review holds the review's own checks.
    await expect(node(page, "in-review")).toContainText("2 of 2 intents settled");
    await expect(node(page, "in-review")).toContainText("Every decision answered");
    // What each stage holds, and when the proposal entered it (from its stage log).
    await expect(node(page, "testing")).toContainText("2/4 proofs passing");
    await expect(node(page, "testing")).toContainText(/in progress · \w+ \d+/);
    await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
    await expect(node(page, "in-review")).toContainText("0 of 3 intents settled");
    await page.goto("#/proposals/free-shipping/conversation");
    await expect(node(page, "done")).toContainText("applied");
    // Done, once reached, has passed: every step and every line is green.
    expect(await looks(page)).toEqual(["passed", "passed", "passed", "passed", "passed"]);
    expect(await lines(page)).toEqual(["true", "true", "true", "true"]);
    expect(errors).toEqual([]);
  });

  test("selecting a stage opens the review, the proofs or the summary", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("#/proposals/discount-codes/conversation");
    await node(page, "in-review").getByRole("button").first().click();
    await expect(page).toHaveURL(/#\/proposals\/discount-codes\/features$/);
    // The stages are in the Conversation's sidebar (conversation I10).
    await page.goto("#/proposals/discount-codes/conversation");
    await node(page, "testing").getByRole("button").first().click();
    await expect(page).toHaveURL(/#\/proposals\/discount-codes\/proofs$/);
    await expect(page.getByTestId("proofs-intent")).toBeVisible();
    await page.goto("#/proposals/free-shipping/conversation");
    await node(page, "done").getByRole("button").first().click();
    await expect(page).toHaveURL(/#\/proposals\/free-shipping\/summary$/);
    await expect(page.getByTestId("summary")).toBeVisible();
  });

  test("a proposal sent back to review shows the step back", async ({ page }) => {
    await page.goto("#/proposals/discount-codes-again/conversation");
    await expect(node(page, "in-review")).toHaveAttribute("data-state", "current");
    // The step back is noted on the stage the proposal came back to.
    await expect(node(page, "in-review").getByTestId("stage-back")).toHaveText(/^Sent back from Testing on .+: intents need review again\.$/);
  });

  test("an intent rejected while the proofs run sends the proposal back to In review, live, and the step is logged", async ({ page }) => {
    await page.goto("#/proposals/discount-codes/conversation");
    await expect(node(page, "testing")).toHaveAttribute("data-state", "current");
    await expect(page.getByTestId("stage-back")).toHaveCount(0);
    // What `lastro review discount-codes --as carla reject I2 ...` does, through the SDK and its workspace.
    const ws = openWorkspace(WORK_DIR);
    ws.writeProposal(reviewProposal(ws.proposal("discount-codes"), "carla").reject("discount-codes.I2", "Not this release.").done());
    await expect(node(page, "in-review")).toHaveAttribute("data-state", "current");
    await expect(node(page, "in-review").getByTestId("stage-back")).toContainText("Sent back from Testing");
    const log = readFileSync(join(WORK_DIR, "proposals", "discount-codes.stages.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.at(-1)).toMatchObject({ stage: "in-review", closed: false, back: true });
  });

  test("a closed proposal shows the stage it reached and that it was closed there", async ({ page }) => {
    await page.goto("#/proposals/discount-codes-closed/conversation");
    await expect(page.getByTestId("stage-steps")).toHaveAttribute("data-closed", "true");
    await expect(node(page, "testing")).toHaveAttribute("data-state", "current");
    await expect(node(page, "testing")).toContainText("closed here");
    await expect(node(page, "testing")).toHaveAttribute("data-look", "stopped");
    await expect(page.getByTestId("stage-closed")).toHaveText("Closed at Testing.");
  });

  test("each row of the proposals list shows a small graph of the same stages", async ({ page }) => {
    await page.goto("#/proposals");
    const row = (id: string) => page.locator(`[data-testid="proposal-row"][data-slug="${id}"]`).getByTestId("stage-steps-compact");
    await expect(row("discount-codes").locator('[data-state="current"]')).toHaveAttribute("data-stage", "testing");
    await expect(row("discount-codes").locator('[data-state="done"]')).toHaveCount(3);
    await expect(row("discount-codes").locator('[data-look="running"]')).toHaveAttribute("data-stage", "testing");
    await expect(row("raise-free-shipping-threshold").locator('[data-state="current"]')).toHaveAttribute("data-stage", "in-review");
    await expect(row("free-shipping").locator('[data-state="current"]')).toHaveAttribute("data-stage", "done");
    await expect(row("discount-codes-closed")).toHaveAttribute("data-closed", "true");
    await expect(row("discount-codes-closed")).toContainText("Testing closed here");
  });
});

test.describe("search and filters (P-016)", () => {
  const rows = (page: Page) => page.getByTestId("proposal-row");
  const ucRows = (page: Page) => page.getByTestId("feature-row");
  const stage = (page: Page, name: string) => page.getByRole("group", { name: "Stage" }).getByRole("button", { name: new RegExp(`^${name} \\d+$`) });
  const snapshot = () => {
    const files: Record<string, string> = {};
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else files[p] = readFileSync(p, "utf8");
      }
    };
    walk(WORK_DIR);
    return files;
  };

  test("the proposals search matches text and intents, filters combine, and each choice shows its count", async ({ page }) => {
    const errors = watchErrors(page);
    const before = snapshot();
    await page.goto("#/proposals");
    await expect(rows(page)).toHaveCount(7);
    const search = page.getByLabel("Search proposals", { exact: true });
    // discount-codes and its two later takes (discount-codes-again, discount-codes-closed) are the discount-code proposals.
    await search.fill("discount");
    await expect(rows(page)).toHaveCount(3);
    await expect(page.locator('[data-testid="proposal-row"][data-slug="discount-codes"]')).toHaveCount(1);
    await expect(page.getByTestId("find-count")).toHaveText("3 of 7 proposals");
    // An intent's name: "Express is never free" belongs to raise-free-shipping-threshold.I2.
    await search.fill("never free");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("raise-free-shipping-threshold");
    await search.fill("");
    await expect(rows(page)).toHaveCount(7);

    // Counts per stage over the whole list; choosing one keeps the other stages' counts.
    await expect(stage(page, "Proposed")).toHaveText(/Proposed\s*1/);
    await expect(stage(page, "Testing")).toHaveText(/Testing\s*2/);
    await expect(stage(page, "Done")).toHaveText(/Done\s*1/);
    await stage(page, "Testing").click();
    await expect(stage(page, "Testing")).toHaveAttribute("aria-pressed", "true");
    await expect(rows(page)).toHaveCount(2);
    await expect(stage(page, "Done")).toHaveText(/Done\s*1/);
    // Two stages: either one.
    await stage(page, "Proposed").click();
    await expect(rows(page)).toHaveCount(3);
    // With the submitter: every filter must hold. The submitter counts follow the chosen stages.
    const by = page.getByRole("group", { name: "Submitted by" });
    await expect(by.getByRole("button", { name: /^ana/ })).toHaveText(/ana\s*1/);
    await by.getByRole("button", { name: /^ana/ }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("raise-free-shipping-threshold");
    // With a feature and the search.
    await page.getByRole("button", { name: "Clear search and filters" }).first().click();
    await page.getByLabel("Feature", { exact: true }).selectOption("free-shipping");
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByLabel("Feature", { exact: true })).toContainText("Free shipping over a threshold (2)");
    await search.fill("above 150");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("express-fee");
    // Nothing here wrote to the workspace.
    expect(snapshot()).toEqual(before);
    expect(errors).toEqual([]);
  });

  test("waiting for me lists the proposals with an intent or a decision waiting for the current reviewer", async ({ page }) => {
    // With no reviewer on the machine, nothing waits for anyone.
    await page.goto(`http://localhost:${MACHINE_PORTS.none}/#/proposals`);
    await expect(rows(page).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^Waiting for me/ })).toHaveCount(0);
    await reviewAs(page, "carla");
    const mine = page.getByRole("button", { name: /^Waiting for me/ });
    await expect(mine).toHaveText(/Waiting for me\s*1/);
    await mine.click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("raise-free-shipping-threshold");
    await expect(page).toHaveURL(/mine=on/);
  });

  test("search and filters live in the address: reload keeps them, back undoes a filter, a link shows the same list", async ({ page, browser }) => {
    await page.goto("#/proposals");
    await page.getByLabel("Search proposals", { exact: true }).fill("ship");
    await stage(page, "Testing").click();
    await expect(page).toHaveURL(/#\/proposals\?q=ship&stage=testing$/);
    await expect(page.getByTestId("find-count")).toHaveText("1 of 7 proposals");
    const count = 1;
    await page.getByRole("group", { name: "Submitted by" }).getByRole("button", { name: /^bruno/ }).click();
    await expect(page).toHaveURL(/stage=testing&by=bruno$/);
    await page.reload();
    await expect(page.getByLabel("Search proposals", { exact: true })).toHaveValue("ship");
    await expect(stage(page, "Testing")).toHaveAttribute("aria-pressed", "true");
    await page.goBack();
    await expect(page).toHaveURL(/#\/proposals\?q=ship&stage=testing$/);
    await expect(rows(page)).toHaveCount(count);
    const other = await browser.newPage();
    await other.goto(page.url());
    await expect(other.getByLabel("Search proposals", { exact: true })).toHaveValue("ship");
    await expect(other.getByTestId("proposal-row")).toHaveCount(count);
    await other.close();
  });

  test("an empty result names the search and filters, and one button clears them", async ({ page }) => {
    await page.goto("#/proposals?q=zebra&stage=done");
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("find-empty")).toContainText("No proposal matches “zebra”, Stage: Done.");
    await page.getByTestId("find-empty").getByRole("button", { name: "Clear search and filters" }).click();
    await expect(rows(page)).toHaveCount(7);
    await expect(page).toHaveURL(/#\/proposals$/);
    await expect(page.getByLabel("Search proposals", { exact: true })).toHaveValue("");
  });

  test("pressing / focuses the search, and Ctrl+K still opens the palette", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard shortcuts");
    await page.goto("#/features");
    await expect(ucRows(page)).toHaveCount(2);
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("/");
    await expect(page.getByLabel("Search features")).toBeFocused();
    await page.keyboard.type("checkout");
    await expect(ucRows(page)).toHaveCount(1);
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Go to" })).toBeVisible();
  });

  test("the features page filters by proofs, changing and proposal, and searches proof names", async ({ page }) => {
    await page.goto("#/features");
    await expect(ucRows(page)).toHaveCount(2);
    const proofs = page.getByRole("group", { name: "Proofs" });
    await expect(proofs.getByRole("button", { name: /^Proved/ })).toHaveText(/Proved\s*1/);
    await expect(proofs.getByRole("button", { name: /^Without proofs/ })).toHaveText(/Without proofs\s*1/);
    await expect(proofs.getByRole("button", { name: /^Failing in the last run/ })).toHaveText(/Failing in the last run\s*0/);
    await proofs.getByRole("button", { name: /^Without proofs/ }).click();
    await expect(ucRows(page)).toHaveCount(1);
    await expect(ucRows(page)).toContainText("checkout-total");
    await proofs.getByRole("button", { name: /^Without proofs/ }).click();
    await expect(page.getByRole("button", { name: /^Changing/ })).toHaveText(/Changing\s*2/);
    await page.getByLabel("Proposal", { exact: true }).selectOption("order-counter");
    await expect(ucRows(page)).toHaveCount(1);
    await expect(ucRows(page)).toContainText("checkout-total");
    await expect(page).toHaveURL(/#\/features\?proposal=order-counter$/);
    await page.getByLabel("Proposal", { exact: true }).selectOption("");
    await page.getByLabel("Search features").fill("free over 100");
    await expect(ucRows(page)).toHaveCount(1);
    await expect(ucRows(page)).toContainText("free-shipping");
    await page.getByLabel("Search features").fill("nothing like this");
    await expect(page.getByTestId("find-empty")).toContainText("No feature matches “nothing like this”.");
  });
});

test("a feature change that renames the feature shows the previous name crossed out and a renamed mark", async ({ page }) => {
  const p = proposalOnDisk();
  const c = p.features.find((x: { change: string }) => x.change === "modify");
  const other = p.features.find((x: { feature: string }) => x.feature !== c.feature);
  c.renamedFrom = c.name;
  c.name = `${c.name} (renamed)`;
  writeFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json"), JSON.stringify(p, null, 2));
  await openChanges(page, "carla");
  const view = await openFeature(page, c.feature);
  await expect(view.getByTestId("renamed-from")).toHaveText(c.renamedFrom);
  await expect(view.getByTestId("renamed")).toBeVisible();
  await expect(view.locator("h2")).toContainText(c.name);
  // A change that keeps the name shows neither.
  const kept = await openFeature(page, other.feature);
  await expect(kept.getByTestId("renamed")).toHaveCount(0);
});
