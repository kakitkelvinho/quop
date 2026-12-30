import { expect, test } from "./checks";

test("Space sets panel titles in Gillius", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.evaluate(() => localStorage.setItem("site-theme", "space"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");
  await expect(page.locator(".builderLightList__panel .builderPanelBar__title")).toHaveCSS("font-family", /gillius/i);
});

test("Space draws part labels as acrylic slides in Gillius", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.evaluate(() => localStorage.setItem("site-theme", "space"));
  await page.reload();
  const label = page.locator(".builderLabel").first();
  await expect(label).toHaveCSS("font-family", /gillius/i);
  // labels float over the WebGL canvas: a filter on each re-runs every frame
  await expect(label).toHaveCSS("backdrop-filter", "none");
  await expect(label).toHaveCSS("filter", "none");
});
