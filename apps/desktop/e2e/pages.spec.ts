import { expect, test, type Page } from "@playwright/test";

// The pages the app shows while there is no review server to show (ui/main.tsx), with Tauri's side played here.
type Played = { calls: string[]; say: (page: object) => void; __TAURI_INTERNALS__: object; __TAURI_EVENT_PLUGIN_INTERNALS__: object };

async function open(page: Page, first: object) {
  await page.addInitScript((first) => {
    const w = window as unknown as Played;
    const heard: ((e: object) => void)[] = [];
    w.calls = [];
    w.say = (payload) => heard.forEach((f) => f({ event: "page", id: 1, payload }));
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
    w.__TAURI_INTERNALS__ = {
      transformCallback: (f: (e: object) => void) => heard.push(f) - 1,
      invoke: async (command: string) => {
        if (!command.startsWith("plugin:")) w.calls.push(command);
        return command === "page" ? first : 1;
      },
    };
  }, first);
  await page.goto("/");
}
const calls = (page: Page) => page.evaluate(() => (window as unknown as Played).calls.filter((c) => c !== "page"));

test.describe("in Portuguese", () => {
  test.use({ locale: "pt-BR" });

  test("a busy port says by whom and offers to try again", async ({ page }) => {
    await open(page, { page: "busy", port: 5170, by: "other-repository", repository: "C:\\projetos\\loja" });
    await expect(page.getByRole("heading", { name: "A porta 5170 está ocupada" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("C:\\projetos\\loja");
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await page.getByRole("button", { name: "Trocar repositório" }).click();
    expect(await calls(page)).toEqual(["retry", "choose"]);
  });

  test("the first time, it asks for the repository's folder", async ({ page }) => {
    await open(page, { page: "choose" });
    await expect(page.getByRole("heading", { name: "Escolha o repositório" })).toBeVisible();
    await page.getByRole("button", { name: "Escolher pasta" }).click();
    expect(await calls(page)).toEqual(["choose"]);
  });

  test("a refused folder says why", async ({ page }) => {
    await open(page, { page: "choose" });
    await expect(page.getByRole("button", { name: "Escolher pasta" })).toBeVisible();
    await page.evaluate(() => (window as unknown as Played).say({ page: "choose", refused: "C:\\Downloads não é um repositório git." }));
    await expect(page.getByRole("alert")).toHaveText("C:\\Downloads não é um repositório git.");
    await expect(page.getByRole("button", { name: "Escolher outra pasta" })).toBeVisible();
  });
});

test("in any other language the pages are in English", async ({ page }) => {
  await open(page, { page: "busy", port: 5170, by: "other-program", repository: "" });
  await expect(page.getByRole("status")).toHaveText("Another program is using it.");
  await page.evaluate(() => (window as unknown as Played).say({ page: "failed", why: "no workspace" }));
  await expect(page.getByRole("heading", { name: "The review server did not start" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("no workspace");
});

for (const width of [320, 800]) {
  test(`nothing overflows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await open(page, { page: "busy", port: 5170, by: "other-repository", repository: `C:\\${"projects\\".repeat(20)}shop` });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
