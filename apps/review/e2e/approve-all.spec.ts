// approve-everything-at-once: approve the whole proposal, or a whole feature, after one confirmation. No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Proposal } from "../../../sdks/typescript/src/index.ts";
import { REVIEWER_PORTS, WORK_DIR, resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

const FILE = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
const onDisk = (): Proposal => JSON.parse(readFileSync(FILE, "utf8"));
const change = (edit: (p: Proposal) => void) => {
  const p = onDisk();
  edit(p);
  writeFileSync(FILE, JSON.stringify(p, null, 2));
};
const approvedBy = (who: string) => onDisk().intents.filter((i) => i.approvals.includes(who)).map((i) => i.id);

test("the side menu approves every waiting intent and a feature's page approves only its own, each with its count", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping");
  await expect(page.getByTestId("approve-proposal")).toHaveText("Approve 3 intents");
  await expect(page.getByTestId("approve-feature")).toHaveText("Approve 2 intents");

  await page.getByTestId("approve-feature").click();
  await page.getByTestId("approve-dialog").getByRole("button", { name: "Approve 2 intents" }).click();
  await expect(page.getByTestId("approve-dialog")).toHaveCount(0);
  await expect(page.getByTestId("approve-feature")).toHaveCount(0);
  await expect(page.getByTestId("approve-proposal")).toHaveText("Approve 1 intent");
  await expect(page.getByTestId("reviewed-count")).toContainText("You reviewed 2 of 3 intents");
  expect(approvedBy("dana")).toEqual(["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2"]);
});

test("the confirmation lists the intents, the proofs they replace and what is still missing, and records nothing until confirmed", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => r.method() === "POST" && writes.push(r.postData() ?? ""));
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  await page.getByTestId("approve-proposal").click();
  const dialog = page.getByRole("dialog", { name: "Approve 3 intents?" });
  await expect(dialog.getByTestId("approve-list").getByRole("listitem")).toHaveCount(3);
  await expect(dialog.getByTestId("approve-replaces")).toContainText("free-over-100");
  await expect(dialog.getByTestId("approve-missing")).toContainText("3 intents need another reviewer · 1 decision has no answer · 1 thread is open");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(approvedBy("dana")).toEqual([]);

  await page.getByTestId("approve-proposal").click();
  await dialog.getByRole("button", { name: "Approve 3 intents" }).click();
  await expect(dialog).toHaveCount(0);
  // One write for the three of them; the decision and the thread stay as they were.
  expect(writes).toHaveLength(1);
  expect(approvedBy("dana")).toEqual(["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2", "raise-free-shipping-threshold.I3"]);
  expect(onDisk().decisions[0]!.chosen).toBeUndefined();
  expect(onDisk().threads[0]!.resolved).toBe(false);
});

test("an intent with an open thread stays out of the batch, with the reason, and can be approved on its own", async ({ page }) => {
  change((p) => p.threads.push({ id: "T2", on: "raise-free-shipping-threshold.I2", by: "bruno", comments: [{ by: "bruno", text: "Even for members?" }], resolved: false }));
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/I2");
  await page.getByTestId("approve-proposal").click();
  const dialog = page.getByTestId("approve-dialog");
  await expect(dialog.getByTestId("approve-left-out")).toContainText("I2 Express is never free: it has an open thread");
  await dialog.getByRole("button", { name: "Approve 2 intents" }).click();
  await expect(dialog).toHaveCount(0);
  expect(approvedBy("dana")).toEqual(["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I3"]);
  await page.getByTestId("intent-view").getByRole("button", { name: "Approve" }).click();
  await expect.poll(() => approvedBy("dana")).toEqual(["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2", "raise-free-shipping-threshold.I3"]);
});

test("with nothing to approve there is no button", async ({ page }) => {
  // Ana submitted the proposal, and its policy does not count the submitter's approval.
  await page.goto(`http://localhost:${REVIEWER_PORTS.ana}/#/proposals/raise-free-shipping-threshold/features/free-shipping`);
  await expect(page.getByTestId("reviewed-count")).toBeVisible();
  await expect(page.getByTestId("approve-proposal")).toHaveCount(0);
  await expect(page.getByTestId("approve-feature")).toHaveCount(0);
  // express-fee is approved: its review is over.
  await page.goto("#/proposals/express-fee/features/free-shipping");
  await expect(page.getByTestId("feature-view")).toBeVisible();
  await expect(page.getByTestId("approve-proposal")).toHaveCount(0);
});

test("the proposal's button is the only primary action, and nothing in the side menu is cut off", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  change((p) => (p.features[0]!.name = "Free shipping over a threshold that depends on the country and on the season"));
  for (const path of ["free-shipping", "free-shipping/I1"]) {
    await page.goto(`#/proposals/raise-free-shipping-threshold/features/${path}`);
    await expect(page.getByTestId("approve-proposal")).toBeVisible();
    await expect(page.getByTestId(path.includes("/") ? "intent-view" : "feature-view").first()).toBeVisible();
    // The kit's primary buttons carry a shadow; a selected toggle (Side by side, Slider) has the color but is no action.
    await expect(page.getByRole("main").locator("button.bg-primary.shadow, a.bg-primary.shadow")).toHaveCount(1);
    const cut = await page.getByTestId("side-menu").evaluate((nav) => {
      const right = nav.parentElement!.getBoundingClientRect().right;
      return [...nav.querySelectorAll("a, button")].filter((e) => e.getBoundingClientRect().right > right + 0.5).length;
    });
    expect(cut).toBe(0);
  }
});

test("the confirmation groups the intents by feature, scrolls only the list, and shows a notice only when it has something to say", async ({ page }) => {
  change((p) => {
    const [a, , c] = p.intents;
    a!.replaces = [];
    delete p.intents[1]!.previous;
    for (let n = 4; n <= 40; n++) p.intents.push({ ...structuredClone(c!), id: `raise-free-shipping-threshold.I${String(n).padStart(2, "0")}`, slug: `estimate-${n}`, name: `Estimate ${n}` });
    p.features[1]!.intents = p.intents.filter((i) => i.feature === "shipping-estimate").map((i) => i.id);
    p.decisions = [];
    p.threads = [];
    p.policy = { approvals: 1, submitterCanApprove: true };
  });
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  await page.getByTestId("approve-proposal").click();
  const dialog = page.getByTestId("approve-dialog");
  await expect(dialog.getByTestId("approve-group")).toHaveCount(2);
  await expect(dialog.getByTestId("approve-group").first().getByRole("listitem")).toHaveCount(2);
  for (const id of ["approve-left-out", "approve-replaces", "approve-missing"]) await expect(dialog.getByTestId(id)).toHaveCount(0);
  const scrolls = (id: string) => page.getByTestId(id).evaluate((e) => e.scrollHeight > e.clientHeight + 1);
  expect(await scrolls("approve-list")).toBe(true);
  expect(await scrolls("approve-dialog")).toBe(false);
  await dialog.locator('[data-intent="raise-free-shipping-threshold.I40"]').scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("heading", { name: "Approve 40 intents?" })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Approve 40 intents" })).toBeInViewport();
});
