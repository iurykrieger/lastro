// What the review still lacks, on the Changes tab (aba-de-decisoes-e-pendencias). No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Proposal } from "@lastro/sdk";
import { WORK_DIR, resetWorkspace } from "./fixture";

const FILE = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
const change = (edit: (p: Proposal) => void) => {
  const p = JSON.parse(readFileSync(FILE, "utf8")) as Proposal;
  edit(p);
  writeFileSync(FILE, JSON.stringify(p, null, 2));
};

test.beforeEach(() => resetWorkspace());

test("changes-badge: the Changes tab says how many intents wait for the reader, and counts the features when none does", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I1");
  const tab = page.getByRole("tab", { name: /^Changes/ });
  await expect(tab.getByTestId("tab-waiting")).toHaveText("3 for you");
  await expect(tab.getByTestId("tab-waiting")).toHaveAttribute("title", "3 intents wait for your review");
  await page.locator('[data-testid="intent-view"][data-intent="raise-free-shipping-threshold.I1"]').getByRole("button", { name: "Approve" }).click();
  await expect(tab.getByTestId("tab-waiting")).toHaveText("2 for you");
  // The intents still need a second approval, but no longer this reader's.
  change((p) => p.intents.forEach((i) => Object.assign(i, { status: "approved", approvals: ["dana"] })));
  await page.reload();
  await expect(tab.getByTestId("tab-waiting")).toHaveCount(0);
  await expect(tab).toHaveText(/Changes\s*2/);
});

test("pending-strip: the strip on top of Changes shows what is done and what is missing, each leading to where it is settled, until the implementation starts", async ({ page }) => {
  change((p) => (p.features[1]!.stale = true));
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  const strip = page.getByTestId("pending");
  const item = (id: string) => strip.locator(`[data-check="${id}"]`);
  await expect(strip).toContainText("Before the implementation");
  await expect(item("intents")).toContainText("0 of 3 intents settled");
  for (const [id, address] of [
    ["intents", "features/free-shipping/I1"],
    ["decisions", "decisions/D1"],
    ["threads", "conversation"],
    ["stale", "features/shipping-estimate"],
  ] as const) {
    await expect(item(id)).toHaveAttribute("data-ok", "false");
    await expect(item(id).getByRole("link")).toHaveAttribute("href", new RegExp(`#/proposals/raise-free-shipping-threshold/${address}$`));
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // One settled item turns green on its own and loses its link.
  change((p) => (p.features[1]!.stale = false));
  await page.reload();
  await expect(item("stale")).toHaveAttribute("data-ok", "true");
  await expect(item("stale").getByRole("link")).toHaveCount(0);

  const settle = (status: Proposal["status"]) =>
    change((p) => {
      p.status = status;
      p.intents.forEach((i) => Object.assign(i, { status: "approved", approvals: ["bruno", "carla"] }));
      p.decisions.forEach((d) => Object.assign(d, { chosen: 0, answeredBy: "bruno" }));
      p.threads.forEach((x) => Object.assign(x, { resolved: true, resolvedBy: "ana" }));
    });
  settle("approved");
  await page.reload();
  await expect(strip).toContainText("Everything reviewed: ready for the implementation");
  await expect(strip.locator('[data-ok="true"]')).toHaveCount(4);
  settle("proving");
  await page.reload();
  await expect(page.getByTestId("side-menu")).toBeVisible();
  await expect(strip).toHaveCount(0);
});
