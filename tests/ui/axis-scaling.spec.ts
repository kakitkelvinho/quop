import fs from "node:fs/promises";
import { expect, test } from "./checks";

test("tick scaling, panning and searchable features work together", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("plotters/array-plotter/");
  await page.getByLabel("x array input").fill("[0, 500, 1000, 1500, 2000, 2500]");
  await page.getByLabel("y array input").fill("[0, 0.000001, 0.000002, 0.000003, 0.000004, 0.000005]");
  const chart = page.locator(".interactiveChart");
  const xTicks = chart.getByRole("button", { name: "Edit x-axis scale", exact: true });
  await xTicks.click();
  const xEditor = chart.getByRole("dialog", { name: "x-axis scale", exact: true });
  await expect(xEditor.getByLabel("x-axis scale exponent")).toBeFocused();
  await xEditor.getByRole("button", { name: "Use exponent 3", exact: true }).click();
  await expect(xEditor.getByLabel("x-axis scale preview")).toHaveText("2500 → 2.5 ×103");
  await page.keyboard.press("Escape");
  await expect(xEditor).not.toBeVisible();
  await chart.getByRole("button", { name: "Edit x-axis scale factor", exact: true }).click();
  await xEditor.getByRole("button", { name: "Auto", exact: true }).click();
  await expect(xEditor.getByLabel("x-axis scale exponent")).toHaveValue("3");
  await xEditor.getByLabel("x-axis scale exponent").fill("2");
  await expect(xEditor.getByLabel("x-axis scale preview")).toHaveText("2500 → 25 ×102");
  await xEditor.getByRole("button", { name: "Use exponent 3", exact: true }).click();
  await page.keyboard.press("Escape");

  await chart.getByRole("button", { name: "Edit y-axis scale", exact: true }).click();
  const yEditor = chart.getByRole("dialog", { name: "y-axis scale", exact: true });
  await yEditor.getByRole("button", { name: "Use exponent -6", exact: true }).click();
  await expect(yEditor.getByLabel("y-axis scale preview")).toHaveText("0.000005 → 5 ×10−6");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("x array input")).toHaveValue("[0, 500, 1000, 1500, 2000, 2500]");

  const band = await xTicks.boundingBox();
  if (!band) throw new Error("No tick band");
  await page.mouse.move(band.x + band.width * 0.4, band.y + band.height / 2);
  await page.mouse.down();
  await page.mouse.move(band.x + band.width * 0.6, band.y + band.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(chart.getByRole("dialog", { name: "x-axis scale", exact: true })).not.toBeVisible();

  await chart.getByRole("button", { name: "Search", exact: true }).click();
  const features = page.getByRole("dialog", { name: "Chart features", exact: true });
  const search = features.getByRole("combobox", { name: "Search chart features" });
  await expect(search).toBeFocused();
  await search.fill("no such feature");
  await expect(features.getByText("No matching features.")).toBeVisible();
  await search.fill("svg");
  await search.press("Enter");
  await expect(features).not.toBeVisible();
  await expect(chart.getByRole("button", { name: "Features", exact: true })).toBeFocused();
  const save = chart.getByRole("group", { name: "Save", exact: true });
  await save.getByRole("radio", { name: "SVG", exact: true }).check();
  await expect(save.getByRole("checkbox", { name: "High quality" })).toHaveCount(0);
  const downloadPromise = page.waitForEvent("download");
  await save.getByRole("button", { name: "Save SVG", exact: true }).click();
  const download = await downloadPromise;
  const filePath = await download.path();
  if (!filePath) throw new Error("No downloaded figure");
  const svg = await fs.readFile(filePath, "utf8");
  expect(svg).toContain("×10");
  expect(svg).toContain("−6");
  await expect(features).not.toBeVisible();
  await expect(chart.getByRole("button", { name: "Search", exact: true })).toBeFocused();

  await chart.getByRole("button", { name: "Search", exact: true }).click();
  await search.fill("Chart.js style");
  await search.press("Enter");
  await expect(chart).toHaveClass(/interactiveChart--chartjs/);
  await xTicks.focus();
  await xTicks.press("Enter");
  await expect(xEditor).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const bounds = await xEditor.boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(390);
});

test("clock axes keep time-of-day ticks", async ({ page }) => {
  await page.goto("plotters/generic-csv-plotter/");
  await page.getByLabel("Choose a CSV, TSV or TXT file").setInputFiles({ name: "clock.csv", mimeType: "text/csv", buffer: Buffer.from("clock,signal\n11:00:00,1\n11:00:10,2\n11:00:20,3\n") });
  const chart = page.locator(".interactiveChart");
  await expect(chart.getByRole("button", { name: "Edit x-axis scale", exact: true })).toHaveCount(0);
  await chart.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Chart features" }).getByRole("button", { name: "x-axis scale" })).toBeDisabled();
});

test("titles and axis labels edit in place", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("plotters/array-plotter/");
  const chart = page.locator(".interactiveChart");
  const stage = chart.locator(".interactiveChart__stage");
  await stage.hover();
  await chart.getByRole("button", { name: "Add chart title", exact: true }).click();
  const title = stage.getByRole("textbox", { name: "Chart title text", exact: true });
  await expect(title).toBeFocused();
  await title.fill("Measured power");
  await title.press("Enter");
  await chart.getByRole("button", { name: "Edit chart title", exact: true }).click();
  await title.fill("Discard this");
  await title.press("Escape");
  await chart.getByRole("button", { name: "Edit chart title", exact: true }).click();
  await expect(title).toHaveValue("Measured power");
  await expect(stage).toHaveScreenshot("inline-title.png", { maxDiffPixelRatio: 0.01 });
  await title.press("Enter");
  await chart.getByRole("button", { name: "Edit x-axis label", exact: true }).click();
  const label = stage.getByRole("textbox", { name: "x-axis label text", exact: true });
  await label.fill("Time (ms)");
  await expect(label).toBeFocused();
  await expect(chart.locator(".interactiveChart__editorBar")).toHaveCount(0);
  await expect(stage).toHaveScreenshot("inline-axis-label.png", { maxDiffPixelRatio: 0.01 });
  await label.press("Enter");
});

test("FITS image titles and labels also edit in place", async ({ page }) => {
  await page.goto("plotters/fits-plotter/");
  const figure = page.locator(".fitsImageFigure");
  await figure.getByRole("button", { name: "Edit image title", exact: true }).click();
  const title = figure.getByRole("textbox", { name: "image title text", exact: true });
  await title.fill("Camera frame");
  await title.press("Enter");
  await figure.getByRole("button", { name: "Edit image x-axis label", exact: true }).click();
  const label = figure.getByRole("textbox", { name: "image x-axis label text", exact: true });
  await label.fill("Position");
  await label.press("Escape");
  await expect(figure.getByRole("button", { name: "Edit image x-axis label", exact: true })).not.toHaveText("Position");
  await expect(figure.getByRole("button", { name: "Edit image title", exact: true })).toHaveText("Camera frame");
});

test("axis scaling and feature search previews", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("plotters/array-plotter/");
  await page.addStyleTag({ content: ".interactiveChart__stage { height: 420px; }" });
  await page.getByLabel("x array input").fill("[0, 500, 1000, 1500, 2000, 2500]");
  await page.getByLabel("y array input").fill("[0, 0.000001, 0.000002, 0.000003, 0.000004, 0.000005]");
  await page.evaluate(() => document.fonts.ready);
  const chart = page.locator(".interactiveChart");
  await chart.getByRole("button", { name: "Edit x-axis scale", exact: true }).click();
  await chart.getByRole("dialog", { name: "x-axis scale" }).getByRole("button", { name: "Use exponent 3", exact: true }).click();
  await expect(chart).toHaveScreenshot("axis-scaling-x.png", { maxDiffPixelRatio: 0.01 });
  await page.keyboard.press("Escape");
  await chart.getByRole("button", { name: "Edit y-axis scale", exact: true }).click();
  await chart.getByRole("dialog", { name: "y-axis scale" }).getByRole("button", { name: "Use exponent -6", exact: true }).click();
  await expect(chart).toHaveScreenshot("axis-scaling-y.png", { maxDiffPixelRatio: 0.01 });
  await page.keyboard.press("Escape");
  await chart.getByRole("button", { name: "Search", exact: true }).click();
  const features = page.getByRole("dialog", { name: "Chart features" });
  await features.getByRole("combobox", { name: "Search chart features" }).fill("scale");
  await expect(features).toHaveScreenshot("chart-features.png");
});

test("feature toggles keep their names and show their state as pressed", async ({ page }) => {
  await page.goto("plotters/array-plotter/");
  const chart = page.locator(".interactiveChart");
  const features = page.getByRole("dialog", { name: "Chart features", exact: true });
  // Points and lines is pressed while its panel is open
  const pointsAndLines = features.getByRole("button", { name: "Points and lines" });
  const scrollZoom = features.getByRole("button", { name: "Scroll zoom" });

  await chart.getByRole("button", { name: "Search", exact: true }).click();
  await expect(pointsAndLines).toHaveAttribute("aria-pressed", "false");
  await expect(scrollZoom).toHaveAttribute("aria-pressed", "false");
  await pointsAndLines.click();

  await chart.getByRole("button", { name: "Search", exact: true }).click();
  await expect(pointsAndLines).toHaveAttribute("aria-pressed", "true");
  await scrollZoom.click();

  await chart.getByRole("button", { name: "Search", exact: true }).click();
  await expect(scrollZoom).toHaveAttribute("aria-pressed", "true");
});

test("a blank axis label comes back through Add y label", async ({ page }) => {
  await page.goto("plotters/array-plotter/");
  const chart = page.locator(".interactiveChart");
  await chart.getByRole("button", { name: "Edit y-axis label", exact: true }).click();
  const label = chart.getByRole("textbox", { name: "y-axis label text", exact: true });
  await label.fill("");
  await label.press("Enter");
  await expect(chart.getByRole("button", { name: "Edit y-axis label", exact: true })).toHaveCount(0);
  await chart.locator(".interactiveChart__stage").hover();
  await chart.getByRole("button", { name: "Add y-axis label", exact: true }).click();
  await label.fill("Counts");
  await label.press("Enter");
  await expect(chart.getByRole("button", { name: "Edit y-axis label", exact: true })).toBeVisible();
  await expect(chart.getByRole("button", { name: "Add y-axis label", exact: true })).toHaveCount(0);
});

test("one Text panel sets the chart's font sizes", async ({ page }) => {
  await page.goto("plotters/array-plotter/");
  const chart = page.locator(".interactiveChart");
  await chart.getByRole("button", { name: "Features", exact: true }).click();
  await page.getByRole("dialog", { name: "Chart features" }).getByRole("button", { name: "Text" }).click();
  const text = chart.getByRole("group", { name: "Text", exact: true });
  await expect(text.getByLabel("Title font size")).toBeVisible();
  await expect(text.getByLabel("Axis label font size")).toBeVisible();
  await expect(text.getByLabel("Legend font size")).toBeVisible();
  await expect(text.getByRole("combobox")).toBeVisible();
  const xTicks = chart.getByRole("button", { name: "Edit x-axis scale", exact: true });
  const before = await xTicks.boundingBox();
  await text.getByLabel("X tick font size").fill("24");
  await expect.poll(async () => (await xTicks.boundingBox())?.height).toBeGreaterThan(before?.height ?? 0);
});

test("gesture hints open from the Features menu", async ({ page }) => {
  await page.goto("plotters/array-plotter/");
  const chart = page.locator(".interactiveChart");
  await expect(chart.getByRole("button", { name: "How to use the plot" })).toHaveCount(0);
  await chart.getByRole("button", { name: "Features", exact: true }).click();
  await page.getByRole("dialog", { name: "Chart features" }).getByRole("button", { name: "Gestures" }).click();
  const hints = chart.getByRole("note", { name: "Gestures" });
  await expect(hints).toContainText("Shift + drag");
  await page.keyboard.press("Escape");
  await expect(hints).toHaveCount(0);
});

test("quick buttons zoom the line chart and join its points", async ({ page }) => {
  await page.goto("plotters/array-plotter/");
  const chart = page.locator(".interactiveChart");
  const quick = chart.getByRole("group", { name: "Quick chart tools" });
  const canvas = chart.locator("canvas");
  // the chart animates each zoom, so wait for it to settle before comparing pixels
  const settled = async () => { await page.waitForTimeout(1200); return canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL()); };
  // the canvas settles its height on its first redraw, so take the full view after one zoom and reset
  await quick.getByRole("button", { name: "Zoom in", exact: true }).click();
  await quick.getByRole("button", { name: "Reset zoom", exact: true }).click();
  const full = await settled();
  await quick.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoomedIn = await settled();
  expect(zoomedIn).not.toBe(full);
  await quick.getByRole("button", { name: "Zoom out", exact: true }).click();
  expect(await settled()).not.toBe(zoomedIn);
  await quick.getByRole("button", { name: "Reset zoom", exact: true }).click();
  expect(await settled()).toBe(full);

  const join = quick.getByRole("button", { name: "Join points", exact: true });
  await expect(join).toHaveAttribute("aria-pressed", "true");
  await join.click();
  await expect(join).toHaveAttribute("aria-pressed", "false");
  await chart.getByRole("button", { name: "Features", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Chart features" }).getByRole("button", { name: "Join points" })).toHaveAttribute("aria-pressed", "false");
});

test("quick buttons zoom the FITS image", async ({ page }) => {
  await page.goto("plotters/fits-plotter/");
  const frame = page.locator(".fitsImageFrame");
  const quick = frame.getByRole("group", { name: "Quick chart tools" });
  await expect(quick.getByRole("button", { name: "Join points" })).toHaveCount(0);
  const ticks = frame.locator(".fitsImageTick--x");
  await expect(ticks.first()).toBeVisible();
  await page.waitForTimeout(500);
  const full = await ticks.allInnerTexts();
  await quick.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(() => ticks.allInnerTexts()).not.toEqual(full);
  await quick.getByRole("button", { name: "Reset zoom", exact: true }).click();
  await expect.poll(() => ticks.allInnerTexts()).toEqual(full);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });

  test("the chart footer fits one line", async ({ page }) => {
    await page.goto("plotters/array-plotter/");
    const footer = page.locator(".interactiveChart__footer");
    const features = await footer.getByRole("button", { name: "Features", exact: true }).boundingBox();
    const join = await footer.getByRole("button", { name: "Join points", exact: true }).boundingBox();
    if (!features || !join) throw new Error("Footer buttons have no bounds");
    expect(Math.abs(features.y + features.height / 2 - (join.y + join.height / 2))).toBeLessThan(4);
    expect(join.height).toBeGreaterThanOrEqual(44);
  });
});

test("a FITS image keeps its size when its y label is blank", async ({ page }) => {
  await page.goto("plotters/fits-plotter/");
  const figure = page.locator(".fitsImageFigure");
  const image = figure.locator(".fitsImageViewport");
  await expect(image).toBeVisible();
  const before = await image.boundingBox();
  await figure.getByRole("button", { name: "Edit image y-axis label", exact: true }).click();
  await figure.getByRole("textbox", { name: "image y-axis label text", exact: true }).fill("");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await image.boundingBox())?.width).toBeGreaterThan((before?.width ?? 0) * 0.9);
  await figure.hover();
  await figure.getByRole("button", { name: "Add image y-axis label", exact: true }).click();
  await page.keyboard.type("Row");
  await page.keyboard.press("Enter");
  await expect(figure.getByRole("button", { name: "Edit image y-axis label", exact: true })).toHaveText("Row");
});
