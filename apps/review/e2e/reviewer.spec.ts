import { expect, test } from "@playwright/test";
import { MACHINE_PORTS } from "./fixture";

// Who reviews (P-014): the server finds the reviewer on its machine, the header shows only the avatar and the name, and
// the page offers no way to change them. Each server here runs on a fake machine (fixture.ts writeMachine).
const at = (c: keyof typeof MACHINE_PORTS, path = "") => `http://localhost:${MACHINE_PORTS[c]}/${path}`;

test("with a GitHub CLI account, the header shows its avatar and login, and nothing else", async ({ page }) => {
  await page.goto(at("github", "#/proposals/raise-free-shipping-threshold/features/I2"));
  const badge = page.getByTestId("reviewer-badge");
  await expect(badge.getByTestId("reviewer")).toHaveText("iurykrieger");
  // The avatar is the account's picture on GitHub; offline, the initials stand in.
  const avatar = badge.getByTestId("reviewer-avatar");
  if (await avatar.count()) await expect(avatar).toHaveAttribute("src", "https://github.com/iurykrieger.png");
  await expect(badge).toHaveText("iurykrieger");
  await expect(page.getByText(/Reviewing as/)).toHaveCount(0);
  await expect(page.getByText(/from (LASTRO_REVIEWER|GitHub|git)/)).toHaveCount(0);
  // Not interactive: no button, no input, no way to pick another reviewer.
  await expect(badge.locator("button, input, a")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Change reviewer|Review as/ })).toHaveCount(0);
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  // No token and no email reaches the page.
  const workspace = await (await page.request.get(at("github", "api/workspace"))).text();
  expect(workspace).not.toContain("ghp_NEVER_SHOWN");
  expect(JSON.parse(workspace)).toMatchObject({ reviewer: "iurykrieger", reviewerAvatar: "https://github.com/iurykrieger.png", reviewerSource: "github" });
});

test("without a GitHub CLI account, git's user.name with its initials, and never the email", async ({ page }) => {
  await page.goto(at("git", "#/proposals/raise-free-shipping-threshold/features/I2"));
  const badge = page.getByTestId("reviewer-badge");
  await expect(badge.getByTestId("reviewer")).toHaveText("Iury K");
  await expect(badge.getByTestId("reviewer-avatar")).toHaveCount(0);
  await expect(badge).toContainText("IK");
  const workspace = await (await page.request.get(at("git", "api/workspace"))).text();
  expect(workspace).not.toContain("iury@example.com");
  expect(JSON.parse(workspace)).toMatchObject({ reviewer: "Iury K", reviewerAvatar: "", reviewerSource: "git" });
});

test("a review action is recorded as the server's reviewer, whatever the page sends", async ({ page }) => {
  await page.goto(at("git", "#/proposals/raise-free-shipping-threshold/features/I2"));
  const r = await page.request.post(at("git", "api/proposals/raise-free-shipping-threshold/review"), { data: { as: "mallory", action: { type: "comment", on: "prose", text: "Who am I?" } } });
  expect(r.ok()).toBeTruthy();
  const p = (await r.json()).proposal;
  expect(p.threads.at(-1).by).toBe("Iury K");
});

test("with no reviewer on the machine, the header says how to sign in and actions are refused", async ({ page }) => {
  await page.goto(at("none", "#/proposals/raise-free-shipping-threshold/features/I2"));
  await expect(page.getByTestId("no-reviewer")).toContainText("gh auth login");
  await expect(page.getByTestId("intent-view").first().getByRole("button", { name: "Approve" })).toBeDisabled();
  const r = await page.request.post(at("none", "api/proposals/raise-free-shipping-threshold/review"), { data: { action: { type: "approve", intent: "raise-free-shipping-threshold.I2" } } });
  expect(r.status()).toBe(400);
  expect((await r.json()).error).toContain("gh auth login");
});
