import { expect, test } from "./checks";

const statusBar = (page: import("@playwright/test").Page) => page.getByRole("toolbar", { name: "Tabletop status" });

test("Beam size is offered only behind ?beams=2, and the bar names a size off the default", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: /^Show: / }).click();
  const show = page.getByRole("toolbar", { name: "Show" });
  await expect(show.getByRole("button", { name: "How many times its real size traced light is drawn" })).toHaveCount(0);

  await page.goto("builder/tabletop/?beams=2");
  await page.getByRole("button", { name: /^Show: / }).click();
  await show.getByRole("button", { name: "How many times its real size traced light is drawn" }).click();
  const slider = page.getByRole("slider", { name: "Beam size" });
  await expect(slider).toBeVisible();
  await expect(statusBar(page)).not.toContainText("beams ×");
  await slider.focus();
  await slider.press("End");
  await expect(statusBar(page)).toContainText("beams ×20");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").beamSize)).toBe(20);
});
