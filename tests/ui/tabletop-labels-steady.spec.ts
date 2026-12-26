import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./checks";

const setup = JSON.parse(readFileSync("tests/ui/fixtures/crowded-bench.json", "utf8"));

// bare table below the bench: a press on a name would drag the name, not the view
const EMPTY_SPOT = { x: 700, y: 820 };

async function openCrowdedBench(page: Page) {
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "space");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.builderLabel.is-callout[data-placement="auto"]')).toHaveCount(setup.components.length);
}

/** Each name's near corner from its part's foot, px, for the names shown. */
const labelOffsets = (page: Page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll<HTMLElement>(".builderCallout")].filter((callout) => callout.style.visibility === "visible").map((callout) => {
    const foot = callout.getBoundingClientRect();
    const label = callout.querySelector(".builderLabel")!.getBoundingClientRect();
    const x = (callout.dataset.corner === "right" ? label.right : label.left) - foot.left;
    return [callout.textContent!.trim(), { x, y: label.top - foot.top }];
  })));

type Offsets = Awaited<ReturnType<typeof labelOffsets>>;
const settledOffsets = async (page: Page) => {
  let last: Offsets = {};
  await expect.poll(async () => {
    const next = await labelOffsets(page);
    const still = JSON.stringify(next) === JSON.stringify(last);
    last = next;
    return still && Object.keys(next).length > 0;
  }, { intervals: [400] }).toBe(true);
  return last;
};

/** Names that moved against their part by more than a few pixels, once the zoom's own growth is taken out. */
const jumps = (before: Offsets, after: Offsets) => Object.keys(before).filter((name) => {
  const a = before[name], b = after[name];
  if (!b) return true;
  const growth = Math.hypot(b.x, b.y) / (Math.hypot(a.x, a.y) || 1);
  return Math.hypot(b.x - a.x * growth, b.y - a.y * growth) > 3;
});

// each from a fresh view, as one gliding to a stop takes long on the software renderer
for (const [movement, step] of [["pans", { x: -8, y: -6 }], ["turns", { x: 8, y: 0 }]] as const) {
  test(`names keep their place beside their parts while the view ${movement}`, async ({ page }) => {
    test.setTimeout(90_000);
    await openCrowdedBench(page);
    const canvas = (await page.locator(".builderCanvasHost canvas").boundingBox())!;
    const start = { x: canvas.x + EMPTY_SPOT.x, y: canvas.y + EMPTY_SPOT.y };
    const before = await settledOffsets(page);
    const footAt = () => page.locator(".builderCallout").first().evaluate((callout) => callout.getBoundingClientRect().left);
    const footBefore = await footAt();
    await page.mouse.move(start.x, start.y);
    if (movement === "turns") await page.keyboard.down("Shift");
    await page.mouse.down();
    const jumped: string[] = [];
    for (let count = 1; count <= 12; count++) {
      await page.mouse.move(start.x + step.x * count, start.y + step.y * count);
      jumped.push(...jumps(before, await labelOffsets(page)));
    }
    expect(Math.abs(await footAt() - footBefore), "the view moved").toBeGreaterThan(20);
    expect(jumped).toEqual([]);
  });
}

test("names keep their place beside their parts while the view zooms", async ({ page }) => {
  test.setTimeout(90_000);
  await openCrowdedBench(page);
  const canvas = (await page.locator(".builderCanvasHost canvas").boundingBox())!;
  const zooming = await settledOffsets(page);
  // turned in the page, a notch each frame, as a round trip to the test for each would leave the view still in between
  const during = await page.evaluate(async ({ x, y }) => {
    const canvas = document.querySelector(".builderCanvasHost canvas")!;
    const frames: string[][] = [];
    for (let step = 0; step < 6; step++) {
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -60, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      frames.push([...document.querySelectorAll<HTMLElement>(".builderCallout")].map((callout) => {
        const foot = callout.getBoundingClientRect(), label = callout.querySelector(".builderLabel")!.getBoundingClientRect();
        return JSON.stringify([callout.textContent!.trim(), { x: (callout.dataset.corner === "right" ? label.right : label.left) - foot.left, y: label.top - foot.top }]);
      }));
    }
    return frames;
  }, { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 });
  const zoomed = during.flatMap((frame) => jumps(zooming, Object.fromEntries(frame.map((entry) => JSON.parse(entry)))));
  expect(zoomed).toEqual([]);
});

test("a PNG saved in the middle of a pan has every name in the picture", async ({ page }) => {
  test.setTimeout(90_000);
  await openCrowdedBench(page);
  await settledOffsets(page);
  const cutOff = () => page.evaluate(() => {
    const view = document.querySelector(".builderCanvasHost canvas")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(".builderCallout")].filter((callout) => {
      const foot = callout.getBoundingClientRect(), label = callout.querySelector(".builderLabel")!.getBoundingClientRect();
      const footShown = foot.left > view.left && foot.left < view.right && foot.top > view.top && foot.top < view.bottom;
      return footShown && (callout.style.visibility !== "visible" || label.top < view.top || label.left < view.left || label.right > view.right || label.bottom > view.bottom);
    }).map((callout) => callout.textContent);
  });
  const canvas = (await page.locator(".builderCanvasHost canvas").boundingBox())!;
  await page.mouse.move(canvas.x + EMPTY_SPOT.x, canvas.y + EMPTY_SPOT.y);
  await page.mouse.down();
  await page.mouse.move(canvas.x + EMPTY_SPOT.x, canvas.y + EMPTY_SPOT.y - 170, { steps: 4 });
  await expect.poll(async () => (await cutOff()).length, { message: "the pan carries some names off the top" }).toBeGreaterThan(0);

  // pressed from script, as the mouse is still holding the view
  await page.getByRole("button", { name: "QUOP", exact: true }).evaluate((button: HTMLElement) => button.click());
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^\.png/ }).evaluate((item: HTMLElement) => item.click());
  await download;
  expect(await cutOff()).toEqual([]);
});
