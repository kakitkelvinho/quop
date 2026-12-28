import { expect, test } from "./checks";
import type { Page } from "@playwright/test";

test("AI brief opens on the right side of the table", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Help" }).click();
  await page.getByRole("menuitem", { name: /AI brief/ }).click();
  const brief = page.locator('[data-panel="brief"]');
  await expect(brief).toBeVisible();
  const box = await brief.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x + box!.width / 2).toBeGreaterThan(640);
});

test("replacing from a file updates the table immediately", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const json = page.getByRole("textbox", { name: "The setup, as JSON" });
  const original = JSON.parse(await json.inputValue());
  expect(original.components.length).toBeGreaterThan(0);
  const replacement = { ...original, components: [], beams: [], connections: [] };
  await page.locator('input[type="file"]').setInputFiles({
    name: "empty.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(replacement)),
  });
  await page.getByRole("button", { name: "Replace the table" }).click();
  await expect(page.locator("#builder-json-check")).toContainText("Live: 0 parts");
  await expect.poll(async () => JSON.parse(await json.inputValue()).components.length).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => JSON.parse(await json.inputValue()).components.length).toBe(original.components.length);
});

type Rect = { x: number; y: number; width: number; height: number };

/** QUOP's island and the first box of the column it opens, after a click. */
async function openQuop(page: Page) {
  const trigger = page.getByRole("button", { name: "QUOP", exact: true });
  await trigger.click();
  const column = page.locator(".builderHud__topLeft .fanBoxes");
  await expect(column).toBeVisible();
  const island = (await trigger.locator("xpath=ancestor::*[contains(@class, 'builderIsland')][1]").boundingBox()) as Rect;
  const first = (await column.locator(".fanBoxes__island").first().boundingBox()) as Rect;
  return { island, first, column };
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 375, height: 740 },
]) {
  test(`QUOP's menu drops down under its button, with the + beside it on one row, at ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("builder/tabletop/");
    const quop = (await page.getByRole("button", { name: "QUOP", exact: true }).boundingBox()) as Rect;
    const add = (await page.getByRole("button", { name: "Add", exact: true }).boundingBox()) as Rect;
    expect(Math.abs(add.y - quop.y)).toBeLessThan(1);
    expect(add.x).toBeGreaterThan(quop.x + quop.width);

    const search = (await page.getByRole("button", { name: "Search", exact: true }).boundingBox()) as Rect;
    expect(add.x + add.width <= search.x || add.y + add.height <= search.y).toBe(true);

    const { island, first } = await openQuop(page);
    expect(first.y).toBeGreaterThan(island.y + island.height);
    expect(Math.abs(first.x - island.x)).toBeLessThanOrEqual(3);
    // Down walks away from a top trigger
    const items = page.getByRole("menuitem");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".fanBoxes")).toHaveCount(0);
  });
}

test("the parts panel opens under the top-left row, and QUOP's menu draws over it", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await expect(parts).toBeVisible();
  const panel = (await parts.boundingBox()) as Rect;
  const row = (await page.locator(".builderHud__topLeft").boundingBox()) as Rect;
  expect(panel.y).toBeGreaterThan(row.y + row.height);
  expect(panel.y - (row.y + row.height)).toBeLessThan(16);

  const { first } = await openQuop(page);
  const onTop = await page.evaluate(
    ([x, y]) => !!document.elementFromPoint(x, y)?.closest(".fanBoxes"),
    [first.x + first.width / 2, first.y + first.height / 2],
  );
  expect(onTop).toBe(true);
});

test("in a narrow window the parts panel opens under the search row", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await expect(parts).toBeVisible();
  const search = (await page.getByRole("button", { name: "Search", exact: true }).boundingBox()) as Rect;
  const panel = (await parts.boundingBox()) as Rect;
  expect(panel.y).toBeGreaterThanOrEqual(search.y + search.height);
  await page.keyboard.press("Escape");
  await expect(parts).toHaveCount(0);
});
