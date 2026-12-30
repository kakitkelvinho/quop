import { expect, test } from "./checks";
import { zoomAction } from "./zoom-tools";

for (const path of ["plotters/array-plotter/", "plotters/fits-plotter/"]) {
  test(`${path} has one zoom dropdown with axis modes and Ctrl switching`, { tag: "@bothModes" }, async ({ page }) => {
    await page.goto(path);
    const chart = page.locator(path.includes("fits") ? ".fitsImageFrame" : ".interactiveChart");
    const tools = chart.getByRole("group", { name: "Quick chart tools" });
    await expect(tools.getByRole("button")).toHaveCount(1);
    await tools.getByRole("button", { name: "Zoom", exact: true }).click();
    const menu = chart.getByRole("group", { name: "Zoom options" });
    await expect(menu.getByRole("radio", { name: "Along x" })).toBeChecked();
    await expect(menu.getByRole("button", { name: "Zoom in", exact: true })).toBeFocused();
    await page.mouse.move(0, 0);
    await expect(menu).toHaveScreenshot(`zoom-menu-${path.includes("fits") ? "image" : "line"}.png`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(tools.getByRole("button", { name: "Zoom", exact: true })).toBeFocused();
    const canvas = chart.locator("canvas").first();
    const rect = await canvas.boundingBox();
    if (!rect) throw new Error("No chart canvas");
    const selection = chart.locator(path.includes("fits") ? ".fitsImageViewport__selection" : ".interactiveChart__selection");
    async function startDrag() {
      await page.mouse.move(rect!.x + rect!.width * 0.3, rect!.y + rect!.height * 0.4);
      await page.mouse.down();
      await page.mouse.move(rect!.x + rect!.width * 0.6, rect!.y + rect!.height * 0.65, { steps: 4 });
      await expect(selection).toBeVisible();
    }
    await startDrag();
    let band = await selection.boundingBox();
    expect(band!.height).toBeGreaterThan(rect.height * 0.65);
    expect(band!.width).toBeLessThan(rect.width * 0.5);
    await page.keyboard.down("Control");
    await expect.poll(async () => (await selection.boundingBox())!.width).toBeGreaterThan(rect.width * 0.65);
    await page.keyboard.up("Control");
    await page.keyboard.press("Escape");
    await expect(selection).toBeHidden();
    await page.mouse.up();
    await startDrag();
    await page.keyboard.down("Control");
    await page.mouse.up();
    await page.keyboard.up("Control");
    await zoomAction(chart, "Cancel zoom");

    await tools.getByRole("button", { name: "Zoom", exact: true }).click();
    await menu.getByRole("radio", { name: "Along y" }).check();
    await page.keyboard.press("Escape");
    await startDrag();
    band = await selection.boundingBox();
    expect(band!.width).toBeGreaterThan(rect.width * 0.65);
    expect(band!.height).toBeLessThan(rect.height * 0.5);
    await page.mouse.up();
    await zoomAction(chart, "Cancel zoom");

    await tools.getByRole("button", { name: "Zoom", exact: true }).click();
    await menu.getByRole("radio", { name: "Box", exact: true }).check();
    await page.keyboard.press("Escape");
    await startDrag();
    band = await selection.boundingBox();
    expect(band!.width).toBeLessThan(rect.width * 0.5);
    expect(band!.height).toBeLessThan(rect.height * 0.5);
    await page.mouse.up();
    await zoomAction(chart, "Cancel zoom");
  });
}

test.describe("on mobile", () => {
  test.use({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  test("box zoom is the default and the dropdown fits on screen", { tag: "@bothModes" }, async ({ page }) => {
    await page.goto("plotters/array-plotter/");
    await page.getByRole("button", { name: "Zoom", exact: true }).click();
    const menu = page.getByRole("group", { name: "Zoom options" });
    await expect(menu.getByRole("radio", { name: "Box", exact: true })).toBeChecked();
    const rect = await menu.boundingBox();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(375);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(700);
    await page.mouse.move(0, 0);
    await expect(menu).toHaveScreenshot("zoom-menu-mobile.png");
    await page.keyboard.press("Escape");
    const canvas = page.locator(".interactiveChart canvas");
    const area = await canvas.boundingBox();
    if (!area) throw new Error("No mobile canvas");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) => cdp.send("Input.dispatchTouchEvent", {
      type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    });
    await touch("touchStart", area.x + area.width * 0.3, area.y + area.height * 0.4);
    await touch("touchMove", area.x + area.width * 0.65, area.y + area.height * 0.65);
    const band = await page.locator(".interactiveChart__selection").boundingBox();
    expect(band!.width).toBeLessThan(area.width * 0.6);
    expect(band!.height).toBeLessThan(area.height * 0.6);
    await touch("touchEnd", 0, 0);
    await zoomAction(page.locator(".interactiveChart"), "Cancel zoom");
    await page.getByRole("button", { name: "Zoom", exact: true }).click();
    await menu.getByRole("radio", { name: "Along x" }).check();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Zoom", exact: true }).click();
    await expect(menu.getByRole("radio", { name: "Along x" })).toBeChecked();
  });
});
