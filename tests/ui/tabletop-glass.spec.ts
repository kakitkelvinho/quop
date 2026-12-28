import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./checks";

const GRAPHICS_KEY = "quop-builder-graphics";

// enough to tell a lit edge from an unlit one without colour
const CONTRAST = 2.5;

const open = async (page: Page) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
};

/** The blur on a button's own plate, or on the layer behind it when it sits in an island. */
const blurOf = (plate: Locator, layer?: "::before") =>
  plate.evaluate((element, pseudo) => getComputedStyle(element, pseudo).backdropFilter, layer);

test("each button is a square of its own, with the table between them", async ({ page }) => {
  await open(page);
  const names = ["Add", "Undo (⌘Z)", "Redo (⇧⌘Z)"];
  const boxes = [];
  for (const name of names) boxes.push((await page.getByRole("button", { name, exact: true }).boundingBox())!);
  const [, undo, redo] = boxes;
  expect(redo.x).toBeGreaterThan(undo.x + undo.width + 4);
  const between = await page.evaluate(
    ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)!.closest(".builderIsland") ?? document.body).backgroundColor,
    { x: (undo.x + undo.width + redo.x) / 2, y: undo.y + undo.height / 2 },
  );
  expect(between).toBe("rgba(0, 0, 0, 0)");
  const status = page.getByRole("toolbar", { name: "Tabletop status" });
  await expect(status).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // a drag that starts between the squares moves the table
  await expect(status).toHaveCSS("pointer-events", "none");
});

test("the buttons are glass, and the panels are not", async ({ page }) => {
  await open(page);
  expect(await blurOf(page.getByRole("button", { name: "Undo (⌘Z)" }))).toContain("blur");
  expect(await blurOf(page.locator(".builderHud__add"), "::before")).toContain("blur");
  expect(await blurOf(page.locator(".builderLightList__panel").first())).toBe("none");
});

test("light graphics and Blueprint draw the same squares without the blur", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "light"), GRAPHICS_KEY);
  await open(page);
  const undo = page.getByRole("button", { name: "Undo (⌘Z)" });
  await expect.poll(() => blurOf(undo)).toBe("none");
  await page.addInitScript((key) => {
    localStorage.setItem(key, "full");
    localStorage.setItem("site-theme", "blueprint");
  }, GRAPHICS_KEY);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "blueprint");
  await expect.poll(() => blurOf(undo)).toBe("none");
});

/** How far the lamp behind a plate is lit: by a press, and by being on. */
const lampOf = (plate: Locator, layer?: "::before") =>
  plate.evaluate((element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    return { press: Number(style.getPropertyValue("--lamp-press")), on: Number(style.getPropertyValue("--lamp-on")) };
  }, layer);

test("a press lights the lamp behind that button only, and it goes out on release", async ({ page }) => {
  await open(page);
  const add = page.locator(".builderHud__add");
  const share = page.locator(".builderHud__topRight > :has(> .builderShare)");
  const [beams, frames, groups] = await page.locator(".builderRail__slot").all();
  const keys = page.locator(".builderStatusBar__theme").first();
  const cases = [[add, "::before"], [share, "::before"], [frames, undefined], [keys, undefined]] as const;
  for (const [plate, layer] of cases) {
    await plate.hover();
    await page.mouse.down();
    await expect.poll(async () => (await lampOf(plate, layer)).press).toBe(1);
    for (const other of [beams, groups]) expect((await lampOf(other)).press).toBe(0);
    // let go on the empty table, so that nothing opens
    await page.mouse.move(640, 200);
    await page.mouse.up();
    await expect.poll(async () => (await lampOf(plate, layer)).press).toBe(0);
  }
});

for (const theme of ["station", "space", "blueprint"]) {
  test(`a button that is on differs from one at rest in lightness, in ${theme}`, async ({ page }) => {
    await page.addInitScript((name) => localStorage.setItem("site-theme", name), theme);
    await open(page);
    const [beams, frames] = await page.locator(".builderRail__slot").all();
    await expect.poll(() => lampOf(beams)).toEqual({ press: 0, on: 1 });
    expect(await lampOf(frames)).toEqual({ press: 0, on: 0 });
    await page.mouse.move(640, 200);
    // a row of pixels across the plate's left edge, whose line can fall between two of them
    const edge = async (plate: Locator) => {
      const box = (await plate.boundingBox())!;
      const shot = await page.screenshot({ clip: { x: Math.floor(box.x) - 1, y: Math.floor(box.y + box.height / 2), width: 5, height: 1 } });
      return page.evaluate(async (base64) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
        const context = new OffscreenCanvas(5, 1).getContext("2d")!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, 5, 1);
        return [0, 1, 2, 3, 4].map((pixel) => {
          const [r, g, b] = [...data.slice(pixel * 4, pixel * 4 + 3)].map((value) => (value / 255) ** 2.2);
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        });
      }, shot.toString("base64"));
    };
    const [on, rest] = [await edge(beams), await edge(frames)];
    const contrasts = on.map((lit, pixel) => (Math.max(lit, rest[pixel]) + 0.05) / (Math.min(lit, rest[pixel]) + 0.05));
    expect(Math.max(...contrasts)).toBeGreaterThan(CONTRAST);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("no part's name rests under the buttons at the foot", async ({ page }) => {
    // a part low on the screen, whose name would otherwise hang below it
    await page.addInitScript(() => {
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
        version: 23,
        components: [
          { id: "far", type: "lens", label: "Far", position: [0, 100, -700], orientation: [0, 0, 0, 1] },
          { id: "near", type: "lens", label: "Near", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
        ],
        beams: [], connections: [], frames: [], groups: [],
      }));
    });
    await open(page);
    const bar = page.getByRole("complementary", { name: "Controls" });
    const label = page.locator(".builderLabel").filter({ hasText: /^Near$/ });
    await expect(label).toBeVisible();
    const before = (await label.boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, fingers: { x: number; y: number }[]) =>
      cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: fingers.map((finger, id) => ({ ...finger, id })) });
    // pan with two fingers until the name would lie in the bar
    const byPx = barBox.y + barBox.height / 2 - (before.y + before.height / 2);
    await touch("touchStart", [{ x: 60, y: 90 }, { x: 330, y: 90 }]);
    for (let step = 1; step <= 10; step++) await touch("touchMove", [{ x: 60, y: 90 + (byPx * step) / 10 }, { x: 330, y: 90 + (byPx * step) / 10 }]);
    await touch("touchEnd", []);
    await expect.poll(async () => {
      const box = await label.boundingBox();
      return !box || box.y + box.height <= barBox.y + 1 ? "clear" : "under the bar";
    }).toBe("clear");
    expect((await label.boundingBox())!.y).toBeGreaterThan(before.y);
  });
});
