// P-review-from-the-chat: a demonstration as `lastro share` draws it for a chat, and what a reviewer answered there.
// No test writes a screenshot into the repository: the images go to the fixture workspace, which git ignores.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Page } from "@playwright/test";
import { openWorkspace } from "../../../sdks/typescript/src/workspace.ts";
import { findBrowser } from "../../../sdks/typescript/src/ui/capture.ts";
import { WORK_DIR, resetWorkspace } from "./fixture";

test.beforeEach(async ({ page }) => {
  resetWorkspace();
  await page.setViewportSize({ width: 390, height: 844 });
});

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "sdks", "typescript", "dist", "src", "cli.js");
const demos = () => openWorkspace(WORK_DIR).demonstrationSet({ id: "P-002" }).demonstrations;
const card = (page: Page) => page.getByTestId("share-card");
const at = (kind: string) => demos().findIndex((d) => d.kind === kind && d.status === "built" && d.intent);

test("every kind the app draws fits a phone's width, before and after, with nothing to press", async ({ page }) => {
  for (const kind of ["terminal", "flowchart", "sequence", "statechart", "data", "examples", "api"]) {
    await page.goto(`#/share/P-002/${at(kind)}`);
    await expect(card(page)).toHaveAttribute("data-kind", kind);
    await expect(card(page)).toHaveAttribute("data-share-ready", "true");
    await expect(card(page).getByRole("heading")).not.toBeEmpty();
    await expect(card(page).getByTestId("compare").first()).toBeVisible();
    await expect(card(page).getByRole("button")).toHaveCount(0);
    await expect(card(page).getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), kind).toBeLessThanOrEqual(390);
    // Nothing is hidden behind a scroll: a picture does not scroll.
    expect(await card(page).evaluate((c) => [...c.querySelectorAll("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(e).overflowX)).length), kind).toBe(0);
  }
});

test("a content too long for a card is cut, and the card says so", async ({ page }) => {
  const n = at("terminal");
  await page.goto(`#/share/P-002/${n}`);
  await expect(card(page)).toHaveAttribute("data-share-ready", "true");
  await expect(page.getByTestId("share-cut")).toHaveCount(0);
  writeFileSync(join(dirname(WORK_DIR), demos()[n]!.after[0]!), Array.from({ length: 400 }, (_, k) => `line ${k}`).join("\n"));
  await page.reload();
  await expect(card(page)).toHaveAttribute("data-share-ready", "true");
  await expect(page.getByTestId("share-cut")).toHaveText("Cut here: the rest is in the review app.");
  expect(await page.getByTestId("share-content").evaluate((e) => e.clientHeight)).toBe(2400);
});

test("a demonstration that is not there has no card", async ({ page }) => {
  await page.goto("#/share/P-002/999");
  await expect(page.locator('[data-share-ready="false"]')).toHaveCount(1);
});

test("lastro share writes one document, with the images an installed browser draws, and links in the titles", async () => {
  const out = JSON.parse(
    execFileSync(process.execPath, [CLI, "share", "P-002", "--dir", WORK_DIR], { encoding: "utf8", env: { ...process.env, LASTRO_CHROME: findBrowser() ?? chromium.executablePath(), LASTRO_UI_IDLE_MS: "3000", LASTRO_HUB_PORT: "1", LASTRO_REVIEW_URL: "https://pc.example.test" } }),
  );
  expect(out.note).toBeUndefined();
  expect(out).toMatchObject({ document: ".lastro/share/P-002/proposal.md", published: null, link: { onlyThisComputer: false } });
  const own = readFileSync(join(dirname(WORK_DIR), out.document), "utf8").split(/^### /m).find((s) => s.startsWith("[I-03 "))!;
  expect(own).toContain("](https://pc.example.test/#/proposals/P-002/features/F-003/I-03)");
  const drawn = [...own.matchAll(/^!\[.*\]\((I-03-[^)]+\.png)\)$/gm)].map((m) => `.lastro/share/P-002/${m[1]}`);
  expect(out.files).toEqual(expect.arrayContaining(drawn));
  expect(drawn).toHaveLength(6);
  for (const f of drawn) {
    const png = readFileSync(join(dirname(WORK_DIR), f));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16), "390 px wide, at two pixels each").toBe(780);
  }
});

test("an answer given in the chat shows on its intent and its decision with the exact phrase", async ({ page }) => {
  execFileSync(process.execPath, [CLI, "review", "P-002", "approve", "I-02", "--as", "dana", "--said", "aprovo a I-02, ficou claro", "--dir", WORK_DIR]);
  const ws = openWorkspace(WORK_DIR);
  const d = ws.proposal("P-002").decisions[0]!;
  execFileSync(process.execPath, [CLI, "review", "P-002", "answer", d.id, "0", "--as", "dana", "--said", `na ${d.id}, a primeira`, "--dir", WORK_DIR]);
  await page.goto("#/proposals/P-002/features/F-001/I-02");
  const answer = page.getByTestId("chat-answers").first();
  await expect(answer.getByTestId("chat-phrase")).toHaveText("aprovo a I-02, ficou claro");
  await expect(answer).toContainText("dana approved, from the chat");
  await page.goto("#/proposals/P-002/conversation");
  await expect(page.getByTestId("decision").getByTestId("chat-phrase")).toHaveText(`na ${d.id}, a primeira`);
});
