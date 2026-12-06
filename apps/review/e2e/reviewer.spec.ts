import { expect, test } from "@playwright/test";
import { ACCOUNT_SECRET } from "./fixture";

// The server on 4177 runs with a home folder where a Claude account is signed in, and no LASTRO_REVIEWER (P-014).
const ACCOUNT = "http://localhost:4177/";

test.skip(process.env.LASTRO_REVIEWER !== undefined, "LASTRO_REVIEWER is set in this shell, and it wins over the account");

test("the header shows the reviewer found from the Claude account and where it came from", async ({ page, isMobile }) => {
  await page.goto(ACCOUNT);
  const who = page.getByRole("button", { name: "Reviewing as Iury. Change reviewer" });
  await expect(who).toBeVisible();
  await expect(who).toHaveAttribute("title", "Reviewing as Iury, from Claude account. Click to change it.");
  if (!isMobile) await expect(page.getByTestId("reviewer-source")).toHaveText("· from Claude account");
  // Only the name: neither the token nor the email nor the organization reaches the page.
  const workspace = await (await page.request.get(`${ACCOUNT}api/workspace`)).text();
  for (const leak of [ACCOUNT_SECRET, "iury@example.com", "Acme"]) expect(workspace).not.toContain(leak);
  expect(JSON.parse(workspace)).toMatchObject({ reviewer: "Iury", reviewerSource: "claude" });
});

test("the reviewer can still change the name for the session, and the source goes away", async ({ page, isMobile }) => {
  await page.goto(ACCOUNT);
  await page.getByRole("button", { name: "Reviewing as Iury. Change reviewer" }).click();
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Review as" }).click();
  const who = page.getByRole("button", { name: "Reviewing as Ana. Change reviewer" });
  await expect(who).toBeVisible();
  await expect(who).toHaveAttribute("title", "Reviewing as Ana. Click to change it.");
  if (!isMobile) await expect(page.getByTestId("reviewer-source")).toHaveCount(0);
});

test("the server started with an empty LASTRO_REVIEWER asks every reviewer for a name", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Your name")).toBeVisible();
  expect(await (await page.request.get("api/workspace")).json()).toMatchObject({ reviewer: "", reviewerSource: "env" });
});
