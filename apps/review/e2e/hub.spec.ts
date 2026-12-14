import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test } from "@playwright/test";
import { HUB_PORT, HUB_REPO, HUB_WORKTREE } from "./fixture";

// The repository's persistent server (`lastro ui --hub`, P-persistent-review-server): one address for every worktree.
const HUB = `http://localhost:${HUB_PORT}/`;
const SIDE = basename(HUB_WORKTREE);

test("the persistent server's home lists every worktree's open proposals, each linked to its page", async ({ page }) => {
  await page.goto(HUB);
  for (const name of [basename(HUB_REPO), SIDE]) {
    const section = page.locator(`[data-worktree="${name}"]`);
    await expect(section.getByRole("link", { name: "P-002" })).toBeVisible();
    // P-001 is applied and P-007 closed: neither is open.
    await expect(section.getByRole("link", { name: "P-001" })).toHaveCount(0);
    await expect(section.getByRole("link", { name: "P-007" })).toHaveCount(0);
  }
  await page.locator(`[data-worktree="${SIDE}"]`).getByRole("link", { name: "P-002" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${SIDE}/#/proposals/P-002$`));
  await expect(page.getByRole("heading", { name: "Raise the free shipping threshold" }).first()).toBeVisible();
});

test("a worktree's page on the persistent server reviews that worktree's workspace", async ({ page }) => {
  // One intent at a time, at its own address (P-024).
  await page.goto(`${HUB}w/${SIDE}/#/proposals/P-002/features/I-02`);
  await expect(page.getByTestId("reviewer")).toHaveText("dana");
  const i2 = page.locator('[data-intent="P-002.I-02"]');
  await i2.getByRole("button", { name: "Approve" }).click();
  await expect(i2.getByTestId("approvals")).toContainText("1 of 2 approvals");
  const onDisk = (root: string) => JSON.parse(readFileSync(join(root, ".lastro", "proposals", "P-002.json"), "utf8")).intents[1].approvals;
  expect(onDisk(HUB_WORKTREE)).toEqual(["dana"]);
  // The main checkout's copy is another workspace: untouched.
  expect(onDisk(HUB_REPO)).toEqual([]);
  // A folder that is not a worktree of the repository is not served.
  expect((await page.request.get(`${HUB}w/elsewhere/`)).status()).toBe(404);
});
