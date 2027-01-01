// avisar-quando-a-revisao-termina: whether a conversation waits for the review, live, in the side menu and in Reviewers.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { WORK_DIR, projectLanguage, resetWorkspace } from "./fixture";

test.beforeEach(() => resetWorkspace());

/** What the plugin keeps while a conversation waits, or after it told the agent. */
function wake(state: { pid?: number; told?: string }) {
  const at = new Date().toISOString();
  mkdirSync(join(WORK_DIR, "plugin"), { recursive: true });
  writeFileSync(join(WORK_DIR, "plugin", "wake.json"), JSON.stringify({ ...(state.pid ? { waiter: { session: "s", pid: state.pid, token: "t", at, proposals: ["raise-free-shipping-threshold"] } } : {}), told: state.told ? { "raise-free-shipping-threshold": state.told } : {} }));
}
/** The pid of a process that already ended. */
const deadPid = () => spawnSync(process.execPath, ["-e", "0"]).pid;

/** Goes through the three situations in the open page, without reloading it. */
async function threeStates(page: Page, box: string) {
  const line = page.getByTestId(box).getByTestId("wake-state");
  await expect(line).toHaveText("No conversation is waiting. Go back to the conversation when you finish.");
  wake({ pid: process.pid });
  await expect(line).toHaveText("A conversation is waiting for your review");
  wake({ told: new Date(2026, 11, 28, 13, 39).toISOString() });
  await expect(line).toHaveText(/^Agent told at (13:39|01:39 PM)$/);
  wake({ pid: deadPid() });
  await expect(line).toHaveAttribute("data-state", "none");
}

test("the side menu shows, live, whether a conversation waits, the agent was told or nobody waits", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  await threeStates(page, "reviewed-count");
});

test("Reviewers, in the Conversation, shows the same situations", async ({ page }) => {
  await page.goto("#/proposals/raise-free-shipping-threshold/conversation");
  await threeStates(page, "review-box");
});

test("a page left open learns that the wait's process died, which writes no file", async ({ page }) => {
  const { spawn } = await import("node:child_process");
  const waiter = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
  wake({ pid: waiter.pid });
  await projectLanguage(page, "pt-BR");
  await page.goto("#/proposals/raise-free-shipping-threshold/features");
  const line = page.getByTestId("reviewed-count").getByTestId("wake-state");
  await expect(line).toHaveText("Uma conversa está esperando a sua revisão");
  waiter.kill();
  await expect(line).toHaveText("Nenhuma conversa está esperando. Volte à conversa quando terminar.");
});
