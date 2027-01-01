// P-024: a proposal reviewed like a GitHub pull request (F-102 to F-105). No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { REVIEWER_PORTS, WORK_DIR, resetWorkspace, projectLanguage, tab } from "./fixture";

test.beforeEach(() => resetWorkspace());

const onDisk = () => JSON.parse(readFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json"), "utf8"));

test("five tabs, the summary first, each at its own address, and a header that says who wants to change what", async ({ page }) => {
  // Without decisions: with them there is a sixth tab, Decisions (e2e/decisions-tab.spec.ts).
  writeFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json"), JSON.stringify({ ...onDisk(), decisions: [] }));
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(page.getByTestId("proposal-summary")).toHaveText(/ana wants to change 2 features with 3 intents/);
  const tabs = page.getByRole("tablist").first().getByRole("tab");
  await expect(tabs).toHaveText([/Summary/, /Conversation/, /Changes/, /Proofs/, /Runs/]);
  for (const [name, path] of [
    ["Changes", "features"],
    ["Proofs", "proofs"],
    ["Runs", "runs"],
    ["Conversation", "conversation"],
    ["Summary", "summary"],
  ] as const) {
    await page.getByRole("tab", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(new RegExp(`#/proposals/raise-free-shipping-threshold/${path}$`));
  }
  // Old addresses still open their tab.
  await page.goto("#/proposals/discount-codes/timeline");
  await expect(page.getByRole("tab", { name: /^Runs/ })).toHaveAttribute("aria-selected", "true");
});

test("the side menu lists the features with their intents and dots, and counts what this reviewer reviewed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the side menu; a phone has the bar of numbers
  await page.goto(`http://localhost:${REVIEWER_PORTS.bruno}/#/proposals/raise-free-shipping-threshold/features`);
  await expect(page.getByTestId("reviewer")).toHaveText("bruno");
  // One row for each feature an intent affects, inside the intent.
  await expect(page.getByTestId("menu-feature")).toHaveCount(3);
  await expect(page.getByTestId("reviewed-count")).toContainText("You reviewed 0 of 3 intents");
  const entry = page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I1"]');
  await expect(entry.getByRole("img")).toHaveAttribute("data-tone", "amber");
  await entry.getByRole("link").click();

  // Request changes: a thread on the intent that blocks approval; the dot turns red.
  const view = page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I1"]');
  await view.getByRole("button", { name: "Request changes" }).click();
  await view.getByLabel("Comment on this intent").fill("Say whether 150 is before or after discounts.");
  await view.getByRole("button", { name: "Request a change" }).click();
  await expect(entry.getByRole("img")).toHaveAttribute("data-tone", "red");
  await expect(page.getByTestId("reviewed-count")).toContainText("You reviewed 1 of 3 intents");
  expect(onDisk().threads.some((t: { on: string }) => t.on === "raise-free-shipping-threshold.I1")).toBe(true);
  await page.getByRole("link", { name: "Finish your review" }).click();
  await expect(page).toHaveURL(/#\/proposals\/raise-free-shipping-threshold\/conversation$/);
});

test("an intent shows only the feature's sentences it changes, and the feature view waits for every demonstration", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping");
  const feature = page.getByTestId("feature-view");
  await expect(feature.getByTestId("global-waits")).toBeVisible();
  const lines = feature.getByTestId("diff-line");
  expect(await lines.count()).toBeGreaterThan(0);
  const target = await lines.first().getAttribute("href");
  await lines.first().click();
  await expect(page).toHaveURL(new RegExp(`${target!.replace(/[.?]/g, "\\$&")}$`));
  const id = `raise-free-shipping-threshold.${target!.split("/").at(-1)}`;
  const view = page.locator(`[data-testid="intent-view"][data-intent="${id}"]`);
  // The feature's other lines, which no intent of this card changes, are not in it.
  await tab(view, "features").click();
  await expect(view.getByTestId("word-lines").first()).toBeVisible();
  await expect(view).toHaveAttribute("data-intent", id!);
  await expect(view.getByTestId("line-diff")).toHaveCount(0);
  // The card shows the sentence, not the prose words the intent came from (compose-demonstrations-by-kind, D1).
  await expect(view.getByTestId("from-prose")).toHaveCount(0);
});

test("the Proofs tab lists intents with their proofs, and a proof shows its kind, result and what it was checked with", async ({ page }) => {
  await page.goto("#/proposals/order-counter/proofs");
  await expect(page.getByTestId("menu-proof-intent")).toHaveCount(2);
  const overview = page.getByTestId("proofs-intent");
  await expect(overview).toHaveAttribute("data-intent", "order-counter.I1");
  await expect(overview.getByTestId("proof-counts")).toContainText("Failing");
  await expect(overview.getByTestId("generated-tests").getByRole("listitem").first()).toContainText(".lastro/proof/count-is-exact");

  await page.locator('[data-testid="menu-proof"][data-proof="count-is-exact"]').getByRole("link").click();
  await expect(page).toHaveURL(/#\/proposals\/order-counter\/proofs\/I1\/count-is-exact$/);
  const detail = page.getByTestId("proof-detail");
  await expect(detail.getByTestId("proof-kind")).toHaveAttribute("data-kind", /.+/);
  await expect(detail.getByTestId("proof-result")).toHaveAttribute("data-result", "failing");
  const failing = detail.locator('[data-testid="payload"][data-ok="false"]').first();
  await expect(failing).toContainText('"actor": 2');
  await expect(failing).toContainText('"n": 1');
  // The rule is folded until asked for.
  await expect(detail.getByTestId("proof-rule")).toBeHidden();
  await detail.getByTestId("proof-rule-fold").locator("summary").click();
  await expect(detail.getByTestId("proof-rule")).toBeVisible();

  // Each proof's row shows its state in every run.
  await page.goto("#/proposals/discount-codes/proofs/I1");
  const runs = page.getByTestId("proofs-table").getByTestId("proof-runs").first();
  await expect(runs.locator("[data-run]")).toHaveCount(5);
  await expect(runs.locator('[data-run="1"]')).toHaveAttribute("data-passed", "false");
  await expect(runs.locator('[data-run="5"]')).toHaveAttribute("data-passed", "true");

  // Before derivation the intent says when its proofs come.
  await page.goto("#/proposals/raise-free-shipping-threshold/proofs/I1");
  await expect(page.getByTestId("no-proofs")).toBeVisible();
});

test("the conversation shows the stack of pull requests with their checks and intents, never a branch name", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("#/proposals/discount-codes/conversation");
  const stack = page.getByTestId("pr-stack");
  const prs = stack.getByTestId("pr");
  await expect(prs).toHaveCount(2);
  await expect(prs.nth(0)).toHaveAttribute("data-checks", "passing");
  await expect(prs.nth(1)).toHaveAttribute("data-checks", "failing");
  await expect(prs.nth(0).getByRole("link").first()).toHaveAttribute("href", "https://github.com/acme/shop/pull/41");
  await expect(prs.nth(0)).toContainText("#41");
  await expect(prs.nth(1).getByTestId("pr-url")).toHaveAttribute("href", "https://github.com/acme/shop/pull/42");
  await expect(prs.nth(1).getByTestId("pr-url")).toHaveText("github.com/acme/shop/pull/42");
  await prs.nth(1).getByText("I2").click();
  await expect(page).toHaveURL(/#\/proposals\/discount-codes\/features\/discount-codes\/I2$/);

  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  await expect(page.getByTestId("pr-stack-empty")).toBeVisible();
});

test("the project's language shows the app's own words in Portuguese, keeps the choice, and leaves what people wrote as it is", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  await projectLanguage(page, "pt-BR");
  await expect(page.getByRole("tab", { name: /Mudanças/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Conversa/ })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await page.reload();
  await expect(page.getByRole("tab", { name: /^Provas/ })).toBeVisible();
  // The proposal's own text is not translated.
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Raise the free shipping threshold");
  await projectLanguage(page, "en-US");
  await expect(page.getByRole("tab", { name: /^Proofs/ })).toBeVisible();
});

test("an intent's lines follow the sentence extraction recorded for it, not the words it shares (D5)", async ({ page }) => {
  await page.goto("#/proposals/express-fee/features/free-shipping/I2");
  await tab(page.locator('[data-testid="intent-view"][data-intent="express-fee.I2"]'), "features").click();
  const own = page.locator('[data-testid="intent-view"][data-intent="express-fee.I2"] [data-testid="word-lines"] p');
  await expect(own).toHaveCount(1);
  await expect(own).toHaveAttribute("data-kind", "added");
  await expect(own).toContainText("every express order, pays 9.90");
  await page.goto("#/proposals/express-fee/features/free-shipping/I1");
  await tab(page.locator('[data-testid="intent-view"][data-intent="express-fee.I1"]'), "features").click();
  const first = page.locator('[data-testid="intent-view"][data-intent="express-fee.I1"] [data-testid="word-lines"] p');
  await expect(first).toHaveCount(1);
  await expect(first).toHaveAttribute("data-kind", "removed");
});

test("the Runs tab lists the runs newest first, marks when each proof first passed, and troubleshoots a failing proof", async ({ page }) => {
  await page.goto("#/proposals/discount-codes/runs");
  const history = page.getByTestId("run-history").getByRole("button");
  await expect(history).toHaveCount(5);
  await expect(history.first()).toHaveAttribute("data-run", "5");
  await expect(history.first().getByTestId("run-counts")).toHaveText("4 passed · 0 failed");
  await expect(history.last().getByTestId("run-counts")).toHaveText("1 passed · 3 failed");

  for (const [proof, first, attempts] of [["ten-percent-off-the-items", "2", "2"], ["shipping-is-not-discounted", "3", "3"], ["expired-codes-change-nothing", "4", "4"]]) {
    // An evidenced result passes: the third first passes at run 4.
    const a = page.locator(`[data-testid="attempts"][data-proof="${proof}"]`);
    await expect(a).toHaveAttribute("data-first-passed", first);
    await expect(a).toHaveAttribute("data-attempts", attempts);
  }
  await expect(page.locator('[data-testid="attempts"][data-proof="ten-percent-off-the-items"]')).toHaveText("passed at run 2, 2 runs");
  await expect(page.locator('[data-first-pass="true"]')).toHaveCount(4);

  // Run 1: the first proof fails; its troubleshooting shows the smallest case and what to do.
  await history.last().click();
  await page.getByTestId("run-detail").getByRole("button", { name: /Ten percent off the items/ }).click();
  const t = page.getByTestId("troubleshooting");
  await expect(t.getByTestId("smallest-case")).toHaveText('{"code":"valid","items":80}');
  await expect(t.getByTestId("happened")).toHaveText('{"discount":10}');
  await expect(t.getByTestId("expected")).not.toBeEmpty();
  await expect(t.getByTestId("likely-cause")).toContainText("Likely cause");
  await t.getByRole("button", { name: "Run again" }).click();
  await expect(t.getByTestId("troubleshoot-command")).toHaveText("lastro prove discount-codes");
  await t.getByRole("button", { name: "Open the brief" }).click();
  await expect(t.getByTestId("troubleshoot-command")).toHaveText("lastro feedback discount-codes");
  await t.getByTestId("troubleshoot-log").locator("summary").click();
  await expect(t.getByTestId("troubleshoot-log")).toContainText('"verdict": "violated"');
  // A passing proof has no troubleshooting.
  await history.first().click();
  await expect(page.getByTestId("troubleshooting")).toHaveCount(0);
});

test("no page says use case, in English or Portuguese, and ids are small pills beside names", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // the side menu; a phone has the bar of numbers
  const pages = ["#/proposals", "#/features", "#/features/free-shipping", "#/proposals/raise-free-shipping-threshold/conversation", "#/proposals/raise-free-shipping-threshold/features", "#/proposals/raise-free-shipping-threshold/features/free-shipping", "#/proposals/raise-free-shipping-threshold/features/free-shipping/I1", "#/proposals/raise-free-shipping-threshold/proofs", "#/proposals/discount-codes/runs"];
  for (const lang of ["en-US", "pt-BR"]) {
    await page.goto(pages[0]!);
    await projectLanguage(page, lang);
    for (const at of pages) {
      await page.goto(at);
      await expect(page.getByRole("heading").first()).toBeVisible();
      // The app's own words: the AI transcript quotes Lastro's prompts as they were sent, so it is left out.
      const own = await page.locator("body").evaluate((b) => {
        const copy = b.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[data-testid="transcript"]').forEach((t) => t.remove());
        return copy.innerText;
      });
      expect(own, `${lang} ${at}`).not.toMatch(/use cases?\b|casos? de uso/i);
    }
  }
  await projectLanguage(page, "en-US");
  // An intent's id is a pill in the corner of its menu row and card, never in a heading; a feature's row has its name alone.
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const row = page.getByTestId("menu-feature").first();
  await expect(row).toHaveText("Free shipping over a threshold");
  await expect(page.locator('[data-testid="menu-intent"][data-intent="raise-free-shipping-threshold.I1"]').getByTestId("id-pill")).toHaveText("I1");
  const view = page.getByTestId("intent-view").first();
  await expect(view.getByTestId("id-pill").first()).toHaveText("I1");
  await expect(view.getByTestId("id-pill").first()).toHaveClass(/type-id/);
  for (const h of await page.getByRole("heading").all()) await expect(h).not.toContainText(/\b(P|F|PRF|I)-?\d+\b/);
});
