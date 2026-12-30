import { expect, test } from "./checks";

test("Builder lets you pick between its tools", async ({ page }) => {
  await page.goto("builder/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Builder");
  const tools = page.locator(".toolGrid").getByRole("link");
  await expect(tools).toHaveCount(3);
  await expect(tools.nth(0)).toContainText("Tabletop");
  await expect(tools.nth(1)).toContainText("Thin Film");
  await expect(tools.nth(2)).toContainText("Slides");
});

test("the header's builder link opens the picker", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "builder" }).click();
  await expect(page).toHaveURL(/builder\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Builder");
});

test("Thin Film: a click on the sample opens its layers, a click on empty space closes them", async ({ page }) => {
  await page.goto("builder/thinfilm/");
  await expect(page.locator("canvas")).toBeVisible();
  const layers = page.getByRole("complementary", { name: "Layers" });
  // the camera fits the sample once the canvas has its size, so the click retries until it lands
  await expect(async () => {
    await page.mouse.click(640, 430);
    await expect(layers).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.mouse.click(120, 300);
  await expect(layers).toBeHidden();
});
