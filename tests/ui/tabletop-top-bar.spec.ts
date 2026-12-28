import type { Page } from "@playwright/test";

import { expect, test } from "./checks";

type Rect = { x: number; y: number; width: number; height: number };

const rect = async (page: Page, locator: ReturnType<Page["locator"]>) => (await locator.boundingBox()) as Rect;
const centreX = (box: Rect) => box.x + box.width / 2;

test("the search field sits alone at top centre and opens the search box", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  const search = page.getByRole("button", { name: "Search", exact: true });
  await expect(search).toBeVisible();
  await expect(search).toContainText("Search");
  const box = await rect(page, search);
  expect(Math.abs(centreX(box) - 1280 / 2)).toBeLessThan(2);
  expect(box.y).toBeLessThan(40);
  // the magnifier island at the top right is gone
  await expect(page.locator(".builderHud__topRight").getByRole("button", { name: /Search/ })).toHaveCount(0);
  await search.click();
  await expect(page.getByTestId("spotlight-input")).toBeFocused();
  await page.getByTestId("spotlight-input").press("Escape");
  await expect(page.getByTestId("spotlight")).toBeHidden();
  // Esc hides the box before the page has noted that it closed; the field goes with that note
  await expect(page.getByTestId("spotlight-input")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByTestId("spotlight-input")).toBeFocused();
});

test("undo and redo sit in the top-left row, after the +, and work", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  const row = page.locator(".builderHud__topLeft");
  const undo = row.getByRole("button", { name: /^Undo/ });
  const redo = row.getByRole("button", { name: /^Redo/ });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  const add = await rect(page, page.getByRole("button", { name: "Add", exact: true }));
  const undoBox = await rect(page, undo);
  expect(undoBox.x).toBeGreaterThan(add.x + add.width);
  expect(Math.abs(undoBox.y - add.y)).toBeLessThan(1);

  const parts = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").components?.length ?? 0);
  await expect.poll(parts).toBeGreaterThan(0);
  const before = await parts();
  await page.keyboard.press("/");
  await page.getByTestId("spotlight-input").fill("spectrometer");
  await page.getByTestId("spotlight-input").press("Enter");
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Delete (Delete)" }).click();
  await expect.poll(parts).toBe(before - 1);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect.poll(parts).toBe(before);
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect.poll(parts).toBe(before - 1);
});

test("no eye button is left: Show opens from its status strip under the search field", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show", exact: true })).toHaveCount(0);
  const strip = page.getByRole("button", { name: /^Show: / });
  await expect(strip).toHaveAccessibleName(/^Show: Grid holes (on|off) · Labels (on|off) · Posts/);
  const stripBox = await rect(page, strip);
  const searchBox = await rect(page, page.getByRole("button", { name: "Search", exact: true }));
  expect(stripBox.height).toBeGreaterThanOrEqual(24);
  expect(stripBox.y).toBeGreaterThanOrEqual(searchBox.y + searchBox.height - 1);
  expect(Math.abs(centreX(stripBox) - centreX(searchBox))).toBeLessThan(2);

  await strip.focus();
  await page.keyboard.press("Enter");
  const row = page.getByRole("toolbar", { name: "Show" });
  await expect(row).toBeVisible();
  await expect(strip).toBeHidden();
  const rowBox = await rect(page, row);
  expect(rowBox.y).toBeGreaterThan(searchBox.y + searchBox.height);
  expect(Math.abs(centreX(rowBox) - centreX(searchBox))).toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect(row).toBeHidden();
  await expect(strip).toBeFocused();

  await strip.click();
  await expect(row).toBeVisible();
});

test("the mode badge takes the strip's place while placing a part", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  const strip = page.getByRole("button", { name: /^Show: / });
  const badge = page.locator(".builderHud__center .builderModeBadge");
  await expect(strip).toBeVisible();
  await expect(badge).toHaveCount(0);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Part/ }).click();
  await page.getByRole("complementary", { name: "Parts" }).getByRole("button", { name: /Mirror/ }).first().click();
  await expect(badge).toBeVisible();
  await expect(badge).toContainText("Mirror");
  await expect(badge).toContainText("Esc");
  await expect(strip).toHaveCount(0);
  const searchBox = await rect(page, page.getByRole("button", { name: "Search", exact: true }));
  const badgeBox = await rect(page, badge);
  expect(badgeBox.y).toBeGreaterThanOrEqual(searchBox.y + searchBox.height - 1);
  await page.keyboard.press("Escape");
  await expect(badge).toHaveCount(0);
  await expect(strip).toBeVisible();
});

test("on a phone the top row holds QUOP, +, undo/redo, Share and ?, with search centred under it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  const search = page.getByRole("button", { name: "Search", exact: true });
  await expect(search.locator(".builderSearchField__text")).toBeHidden();
  const searchBox = await rect(page, search);
  expect(Math.abs(centreX(searchBox) - 375 / 2)).toBeLessThan(2);
  const left = await rect(page, page.locator(".builderHud__topLeft"));
  const right = await rect(page, page.locator(".builderHud__topRight"));
  expect(left.height).toBeLessThan(48);
  expect(left.x + left.width).toBeLessThan(right.x);
  expect(searchBox.y).toBeGreaterThan(left.y + left.height);
  await expect(page.getByRole("button", { name: /^Show: / })).toBeVisible();
});
