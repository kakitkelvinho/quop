import type { Page } from "@playwright/test";
import { expect, test } from "./checks";

const scriptsLoaded = (page: Page) => page.evaluate(() =>
  performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname).filter((path) => path.endsWith(".js")));

test("the Tabletop's page names every script the table needs, so none waits for another", async ({ page, request }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator(".builderCanvasHost canvas")).toBeVisible();
  const html = await (await request.get("builder/tabletop/")).text();
  expect((await scriptsLoaded(page)).filter((path) => !html.includes(path))).toEqual([]);
});

test("another page fetches the Tabletop's scripts only once a link to it is pointed at", async ({ page, request }) => {
  const html = await (await request.get("builder/tabletop/")).text();
  await page.goto("builder/");
  await page.waitForLoadState("networkidle");
  const own = await (await request.get("builder/")).text();
  const missing = async () => {
    const loaded = await scriptsLoaded(page);
    // noModule scripts are for browsers too old to run the page
    return [...html.matchAll(/<script src="([^"]+)" async/g)].map((match) => match[1]).filter((path) => !own.includes(path) && !loaded.includes(path));
  };
  expect((await missing()).length).toBeGreaterThan(0);
  await page.locator('.toolCard[href$="/builder/tabletop/"]').hover();
  await expect.poll(missing).toEqual([]);
});
