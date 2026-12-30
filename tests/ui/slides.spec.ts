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

/** A right-button drag over the table, which turns it. */
async function turn(page: Page) {
  const stage = (await page.locator("canvas").boundingBox())!;
  await page.mouse.move(stage.x + stage.width * 0.8, stage.y + stage.height * 0.8);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(stage.x + stage.width * 0.7, stage.y + stage.height * 0.8, { steps: 4 });
  await page.mouse.up({ button: "right" });
}
const savedViews = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides ?? []).map((slide: { view: { positionMm: number[] } }) => slide.view.positionMm.map(Math.round).join()) as string[]);

test("Slides: a turned view stays with its slide through typing and going to other slides, and is undone", async ({ page }) => {
  await makeTalk(page);
  await expect.poll(async () => (await savedViews(page)).length).toBe(2);
  const before = await savedViews(page);
  await turn(page);
  // pressed while the view may still be gliding
  await press(page, "Add text");
  await page.keyboard.type("Seen from the side");
  await page.keyboard.press("Escape");
  await press(page, "Slide 2");
  await expect.poll(async () => (await savedViews(page))[1]).not.toBe(before[1]);
  const turned = await savedViews(page);
  expect(turned[0]).toBe(before[0]);

  await press(page, "Slide 1");
  await press(page, "Slide 2");
  await expect(texts(page)).toHaveText(["Seen from the side"]);
  await page.waitForTimeout(1000);
  expect(await savedViews(page)).toEqual(turned);

  await press(page, "Undo");
  await expect(texts(page)).toHaveCount(0);
  await press(page, "Undo");
  await expect.poll(() => savedViews(page)).toEqual(before);
});

test("Slides: a press on the table ends typing, keeps the words and leaves the view", async ({ page }) => {
  await makeTalk(page);
  await expect.poll(async () => (await savedViews(page)).length).toBe(2);
  const before = await savedViews(page);
  await press(page, "Add text");
  await page.keyboard.type("Kept");
  const stage = (await page.locator("canvas").boundingBox())!;
  await page.mouse.click(stage.x + stage.width * 0.8, stage.y + stage.height * 0.8);
  await expect(texts(page)).toHaveText(["Kept"]);
  await expect(page.locator(".is-editing")).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await savedViews(page)).toEqual(before);
});

test("Slides: a second text is added straight after typing the first", async ({ page }) => {
  await page.goto("builder/slides/");
  await press(page, "Add slide");
  await press(page, "Add text");
  await page.keyboard.type("One");
  await press(page, "Add text");
  await page.keyboard.type("Two");
  await page.keyboard.press("Escape");
  await expect(texts(page)).toHaveText(["One", "Two"]);
  const [one, two] = [(await texts(page).nth(0).boundingBox())!, (await texts(page).nth(1).boundingBox())!];
  expect(two.y).toBeGreaterThan(one.y + one.height);
});

test("Slides: a text is resized by its corner and wrapped by its side, from its top left", async ({ page }) => {
  await makeTalk(page);
  await press(page, "Slide 1");
  const second = texts(page).nth(1);
  await second.click();
  const fontPx = () => second.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  const pull = async (handle: string, dx: number, dy: number) => {
    const box = (await page.locator(handle).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 4 });
    await page.mouse.up();
  };
  // away from the bottom, where it has room to grow
  const start = (await second.boundingBox())!;
  await page.mouse.move(start.x + 10, start.y + 10);
  await page.mouse.down();
  await page.mouse.move(start.x + 60, start.y - 190, { steps: 4 });
  await page.mouse.up();

  const before = (await second.boundingBox())!;
  const font = await fontPx();
  await pull(".slideText__handle.is-corner", before.width, before.height);
  const grown = (await second.boundingBox())!;
  expect((await fontPx()) / font).toBeCloseTo(2, 1);
  expect(grown.width / before.width).toBeCloseTo(2, 1);
  expect(Math.hypot(grown.x - before.x, grown.y - before.y)).toBeLessThan(1);

  await pull(".slideText__handle.is-edge", -grown.width * 0.4, 0);
  const wrapped = (await second.boundingBox())!;
  expect(wrapped.width / grown.width).toBeCloseTo(0.6, 1);
  expect(wrapped.height).toBeGreaterThan(grown.height * 1.8);
  expect(Math.hypot(wrapped.x - grown.x, wrapped.y - grown.y)).toBeLessThan(1);

  await press(page, "Undo");
  await press(page, "Undo");
  expect(await fontPx()).toBeCloseTo(font, 1);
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
