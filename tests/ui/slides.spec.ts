import type { Page } from "@playwright/test";

import { expect, test } from "./checks";

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const texts = (page: Page) => page.locator(".slideStage .slideText");

/** Two slides on the example setup, the first with a title and a second text. */
async function makeTalk(page: Page) {
  await page.goto("builder/slides/");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Present" })).toBeDisabled();
  await press(page, "Add slide");
  await press(page, "Add text");
  await page.keyboard.type("One laser goes");
  await page.keyboard.press("Escape");
  await press(page, "Slide 1");
  await press(page, "Add text");
  await page.keyboard.type("two ways");
  await page.keyboard.press("Escape");
  await press(page, "Slide 1");
  await press(page, "Add slide");
}

test("Slides: a text is typed on the slide, dragged into line with the title, and undone", async ({ page }) => {
  await makeTalk(page);
  await press(page, "Slide 1");
  await expect(texts(page)).toHaveText(["One laser goes", "two ways"]);

  const title = (await texts(page).nth(0).boundingBox())!;
  const second = texts(page).nth(1);
  const before = (await second.boundingBox())!;
  await page.mouse.move(before.x + 10, before.y + 10);
  await page.mouse.down();
  await page.mouse.move(before.x + 200, before.y - 60, { steps: 4 });
  await expect(page.locator(".slideGuide")).toHaveCount(0);
  await page.mouse.move(before.x + 14, before.y - 60, { steps: 4 });
  await expect(page.locator(".slideGuide.is-x")).toBeVisible();
  await page.mouse.up();
  const after = (await second.boundingBox())!;
  expect(Math.abs(after.x - title.x)).toBeLessThan(1);
  expect(after.y).toBeLessThan(before.y - 50);

  // each slide's thumbnail shows its view
  for (const slide of [0, 1]) await expect(page.locator(".slidesThumb__picture").nth(slide)).toHaveCSS("background-image", /data:image/);

  await press(page, "Undo");
  expect(Math.abs((await second.boundingBox())!.y - before.y)).toBeLessThan(1);

  // a second press types in it, and a text left without words goes
  await second.click();
  await second.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await expect(texts(page)).toHaveText(["One laser goes"]);
});

test("Slides: turning the table changes a slide only once the view is kept", async ({ page }) => {
  await makeTalk(page);
  const keep = page.getByRole("button", { name: "Keep view" });
  await expect(keep).toBeDisabled();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides?.[1]?.view.positionMm);
  await expect.poll(saved).toBeTruthy();
  const before = await saved();
  const stage = (await page.locator("canvas").boundingBox())!;
  await page.mouse.move(stage.x + stage.width * 0.8, stage.y + stage.height * 0.8);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.8, { steps: 4 });
  await page.mouse.up({ button: "right" });
  await expect(keep).toBeEnabled();
  expect(await saved()).toEqual(before);
  await keep.click();
  await expect(keep).toBeDisabled();
  await expect.poll(saved).not.toEqual(before);
});

test("Slides: a talk is presented with the arrow keys, and its ring is whole on the last slide", async ({ page }) => {
  await makeTalk(page);
  await press(page, "Slide 1");
  await press(page, "Present");
  const ring = page.locator(".slideRing");
  const left = () => page.locator(".slideRing__done").getAttribute("stroke-dashoffset");
  await expect(ring).toHaveAccessibleName("Slide 1 of 2");
  expect(Number(await left())).toBe(0.5);
  await expect(page.getByRole("button", { name: "Add slide" })).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(ring).toHaveAccessibleName("Slide 2 of 2");
  expect(Number(await left())).toBe(0);
  await page.keyboard.press("ArrowRight");
  await expect(ring).toHaveAccessibleName("Slide 2 of 2");
  await page.keyboard.press("PageUp");
  await expect(texts(page)).toHaveText(["One laser goes", "two ways"]);
  await page.mouse.move(600, 400);
  await press(page, "Stop presenting");
  await expect(page.getByRole("button", { name: "Add slide" })).toBeVisible();
});

test("Slides: a link opens the talk on a phone, which keeps its own setup", async ({ page, browser }) => {
  await makeTalk(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } } });
  });
  await press(page, "Share");
  await page.getByRole("menuitem", { name: "Copy link" }).click();
  const link = await page.evaluate(() => (window as unknown as { copied: string }).copied);

  const phone = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const visitor = await phone.newPage();
  const own = JSON.stringify({ version: 33, components: [{ id: "lens-1", type: "lens", position: [0, 100, 0] }], beams: [], connections: [], frames: [], groups: [] });
  await visitor.addInitScript((setup) => {
    if (!localStorage.getItem("quop.builder.scene.v1")) localStorage.setItem("quop.builder.scene.v1", setup);
  }, own);
  await visitor.goto(link);
  const ring = visitor.locator(".slideRing");
  await expect(ring).toHaveAccessibleName("Slide 1 of 2");
  await visitor.touchscreen.tap(370, 400);
  await expect(ring).toHaveAccessibleName("Slide 2 of 2");
  await visitor.touchscreen.tap(20, 400);
  await expect(ring).toHaveAccessibleName("Slide 1 of 2");
  const stop = visitor.getByRole("button", { name: "Stop presenting" });
  const { x, y, width, height } = (await stop.boundingBox())!;
  // the buttons leave again after a rest, which a slow machine can outlast, so press again as a person would
  await expect(async () => {
    if (await stop.count()) {
      await visitor.touchscreen.tap(195, 400);
      await visitor.touchscreen.tap(x + width / 2, y + height / 2);
    }
    await expect(stop).toHaveCount(0, { timeout: 2000 });
  }).toPass();
  await visitor.getByRole("button", { name: "Keep mine" }).tap();
  const kept = await visitor.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")!));
  expect(kept.components.map(({ id }: { id: string }) => id)).toEqual(["lens-1"]);
  expect(kept.slides).toBeUndefined();
  await phone.close();
});

test("Slides: the Tabletop keeps the slides, and a part it takes away leaves them", async ({ page }) => {
  await makeTalk(page);
  await page.getByRole("link", { name: "Tabletop" }).click();
  // Slides stays on screen, names and all, until the Tabletop is ready
  await expect(page.getByRole("toolbar", { name: "Tabletop status" })).toBeVisible();
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  const names = await page.locator(".builderLabel").count();
  await page.locator(".builderLabel", { hasText: "Laser" }).click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".builderLabel")).toHaveCount(names - 1);
  await page.goto("builder/slides/");
  await expect(page.getByRole("button", { name: "Slide 2", exact: true })).toBeVisible();
  await expect(texts(page)).toHaveText(["One laser goes", "two ways"]);
  await expect(page.locator(".builderLabel")).toHaveCount(names - 1);
});

test("Slides: a slide added just before leaving for the Tabletop is kept", async ({ page }) => {
  await makeTalk(page);
  // sooner than the autosave, and with nothing drawn in between
  await page.evaluate(() => {
    const press = (selector: string, words: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(words))!.click();
    press("button", "Add slide");
    press("a", "Tabletop");
  });
  await expect(page).toHaveURL(/tabletop\/$/);
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  await page.goto("builder/slides/");
  await expect(page.getByRole("button", { name: "Slide 3", exact: true })).toBeVisible();
});

test("Slides: a tab beside the Tabletop's shows what is changed there", async ({ page, context }) => {
  await makeTalk(page);
  const tabletop = await context.newPage();
  await tabletop.goto("builder/tabletop/");
  await expect(tabletop.locator(".builderLabel").first()).toBeVisible();
  const names = await tabletop.locator(".builderLabel").count();
  await tabletop.locator(".builderLabel", { hasText: "Laser" }).click();
  await tabletop.keyboard.press("Delete");
  await expect(tabletop.locator(".builderLabel")).toHaveCount(names - 1);
  await expect(page.locator(".builderLabel")).toHaveCount(names - 1);
  await expect(page.getByRole("button", { name: "Slide 2", exact: true })).toBeVisible();
});
