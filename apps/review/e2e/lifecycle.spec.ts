// iterate-on-drafts-and-amend-until-merged: a draft is iterated without review; a proposal shows its revisions and
// the pull requests that carry it, mutable until they merge. No test writes a screenshot.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Proposal } from "../../../sdks/typescript/src/index.ts";
import { WORK_DIR, resetWorkspace } from "./fixture";

const file = (id: string) => join(WORK_DIR, "proposals", `${id}.json`);
const P002 = (): Proposal => JSON.parse(readFileSync(file("raise-free-shipping-threshold"), "utf8"));

const DRAFT_PROSE = "# Gift wrapping\n\nMaybe gift wrapping costs 5, maybe it is free for members. Still talking it over.\n";
const FIRST_PROSE = "Free shipping starts at 120 instead of 100.\nExpress shipping is never free.";

test.beforeEach(() => {
  resetWorkspace();
  const p = P002();
  // A draft: prose only, nothing to review.
  const draft: Proposal = { ...p, id: "P8", slug: "gift-wrapping", name: "Gift wrapping", description: "", status: "draft", prose: DRAFT_PROSE, intents: [], features: [], decisions: [], threads: [], proofs: [], supersedes: [] };
  writeFileSync(file("gift-wrapping"), JSON.stringify(draft, null, 2));
  // raise-free-shipping-threshold at its second revision: I2 changed and I3 added since the first; two pull requests, the first merged.
  const intents = p.intents.map((i) => ({ id: i.id, slug: i.slug, name: i.name, description: i.description }));
  Object.assign(p, {
    revisions: [
      { n: 1, at: "2026-11-10T09:00:00.000Z", by: "ana", prose: FIRST_PROSE, intents: [intents[0], { ...intents[1], description: "Express pays." }], added: [intents[0]!.id, intents[1]!.id], changed: [], removed: [] },
      { n: 2, at: "2026-11-11T09:00:00.000Z", by: "ana", prose: p.prose, intents, added: [intents[2]!.id], changed: [intents[1]!.id], removed: [] },
    ],
    pullRequests: [
      { url: "https://github.com/acme/shop/pull/51", state: "merged" },
      { url: "https://github.com/acme/shop/pull/52", state: "open" },
    ],
  });
  writeFileSync(file("raise-free-shipping-threshold"), JSON.stringify(p, null, 2));
});

test("draft-label-and-count: the list labels a draft Draft, iterating and the stage filter counts drafts", async ({ page }) => {
  await page.goto("#/proposals");
  const row = page.getByTestId("proposal-row").filter({ hasText: "gift-wrapping" });
  await expect(row.getByTestId("cell-stage")).toHaveText("Draft, iterating");
  await expect(row.getByTestId("draft-label")).toBeVisible();
  const draft = page.getByRole("group", { name: "Stage" }).getByRole("button", { name: /^Draft, iterating \d+$/ });
  await expect(draft).toHaveText(/Draft, iterating\s*1/);
  await draft.click();
  await expect(page.getByTestId("proposal-row")).toHaveCount(1);
  await expect(page.getByTestId("proposal-row")).toContainText("gift-wrapping");
});

test("draft-page: a draft shows its prose, says it is not ready for review and has no review action", async ({ page }) => {
  await page.goto("#/proposals/gift-wrapping/conversation");
  await expect(page.getByTestId("draft-page")).toBeVisible();
  await expect(page.getByTestId("draft-note")).toContainText("Not ready for review yet");
  await expect(page.getByTestId("draft-prose")).toContainText("Maybe gift wrapping costs 5");
  for (const name of [/^Approve/, /^Amend/, /^Reject/, /^Request changes/]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByTestId("intent-actions")).toHaveCount(0);
  await expect(page.getByTestId("decision")).toHaveCount(0);
  await expect(page.getByTestId("approve-proposal")).toHaveCount(0);
});

test("revisions-panel: the page names the current revision and lists each revision with date, submitter and intents", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  await expect(page.getByTestId("proposal-revision")).toHaveText("Revision 2");
  await page.getByRole("tab", { name: /Revisions/ }).click();
  const revs = page.getByTestId("revision");
  await expect(revs).toHaveCount(2);
  await expect(revs.nth(0)).toHaveAttribute("data-n", "2");
  await expect(revs.nth(0)).toContainText("by ana");
  await expect(revs.nth(0).locator("time")).toHaveAttribute("datetime", "2026-11-11T09:00:00.000Z");
  await expect(revs.nth(0).getByTestId("revision-added")).toContainText("I3");
  await expect(revs.nth(0).getByTestId("revision-changed")).toContainText("I2");
  await expect(revs.nth(1).getByTestId("revision-added")).toContainText("I1");
});

test("prose-compare: two revisions' prose side by side, the added and removed words marked", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/revisions");
  const compare = page.getByTestId("prose-compare");
  await expect(compare.getByTestId("compare-from")).toHaveValue("0");
  await expect(compare.getByTestId("compare-to")).toHaveValue("1");
  await expect(compare.getByTestId("prose-before").getByTestId("prose-removed").first()).toContainText("120");
  await expect(compare.getByTestId("prose-after").getByTestId("prose-added").first()).toBeVisible();
  await expect(compare.getByTestId("prose-before").getByTestId("prose-added")).toHaveCount(0);
  await expect(compare.getByTestId("prose-after").getByTestId("prose-removed")).toHaveCount(0);
  // The same revision on both sides: nothing changed.
  await compare.getByTestId("compare-from").selectOption("1");
  await expect(compare.getByTestId("prose-added")).toHaveCount(0);
  await expect(compare.getByTestId("prose-removed")).toHaveCount(0);
});

test("new-in-revision: the intents the latest revision added or changed are marked as new in it", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/raise-free-shipping-threshold.I2");
  await expect(page.getByTestId("intent-view").getByTestId("new-in-revision")).toHaveText("New in revision 2");
  await page.goto("#/proposals/raise-free-shipping-threshold/features/free-shipping/raise-free-shipping-threshold.I1");
  await expect(page.getByTestId("intent-view").getByTestId("new-in-revision")).toHaveCount(0);
});

test("pull-requests: the linked pull requests in stack order with their states, and whether the proposal is mutable or sealed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  const stack = page.getByTestId("pr-stack");
  const prs = stack.getByTestId("pr");
  await expect(prs).toHaveCount(2);
  await expect(prs.nth(0).getByRole("link").first()).toHaveAttribute("href", "https://github.com/acme/shop/pull/51");
  await expect(prs.nth(0).getByTestId("pr-state")).toHaveAttribute("data-state", "merged");
  await expect(prs.nth(1).getByTestId("pr-state")).toHaveAttribute("data-state", "open");
  await expect(stack.getByTestId("pr-seal")).toHaveAttribute("data-sealed", "false");
  await expect(stack.getByTestId("pr-seal")).toContainText("Mutable");
  // Both merged: sealed.
  const p = P002();
  p.pullRequests = p.pullRequests!.map((x) => ({ ...x, state: "merged" as const }));
  writeFileSync(file("raise-free-shipping-threshold"), JSON.stringify(p, null, 2));
  await page.reload();
  await expect(page.getByTestId("pr-stack").getByTestId("pr-seal")).toHaveAttribute("data-sealed", "true");
  await expect(page.getByTestId("pr-stack").getByTestId("pr-seal")).toContainText("Sealed");
});
