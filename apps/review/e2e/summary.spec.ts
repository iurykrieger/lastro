// The Summary tab (summary-instead-of-receipt): the problem, what changed with its proofs, and every intent's
// demonstrations. No test writes a screenshot.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Proposal } from "@lastro/sdk";
import { REVIEWER_PORTS, WORK_DIR, projectLanguage, resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

const file = (id: string) => join(WORK_DIR, "proposals", `${id}.json`);
const onDisk = (id: string) => JSON.parse(readFileSync(file(id), "utf8")) as Proposal;

/** The proofs' slugs in these tests. */
const IDS = ["ten-percent", "shipping-kept", "expired"];

/** discount-codes with these proofs and the outcomes a test needs; every other proof is proved. */
function proving(change: (p: Proposal) => void) {
  const p = onDisk("discount-codes");
  p.proofs.forEach((x, k) => (x.slug = IDS[k]!));
  p.lastRun = {
    ok: true,
    outcomes: p.proofs.map((x) => ({ proof: x.slug, feature: x.feature, intent: x.intent!, role: "proposal", verdict: "proved", passed: true })),
    regressions: [],
    replacedStillPass: [],
    unproved: [],
  };
  change(p);
  writeFileSync(file("discount-codes"), JSON.stringify(p));
}

const status = (page: Page) => page.getByTestId("summary-status");
const intent = (page: Page, id: string) => page.locator(`[data-testid="summary-intent"][data-intent="${id}"]`);
const proof = (page: Page, id: string) => page.locator(`[data-testid="summary-proof"][data-proof="${id}"]`);

test("first-tab: the summary is the first tab and opens by default, and every other address opens what it opened", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(page.getByRole("tab").first()).toHaveText(/Summary/);
  await expect(page.getByTestId("summary")).toBeVisible();
  for (const [address, tab] of [
    ["receipt", "Summary"],
    ["conversation", "Conversation"],
    ["changes", "Changes"],
    ["proofs", "Proofs"],
    ["timeline", "Runs"],
  ] as const) {
    await page.goto(`#/proposals/raise-free-shipping-threshold/${address}`);
    await expect(page.getByRole("tab", { name: new RegExp(`^${tab}`) })).toHaveAttribute("aria-selected", "true");
  }
  // An intent's name opens the intent.
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await intent(page, "raise-free-shipping-threshold.I1").getByRole("link").first().click();
  await expect(page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I1"]')).toBeVisible();
});

test("correct-problem: the problem is corrected in place and no approval is lost", async ({ page }) => {
  await page.goto(`http://localhost:${REVIEWER_PORTS.dana}/#/proposals/discount-codes`);
  const p = onDisk("discount-codes");
  writeFileSync(file("discount-codes"), JSON.stringify({ ...p, problem: { text: "Codes were ignored." } }));
  await page.reload();
  const problem = page.getByTestId("summary-problem");
  await expect(problem).toContainText("Codes were ignored.");
  await problem.getByRole("button", { name: "Correct the problem" }).click();
  await problem.getByLabel("Problem", { exact: true }).fill(" ");
  await expect(problem.getByRole("button", { name: "Save" })).toBeDisabled();
  await problem.getByLabel("Problem", { exact: true }).fill("The shop had no discount codes.");
  await problem.getByRole("button", { name: "Save" }).click();
  await expect(problem.getByRole("paragraph")).toHaveText("The shop had no discount codes.");
  const next = onDisk("discount-codes");
  expect(next.problem).toEqual({ text: "The shop had no discount codes.", original: "Codes were ignored.", by: "dana" });
  expect(next.hash).toBe(p.hash);
  expect(next.status).toBe(p.status);
  expect(next.intents).toEqual(p.intents);
  expect(existsSync(join(WORK_DIR, "proposals", "discount-codes.summary.md"))).toBe(false);
});

test("marks-and-links: each proof carries its mark and opens its details, and the status never says more than they do", async ({ page }) => {
  proving(() => undefined);
  await page.goto("#/proposals/discount-codes");
  await expect(status(page)).toHaveAttribute("data-status", "proved");
  await expect(status(page)).toHaveText("Proved");
  for (const [verdict, mark, label, badge] of [
    ["evidenced", "sampled", "Passed on examples only", "Partly proved"],
    ["violated", "failed", "Failed", "Failed"],
    ["not-run", "not-run", "Not run", "Partly proved"],
  ] as const) {
    resetWorkspace();
    proving((p) => {
      const o = p.lastRun!.outcomes[0]!;
      Object.assign(o, { verdict, passed: verdict === "evidenced" });
      if (verdict === "violated") o.counterexample = { input: { total: 100 }, output: { discount: 0 } };
    });
    await page.reload();
    await expect(proof(page, IDS[0]!)).toHaveAttribute("data-mark", mark);
    await expect(proof(page, IDS[0]!).getByRole("img", { name: label })).toBeVisible();
    await expect(status(page)).toHaveText(badge);
    await expect(proof(page, IDS[0]!).getByText('{"total":100} → {"discount":0}')).toHaveCount(verdict === "violated" ? 1 : 0);
  }
  await proof(page, IDS[0]!).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`#/proposals/discount-codes/proofs/I1/${IDS[0]!.replace(".", "\\.")}$`));
  await expect(page.getByTestId("proof-detail")).toHaveAttribute("data-proof", IDS[0]!);
});

test("second-proof: an intent's second proof opens the second proof, from the summary and from the Proofs menu", async ({ page }) => {
  proving(() => undefined);
  await page.goto("#/proposals/discount-codes");
  await proof(page, IDS[1]!).getByRole("link").click();
  await expect(page.getByTestId("proof-detail")).toHaveAttribute("data-proof", IDS[1]!);
  await page.goto("#/proposals/discount-codes/proofs");
  // On a phone the menu may be folded: its links still carry the whole address.
  const link = page.locator(`[data-testid="menu-proof"][data-proof="${IDS[1]}"] a`);
  await expect(link).toHaveAttribute("href", `#/proposals/discount-codes/proofs/I1/${IDS[1]}`);
  await page.goto(`${await link.getAttribute("href")}`);
  await expect(page.getByTestId("proof-detail")).toHaveAttribute("data-proof", IDS[1]!);
  // Addresses with the old prefixed ids still open their proof.
  resetWorkspace();
  await page.goto("#/proposals/discount-codes/proofs/I-01/P-shipping-is-not-discounted.F-discount-codes");
  await page.reload();
  await expect(page.getByTestId("proof-detail")).toHaveAttribute("data-proof", "shipping-is-not-discounted");
});

test("other-changes: another change's proof shows only when it broke, did not run or was waived", async ({ page }) => {
  const other = { proof: "free-over-100", feature: "free-shipping", intent: "free-shipping.I1", role: "regression" as const };
  proving((p) => void p.lastRun!.outcomes.push({ ...other, verdict: "proved", passed: true }));
  await page.goto("#/proposals/discount-codes");
  await expect(status(page)).toHaveAttribute("data-status", "proved");
  await expect(page.getByTestId("summary-regressions")).toHaveCount(0);
  resetWorkspace();
  proving((p) => {
    p.lastRun!.outcomes.push({ ...other, verdict: "not-run", passed: false, note: "setup: go is not on PATH" });
    p.waivers = [{ proof: other.proof, by: "bruno", reason: "It runs in CI.", at: "2026-12-28T00:00:00.000Z" }];
  });
  await page.reload();
  const others = page.getByTestId("summary-regressions");
  await expect(others).toContainText("Other changes' proofs");
  await expect(others).toContainText("Waived by bruno");
  await expect(others).toContainText("It runs in CI.");
  await expect(status(page)).toHaveAttribute("data-status", "partial");
  resetWorkspace();
  proving((p) => void p.lastRun!.outcomes.push({ ...other, verdict: "violated", passed: false }));
  await page.reload();
  await expect(status(page)).toHaveAttribute("data-status", "failed");
  await others.getByRole("link").click();
  await expect(page).toHaveURL(/#\/features\/free-shipping$/);
});

test("before-proofs: before the first run it says what changes, lists no proof and is not proved", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(page.getByRole("heading", { name: "What changes" })).toBeVisible();
  await expect(page.getByTestId("summary-intent")).toHaveCount(3);
  await expect(page.getByTestId("summary-proof")).toHaveCount(0);
  await expect(status(page)).toHaveText("Not proved");
});

test("no-problem: a proposal without the problem has no such section, and the status moves to what changed", async ({ page }) => {
  await page.goto("#/proposals/discount-codes");
  await expect(page.getByRole("heading", { name: "What changed" })).toBeVisible();
  await expect(page.getByTestId("summary-problem")).toHaveCount(0);
  await expect(status(page)).toBeVisible();
});

test("demonstrations: every intent's demonstrations in one place, the global one first, and no section without any", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold");
  const gallery = page.getByTestId("summary-demonstrations");
  const thumbs = gallery.getByTestId("carousel-thumb");
  await expect(thumbs).toHaveCount(9);
  expect(await thumbs.evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")))).toEqual(["The whole checkout", "Checkout with a total of 120", "Fee by order total", "The estimate on the command line", "Checkout steps", "Estimate request", "Checkout states", "Estimate record", "GET /estimate"]);
  await expect(thumbs.first()).toHaveAttribute("aria-selected", "true");
  await thumbs.nth(2).click();
  await expect(gallery.getByRole("tabpanel")).toContainText("total 120");
  await page.goto("#/proposals/discount-codes-again");
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("summary-demonstrations")).toHaveCount(0);
});

test("view-modes: the ways to look at a demonstration are named in the project's language", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await projectLanguage(page, "pt-BR");
  const gallery = page.getByTestId("summary-demonstrations");
  await gallery.getByTestId("carousel-thumb").nth(1).click();
  await expect(gallery.getByTestId("demo-modes").getByRole("radio")).toHaveText(["Lado a lado", "Deslizar", "Sobreposição", "Só o antes", "Só o depois"]);
  await expect(status(page)).toHaveText("Não provado");
});

test("replaced-still-pass: the Proofs tab warns about a replaced proof that still passes, and only then", async ({ page }) => {
  proving(() => undefined);
  await page.goto("#/proposals/discount-codes/proofs");
  await expect(page.getByTestId("proofs-intent")).toBeVisible();
  await expect(page.getByTestId("replaced-still-pass")).toHaveCount(0);
  resetWorkspace();
  proving((p) => void (p.lastRun!.replacedStillPass = ["old-rule"]));
  await page.reload();
  await expect(page.getByTestId("replaced-still-pass")).toContainText("old-rule");
});

test("phone: at 390 px nothing scrolls sideways but the demonstrations' thumbnails", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("#/proposals/raise-free-shipping-threshold");
  await expect(page.getByTestId("summary-demonstrations")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const summary = await page.getByTestId("summary").boundingBox();
  expect(summary!.x + summary!.width).toBeLessThanOrEqual(390);
});

test("stage-done: the stages open the review, the proofs or the summary", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const node = (id: string) => page.getByTestId("stage-steps").locator(`[data-testid="stage-node"][data-stage="${id}"]`);
  for (const [proposal, stage, tab] of [
    ["discount-codes", "in-review", "features"],
    ["discount-codes", "testing", "proofs"],
    ["free-shipping", "done", "summary"],
  ] as const) {
    await page.goto(`#/proposals/${proposal}/conversation`);
    await node(stage).getByRole("button").first().click();
    await expect(page).toHaveURL(new RegExp(`#/proposals/${proposal}/${tab}$`));
  }
});
