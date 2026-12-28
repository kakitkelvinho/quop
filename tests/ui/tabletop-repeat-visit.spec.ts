import type { Page } from "@playwright/test";
import { expect, test } from "./checks";

const PICTURE_KEY = "quop.builder.picture.v1";

async function openTable(page: Page) {
  await page.goto("builder/tabletop/");
  await expect(page.locator(".builderCallout .builderLabel[data-placement]").first()).toBeVisible();
}

const savedPicture = (page: Page) => page.evaluate((key) => localStorage.getItem(key), PICTURE_KEY);

/** Whether the page showed the picture before the live table took over. */
async function sawPicture(page: Page, open: () => Promise<unknown>) {
  await page.addInitScript(() => {
    const seen = { picture: false };
    (window as unknown as { seen: typeof seen }).seen = seen;
    new MutationObserver(() => {
      const picture = document.getElementById("builderOpeningPicture");
      if (picture && !picture.hidden) seen.picture = true;
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  });
  await open();
  await expect(page.locator(".builderCanvasHost canvas")).toBeVisible();
  await expect(page.locator("#builderOpeningPicture")).toBeHidden();
  return page.evaluate(() => (window as unknown as { seen: { picture: boolean } }).seen.picture);
}

/** As when the tab is put away: the page hears it is hidden, and is then shown again. */
const hideAndShow = (page: Page) => page.evaluate(() => {
  for (const state of ["hidden", "visible"]) {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }
});

test("a repeat visit starts with a picture of the table, and works offline", async ({ page, context }) => {
  test.setTimeout(60_000);
  await openTable(page);
  expect(await savedPicture(page)).toBeNull();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto("about:blank");
  await context.setOffline(true);
  expect(await sawPicture(page, () => page.goto("builder/tabletop/"))).toBe(true);
});

test("the picture is not shown where the live table will look different", async ({ page }) => {
  test.setTimeout(90_000);
  await openTable(page);
  await hideAndShow(page);
  expect(await savedPicture(page)).not.toBeNull();
  const saved = (await savedPicture(page))!;
  for (const change of [{ scene: "{}" }, { theme: "space" }, { mode: "other" }, { widthPx: 1 }]) {
    await page.evaluate(({ key, saved, change }) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(saved), ...change })), { key: PICTURE_KEY, saved, change });
    // the page being left would save a fresh one
    await page.evaluate(() => window.addEventListener("visibilitychange", (event) => event.stopImmediatePropagation(), true));
    expect(await sawPicture(page, () => page.reload()), JSON.stringify(change)).toBe(false);
  }
});

test("the picture is of the view the table opens with, and taking it leaves the view alone", async ({ page }) => {
  test.setTimeout(90_000);
  await openTable(page);
  await hideAndShow(page);
  const opening = (await savedPicture(page))!;
  await page.getByRole("button", { name: "Got it", exact: true }).click();

  const canvas = (await page.locator(".builderCanvasHost canvas").boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.4);
  await page.mouse.wheel(0, -300);
  const feet = () => page.locator(".builderCallout").evaluateAll((callouts) => callouts.map((callout) => {
    const { left, top } = callout.getBoundingClientRect();
    return [Math.round(left), Math.round(top)];
  }));
  let before = await feet();
  await expect.poll(async () => { const last = before; before = await feet(); return JSON.stringify(last) === JSON.stringify(before); }, { intervals: [500] }).toBe(true);

  await page.evaluate((key) => localStorage.removeItem(key), PICTURE_KEY);
  await hideAndShow(page);
  expect(await feet()).toEqual(before);
  const difference = await page.evaluate(async ([a, b]) => {
    const pixels = async (saved: string) => {
      const image = new Image();
      image.src = JSON.parse(saved).image;
      await image.decode();
      const small = document.createElement("canvas");
      small.width = 320; small.height = 200;
      const context = small.getContext("2d")!;
      context.drawImage(image, 0, 0, 320, 200);
      return context.getImageData(0, 0, 320, 200).data;
    };
    const [first, second] = [await pixels(a), await pixels(b)];
    return first.reduce((sum, value, index) => sum + Math.abs(value - second[index]), 0) / first.length;
  }, [opening, (await savedPicture(page))!]);
  expect(difference, "mean difference per colour value, of 255").toBeLessThan(1);
});

test("a new release shows on the visit after the first, and at once for a shared setup", async ({ page }) => {
  test.setTimeout(60_000);
  await openTable(page);
  const saveOldPage = () => page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const cache = await caches.open((await caches.keys())[0]);
    await cache.put(new URL(".", location.href).href, new Response("<!doctype html><title>Old</title>", { headers: { "content-type": "text/html" } }));
  });
  await saveOldPage();
  await page.goto("about:blank");
  await page.goto("builder/tabletop/#s=broken");
  await expect(page).toHaveTitle(/Tabletop/);
  await page.goto("about:blank");
  await page.goto("builder/tabletop/");
  await expect(page).toHaveTitle("Old");
  await expect(async () => {
    await page.goto("about:blank");
    await page.goto("builder/tabletop/");
    await expect(page).toHaveTitle(/Tabletop/, { timeout: 500 });
  }).toPass();
});
