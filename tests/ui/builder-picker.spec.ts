import { expect, test } from "./checks";

test("Builder lets you pick between its tools", async ({ page }) => {
  await page.goto("builder/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Builder");
  const tools = page.locator(".toolGrid").getByRole("link");
  await expect(tools).toHaveCount(3);
  await expect(tools.nth(0)).toContainText("Tabletop");
  await expect(tools.nth(1)).toContainText("Thin Film");
  await expect(tools.nth(2)).toContainText("Supercontinuum");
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

test("Supercontinuum: the default pulse runs and reports the Stokes band's power", async ({ page }) => {
  await page.goto("builder/supercontinuum/");
  const stokes = page.locator(".scTool__bands .readout").first();
  await expect(stokes).toContainText("881–930 nm");
  // the first propagation takes a few seconds in the worker
  await expect(stokes.locator(".readout__value")).toHaveText(/^\d+\.\d mW$/, { timeout: 60_000 });
  await expect(page.locator(".scChart path.is-output")).toHaveCount(1);
});
