// P-024: a proposal reviewed like a GitHub pull request (F-102 to F-105). No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { REVIEWER_PORTS, WORK_DIR, resetWorkspace, projectLanguage } from "./fixture";

test.beforeEach(() => resetWorkspace());

const onDisk = () => JSON.parse(readFileSync(join(WORK_DIR, "proposals", "P-002.json"), "utf8"));

test("five tabs, the summary first, each at its own address, and a header that says who wants to change what", async ({ page }) => {
  // Without decisions: with them there is a sixth tab, Decisions (e2e/decisions-tab.spec.ts).
  writeFileSync(join(WORK_DIR, "proposals", "P-002.json"), JSON.stringify({ ...onDisk(), decisions: [] }));
  await page.goto("#/proposals/P-002");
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
    await expect(page).toHaveURL(new RegExp(`#/proposals/P-002/${path}$`));
  }
  // Old addresses still open their tab.
  await page.goto("#/proposals/P-003/timeline");
  await expect(page.getByRole("tab", { name: /^Runs/ })).toHaveAttribute("aria-selected", "true");
});

test("the side menu lists the features with their intents and dots, and counts what this reviewer reviewed", async ({ page }) => {
  await page.goto(`http://localhost:${REVIEWER_PORTS.bruno}/#/proposals/P-002/features`);
  await expect(page.getByTestId("reviewer")).toHaveText("bruno");
  // One row for each feature an intent affects, inside the intent.
  await expect(page.getByTestId("menu-feature")).toHaveCount(3);
  await expect(page.getByTestId("reviewed-count")).toContainText("You reviewed 0 of 3 intents");
  const entry = page.locator('[data-testid="menu-intent"][data-intent="P-002.I-01"]');
  await expect(entry.getByRole("img")).toHaveAttribute("data-tone", "amber");
  await entry.getByRole("link").click();

  // Request changes: a thread on the intent that blocks approval; the dot turns red.
  const view = page.locator('[data-testid="intent-view"][data-intent="P-002.I-01"]');
  await view.getByRole("button", { name: "Request changes" }).click();
  await view.getByLabel(/What should change\?/).fill("Say whether 150 is before or after discounts.");
  await view.getByRole("button", { name: "Request changes" }).click();
  await expect(entry.getByRole("img")).toHaveAttribute("data-tone", "red");
  await expect(page.getByTestId("reviewed-count")).toContainText("You reviewed 1 of 3 intents");
  expect(onDisk().threads.some((t: { on: string }) => t.on === "P-002.I-01")).toBe(true);
  await page.getByRole("link", { name: "Finish your review" }).click();
  await expect(page).toHaveURL(/#\/proposals\/P-002\/conversation$/);
});

test("an intent shows only the feature's sentences it changes, and the feature view waits for every demonstration", async ({ page }) => {
  await page.goto("#/proposals/P-002/features/F-001");
  const feature = page.getByTestId("feature-view");
  await expect(feature.getByTestId("global-waits")).toBeVisible();
  const lines = feature.getByTestId("diff-line");
  expect(await lines.count()).toBeGreaterThan(0);
  const target = await lines.first().getAttribute("href");
  await lines.first().click();
  await expect(page).toHaveURL(new RegExp(`${target!.replace(/[.?]/g, "\\$&")}$`));
  const view = page.getByTestId("intent-view");
  const id = await view.getAttribute("data-intent");
  // Every changed line in the intent's own view belongs to it.
  const own = view.locator('[data-testid="line-diff"] li');
  for (const li of await own.all()) await expect(li).toHaveAttribute("data-intent", id!);
  // The card shows the sentence, not the prose words the intent came from (P-compose-demonstrations-by-kind, D1).
  await expect(view.getByTestId("from-prose")).toHaveCount(0);
});

test("the Proofs tab lists intents with their proofs, and a proof shows its kind, result and what it was checked with", async ({ page }) => {
  await page.goto("#/proposals/P-004/proofs");
  await expect(page.getByTestId("menu-proof-intent")).toHaveCount(2);
  const overview = page.getByTestId("proofs-intent");
  await expect(overview).toHaveAttribute("data-intent", "P-004.I-01");
  await expect(overview.getByTestId("proof-counts")).toContainText("Failing");
  await expect(overview.getByTestId("generated-tests").getByRole("listitem").first()).toContainText(".lastro/proof/PF-01-");

  await page.locator('[data-testid="menu-proof"][data-proof="P-004.PF-01"]').getByRole("link").click();
  await expect(page).toHaveURL(/#\/proposals\/P-004\/proofs\/I-01\/PF-01$/);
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
  await page.goto("#/proposals/P-003/proofs/I-01");
  const runs = page.getByTestId("proofs-table").getByTestId("proof-runs").first();
  await expect(runs.locator("[data-run]")).toHaveCount(5);
  await expect(runs.locator('[data-run="1"]')).toHaveAttribute("data-passed", "false");
  await expect(runs.locator('[data-run="5"]')).toHaveAttribute("data-passed", "true");

  // Before derivation the intent says when its proofs come.
  await page.goto("#/proposals/P-002/proofs/I-01");
  await expect(page.getByTestId("no-proofs")).toBeVisible();
});

test("the conversation shows the stack of pull requests with their checks and intents, never a branch name", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("#/proposals/P-003/conversation");
  const stack = page.getByTestId("pr-stack");
  const prs = stack.getByTestId("pr");
  await expect(prs).toHaveCount(2);
  await expect(prs.nth(0)).toHaveAttribute("data-checks", "passing");
  await expect(prs.nth(1)).toHaveAttribute("data-checks", "failing");
  await expect(prs.nth(0).getByRole("link").first()).toHaveAttribute("href", "https://github.com/acme/shop/pull/41");
  await expect(prs.nth(0)).toContainText("#41");
  await expect(prs.nth(1).getByTestId("pr-url")).toHaveAttribute("href", "https://github.com/acme/shop/pull/42");
  await expect(prs.nth(1).getByTestId("pr-url")).toHaveText("github.com/acme/shop/pull/42");
  await prs.nth(1).getByText("I-02").click();
  await expect(page).toHaveURL(/#\/proposals\/P-003\/features\/F-004\/I-02$/);

  await page.goto("#/proposals/P-002/conversation");
  await expect(page.getByTestId("pr-stack-empty")).toBeVisible();
});

test("the project's language shows the app's own words in Portuguese, keeps the choice, and leaves what people wrote as it is", async ({ page }) => {
  await page.goto("#/proposals/P-002/features");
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
  await page.goto("#/proposals/P-005/features/F-001/I-02");
  const own = page.locator('[data-testid="intent-view"][data-intent="P-005.I-02"] [data-testid="line-diff"] li');
  await expect(own).toHaveCount(1);
  await expect(own).toHaveAttribute("data-kind", "added");
  await expect(own).toContainText("every express order, pays 9.90");
  await page.goto("#/proposals/P-005/features/F-001/I-01");
  const first = page.locator('[data-testid="intent-view"][data-intent="P-005.I-01"] [data-testid="line-diff"] li');
  await expect(first).toHaveCount(1);
  await expect(first).toHaveAttribute("data-kind", "removed");
});

test("the Runs tab lists the runs newest first, marks when each proof first passed, and troubleshoots a failing proof", async ({ page }) => {
  await page.goto("#/proposals/P-003/runs");
  const history = page.getByTestId("run-history").getByRole("button");
  await expect(history).toHaveCount(5);
  await expect(history.first()).toHaveAttribute("data-run", "5");
  await expect(history.first().getByTestId("run-counts")).toHaveText("4 passed · 0 failed");
  await expect(history.last().getByTestId("run-counts")).toHaveText("1 passed · 3 failed");

  for (const [proof, first, attempts] of [["P-003.PF-01", "2", "2"], ["P-003.PF-02", "3", "3"], ["P-003.PF-03", "4", "4"]]) {
    // An evidenced result passes: PF-03 first passes at run 4.
    const a = page.locator(`[data-testid="attempts"][data-proof="${proof}"]`);
    await expect(a).toHaveAttribute("data-first-passed", first);
    await expect(a).toHaveAttribute("data-attempts", attempts);
  }
  await expect(page.locator('[data-testid="attempts"][data-proof="P-003.PF-01"]')).toHaveText("passed at run 2, 2 runs");
  await expect(page.locator('[data-first-pass="true"]')).toHaveCount(4);

  // Run 1: the first proof fails; its troubleshooting shows the smallest case and what to do.
  await history.last().click();
  await page.getByTestId("run-detail").getByRole("button", { name: /P-003\.PF-01/ }).click();
  const t = page.getByTestId("troubleshooting");
  await expect(t.getByTestId("smallest-case")).toHaveText('{"code":"valid","items":80}');
  await expect(t.getByTestId("happened")).toHaveText('{"discount":10}');
  await expect(t.getByTestId("expected")).not.toBeEmpty();
  await expect(t.getByTestId("likely-cause")).toContainText("Likely cause");
  await t.getByRole("button", { name: "Run again" }).click();
  await expect(t.getByTestId("troubleshoot-command")).toHaveText("lastro prove P-003");
  await t.getByRole("button", { name: "Open the brief" }).click();
  await expect(t.getByTestId("troubleshoot-command")).toHaveText("lastro feedback P-003");
  await t.getByTestId("troubleshoot-log").locator("summary").click();
  await expect(t.getByTestId("troubleshoot-log")).toContainText('"verdict": "violated"');
  // A passing proof has no troubleshooting.
  await history.first().click();
  await expect(page.getByTestId("troubleshooting")).toHaveCount(0);
});

test("no page says use case, in English or Portuguese, and ids are small pills beside names", async ({ page }) => {
  const pages = ["#/proposals", "#/features", "#/features/F-001", "#/proposals/P-002/conversation", "#/proposals/P-002/features", "#/proposals/P-002/features/F-001", "#/proposals/P-002/features/F-001/I-01", "#/proposals/P-002/proofs", "#/proposals/P-003/runs"];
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
  // A feature's and an intent's id is a pill in the corner of its menu row and card, never in a heading.
  await page.goto("#/proposals/P-002/features/F-001/I-01");
  const row = page.getByTestId("menu-feature").first();
  await expect(row.getByTestId("id-pill").first()).toHaveText("F-001");
  await expect(page.locator('[data-testid="menu-intent"][data-intent="P-002.I-01"]').getByTestId("id-pill")).toHaveText("I-01");
  const view = page.getByTestId("intent-view");
  await expect(view.getByTestId("id-pill").first()).toHaveText("I-01");
  await expect(view.getByTestId("id-pill").first()).toHaveClass(/type-id/);
  for (const h of await page.getByRole("heading").all()) await expect(h).not.toContainText(/\b(UC|I|P)-\d{2,3}\b/);
});

test("Next intent crosses from a feature's last intent to the next feature's first", async ({ page }) => {
  await page.goto("#/proposals/P-002/features/F-001/I-02");
  await page.getByTestId("intent-view").getByTestId("next-intent").click();
  await expect(page).toHaveURL(/#\/proposals\/P-002\/features\/F-003\/I-03$/);
  await expect(page.getByTestId("intent-view")).toHaveAttribute("data-intent", "P-002.I-03");
});
