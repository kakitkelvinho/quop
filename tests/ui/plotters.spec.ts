import { zoomAction } from "./zoom-tools";
import path from "node:path";

import { expect, test } from "./checks";

// Each plotter opens with a bundled sample already plotted. A test checks
// the chart is drawn, that the status line describes the sample, and that
// the whole page still looks like its saved screenshot.
// Addresses have no leading slash so they stay under the base path.

const plotters = [
  { path: "plotters/csv-plotter/", status: ["1024 rows"] },
  { path: "plotters/generic-csv-plotter/", status: ["240 rows"] },
  { path: "plotters/array-plotter/", status: ["7 points"] },
  { path: "plotters/fits-plotter/", status: ["Range 327 to 453"] },
  { path: "plotters/csv-fits-viewer/", status: ["1024 rows", "Range 327 to 453"] },
];

for (const plotter of plotters) {
  test(`${plotter.path} plots its sample`, async ({ page }) => {
    await page.goto(plotter.path);
    for (const text of plotter.status) {
      await expect(page.locator(".resultCard", { hasText: text })).toBeVisible();
    }
    await expect(page.locator("canvas").first()).toBeVisible();
    // A chart sizes itself to the space around it, and that space depends on
    // the chart, so it settles a pixel or two differently from run to run.
    // Giving each chart a fixed height for the screenshot keeps it the same.
    await page.addStyleTag({ content: ".interactiveChart__stage { height: 420px; }" });
    // A chart also measures its labels with whatever font is ready when it
    // first draws, which can move the plot area by a pixel or two. So a
    // plotter may differ in up to 1% of its pixels, not the usual 0.1%:
    // that jitter stays well under it, and a broken chart goes far over it.
    await expect(page).toHaveScreenshot({ fullPage: true, maxDiffPixelRatio: 0.01 });
  });
}

test("the Time CSV Plotter plots an uploaded file", async ({ page }) => {
  await page.goto("plotters/csv-plotter/");
  await expect(page.locator(".resultCard")).toContainText("1024 rows");

  await page
    .getByLabel("Choose a CSV, TSV or TXT file")
    .setInputFiles(path.join(__dirname, "fixtures", "five-rows.csv"));

  await expect(page.locator(".resultCard")).toHaveText(
    "5 rows",
  );
  await expect(page.locator("canvas").first()).toBeVisible();
});

for (const plotterPath of [
  "plotters/csv-plotter/",
  "plotters/generic-csv-plotter/",
  "plotters/array-plotter/",
  "plotters/csv-fits-viewer/",
  "plotters/fits-plotter/",
]) {
  test(`${plotterPath} edits axis labels with one click`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(plotterPath);
    // The bundled sample replaces the demo data a moment after load, and new data remounts the
    // chart, so the chart is only handled once the sample's status shows.
    for (const text of plotters.find((plotter) => plotter.path === plotterPath)!.status) {
      await expect(page.locator(".resultCard", { hasText: text })).toBeVisible();
    }
    if (plotterPath === "plotters/fits-plotter/") {
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await page.getByRole("dialog", { name: "Chart features" }).getByRole("button", { name: "Slice tools" }).click();
    }
    const chart = page.locator(".interactiveChart").first();

    await expect(chart.getByRole("button", { name: "Edit x-axis label", exact: true })).toBeVisible();
    await chart.locator("canvas").scrollIntoViewIfNeeded();
    const canvas = await chart.locator("canvas").boundingBox();
    if (!canvas) throw new Error("Chart canvas has no bounds");
    await page.mouse.move(canvas.x + canvas.width * 0.4, canvas.y + canvas.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(canvas.x + canvas.width * 0.7, canvas.y + canvas.height * 0.5, { steps: 5 });
    await expect(chart.locator(".interactiveChart__selection")).toBeVisible();
    await page.mouse.up();
    await expect(chart.locator(".interactiveChart__selection")).toHaveCount(0);
    await expect(chart.getByRole("textbox", { name: "x-axis label text", exact: true })).toHaveCount(0);
    // the zoom just made is undone from the toolbar
    await zoomAction(chart, "Cancel zoom");

    const xLabel = await chart.getByRole("button", { name: "Edit x-axis label", exact: true }).boundingBox();
    if (!xLabel) throw new Error("Axis label has no bounds");
    await page.mouse.move(xLabel.x + xLabel.width / 2, xLabel.y - 8);
    await page.mouse.down();
    await page.mouse.move(xLabel.x + xLabel.width / 2 + 30, xLabel.y - 8, { steps: 5 });
    await page.mouse.up();
    await expect(chart.getByRole("textbox", { name: "x-axis label text", exact: true })).toHaveCount(0);

    for (const style of ["matplotlib", "chartjs"]) {
      if (style === "chartjs") {
        await chart.getByRole("button", { name: "Search", exact: true }).click();
        await chart.getByRole("button", { name: "Switch all charts to the Chart.js style" }).click();
      }
      await expect(chart).toHaveClass(new RegExp(`interactiveChart--${style}`));
      for (const axis of ["x", "y"]) {
        const target = chart.getByRole("button", { name: axis === "y" ? /^(Edit|Add) y-axis label$/ : "Edit x-axis label", exact: true });
        const input = chart.getByRole("textbox", { name: `${axis}-axis label text`, exact: true });
        await target.click();
        await expect(input).toBeFocused();
        await expect(chart.locator(".interactiveChart__customizeMenu")).toHaveCount(0);
        await input.press("a");
        await expect(input).toHaveValue("a");
        await input.fill(`${axis}_{new} (${style})`);
        await expect(input).toHaveValue(`${axis}_{new} (${style})`);
        await input.press("Enter");
        await target.click();
        await expect(input).toBeFocused();
        await input.press("Enter");
      }
    }

    await page.setViewportSize({ width: 900, height: 900 });
    await chart.getByRole("button", { name: "Edit x-axis label", exact: true }).click();
    await expect(chart.getByRole("textbox", { name: "x-axis label text", exact: true })).toBeFocused();
    await chart.getByRole("textbox", { name: "x-axis label text", exact: true }).press("Enter");
    const yTarget = chart.getByRole("button", { name: /^(Edit|Add) y-axis label$/, exact: true });
    await yTarget.focus();
    await page.keyboard.press("Enter");
    await expect(chart.getByRole("textbox", { name: "y-axis label text", exact: true })).toBeFocused();
  });
}

// When the bundled sample can't be fetched, a FITS plotter says so, rather
// than "No file." as though nothing had been asked for.
for (const plotterPath of ["plotters/fits-plotter/", "plotters/csv-fits-viewer/"]) {
  test(`${plotterPath} says when its sample FITS file can't be loaded`, async ({ page }) => {
    await page.route("**/data/bec15.fits", (route) => route.abort());
    await page.goto(plotterPath);

    await expect(
      page.locator(".resultCard", { hasText: "Couldn't load the sample file bec15.fits" }),
    ).toBeVisible();
  });
}

test("typing in the CSV Plotter's contents keeps the column filter", async ({ page }) => {
  await page.goto("plotters/generic-csv-plotter/");
  await page
    .getByLabel("Choose a CSV, TSV or TXT file")
    .setInputFiles(path.join(__dirname, "fixtures", "many-columns.csv"));
  await expect(page.locator(".resultCard")).toHaveText("5 rows");

  const filter = page.getByLabel("Filter columns");
  await filter.fill("signal_1");

  // an edit to the table keeps the picker as it was
  const contents = page.getByLabel("CSV input");
  await contents.press("Control+End");
  await contents.pressSequentially("0");
  await expect(contents).toHaveValue(/\n0$/);
  await expect(filter).toHaveValue("signal_1");

  // a new file starts it over
  await page
    .getByLabel("Choose a CSV, TSV or TXT file")
    .setInputFiles(path.join(__dirname, "fixtures", "many-columns.csv"));
  await expect(page.getByLabel("Filter columns")).toHaveValue("");
});

test("a file held over a file picker keeps it outlined over the picker's own parts", async ({ page }) => {
  await page.goto("plotters/csv-plotter/");
  const drop = page.locator(".fileDrop").first();

  // the browser fires a leave on the row whenever the pointer moves onto
  // one of its children; only a leave to outside the row ends the outline
  const drag = (type: string, relatedTo: string | null) =>
    drop.evaluate(
      (element, { type, relatedTo }) => {
        const relatedTarget = relatedTo ? element.querySelector(relatedTo) ?? document.body : null;
        element.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, relatedTarget }),
        );
      },
      { type, relatedTo },
    );

  await drag("dragover", null);
  await expect(drop).toHaveClass(/is-over/);
  await drag("dragleave", ".fileDrop__button");
  await expect(drop).toHaveClass(/is-over/);
  await drag("dragleave", "body");
  await expect(drop).not.toHaveClass(/is-over/);
});

test("the generic CSV plotter's chart searches its features with ⌘K and restyles its series", async ({ page }) => {
  await page.goto("plotters/generic-csv-plotter/");
  const chart = page.locator(".interactiveChart").first();
  await expect(chart.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "How to use the plot" })).toHaveCount(0);

  // Ctrl K opens the search, a word narrows it, Enter runs the match
  await chart.hover();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search chart features" });
  await expect(search).toBeFocused();
  await search.fill("points");
  await page.keyboard.press("Enter");
  await expect(search).toHaveCount(0);

  // dots and line are one control; a line-only plot disables the dot size
  await chart.getByRole("button", { name: "Line only", exact: true }).click();
  await expect(chart.getByRole("slider", { name: "Point size" })).toBeDisabled();

  // a click on a legend entry hides its series, as in Chart.js, and another brings it back
  const entry = chart.getByRole("button", { name: "Hide signal_a" });
  await entry.click();
  await expect(chart.getByRole("button", { name: "Show signal_a" })).toHaveAttribute("aria-pressed", "false");
  await chart.getByRole("button", { name: "Show signal_a" }).click();
  await expect(chart.getByRole("button", { name: "Hide signal_a" })).toHaveAttribute("aria-pressed", "true");

  // the pencil that shows on pointing at an entry opens its own editor, which can hide the series too
  const pencil = chart.getByRole("button", { name: "Edit signal_a in the legend" });
  await page.mouse.move(0, 0);
  await expect(pencil).toHaveCSS("opacity", "0");
  await chart.getByRole("button", { name: "Hide signal_a" }).hover();
  await expect(pencil).toHaveCSS("opacity", "1");
  await pencil.click();
  // its name follows the label, so it is found by what it is
  const editor = chart.locator(".interactiveChart__legendEditor");
  await expect(editor).toBeVisible();
  await editor.getByLabel("Legend label").fill("Beam A");
  await editor.getByLabel("Series colour").fill("#d62728");
  await editor.getByRole("button", { name: "Show dots" }).click();
  await editor.getByRole("button", { name: "Hide series" }).click();
  await expect(editor.getByRole("button", { name: "Show series" })).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "Show series" }).click();
  await page.keyboard.press("Escape");
  await expect(chart.getByRole("button", { name: "Hide Beam A" })).toBeVisible();

  // gridlines are an option in the features search
  await chart.getByRole("button", { name: /^Search/ }).click();
  await page.getByRole("combobox", { name: "Search chart features" }).fill("gridlines");
  await page.keyboard.press("Enter");
  await chart.getByRole("button", { name: /^Search/ }).click();
  await page.getByRole("combobox", { name: "Search chart features" }).fill("gridlines");
  await expect(page.getByRole("dialog", { name: "Chart features" }).getByRole("button", { name: /Gridlines/ })).toHaveAttribute("aria-pressed", "true");
  // Enter on it again turns them back off
  await page.keyboard.press("Enter");

  await chart.getByRole("button", { name: "Zoom", exact: true }).click();
  await chart.getByRole("radio", { name: "Box", exact: true }).check();
  await page.keyboard.press("Escape");

  // a box dragged across the plot zooms both ways
  const canvas = await chart.locator("canvas").boundingBox();
  if (!canvas) throw new Error("Chart canvas has no bounds");
  await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.6, { steps: 5 });
  await expect(chart.locator(".interactiveChart__selection")).toBeVisible();
  await page.mouse.up();

  await chart.getByRole("button", { name: "Zoom", exact: true }).click();
  await chart.getByRole("radio", { name: "Along x", exact: true }).check();
  await page.keyboard.press("Escape");

  await zoomAction(chart, "Cancel zoom");
  await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.5, { steps: 5 });
  const band = await chart.locator(".interactiveChart__selection").boundingBox();
  expect(band?.height ?? 0).toBeGreaterThan(canvas.height * 0.6);
  await page.mouse.up();
  await zoomAction(chart, "Cancel zoom");

  // a title's text is resized by the grip in its corner, without ending the edit
  await chart.getByRole("button", { name: "Edit chart title" }).click();
  const title = chart.getByRole("textbox", { name: "Chart title text" });
  const small = (await title.boundingBox())?.height ?? 0;
  const grip = await chart.getByRole("button", { name: "Resize chart title text" }).boundingBox();
  if (!grip) throw new Error("Title grip has no bounds");
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 60, grip.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(title).toBeFocused();
  expect((await title.boundingBox())?.height ?? 0).toBeGreaterThan(small);
  // a click elsewhere ends the edit and takes the grip with it
  await page.mouse.click(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.5);
  await expect(title).toHaveCount(0);
  await expect(chart.getByRole("button", { name: "Resize chart title text" })).toHaveCount(0);

  // the same grip sizes an axis's numbers while they are open for scaling
  await chart.getByRole("button", { name: "Edit x-axis scale", exact: true }).click();
  const ticksBefore = await chart.locator(".interactiveChart__tickBox").boundingBox();
  const tickGrip = await chart.getByRole("button", { name: "Resize x tick text" }).boundingBox();
  if (!ticksBefore || !tickGrip) throw new Error("Tick frame or grip has no bounds");
  await page.mouse.move(tickGrip.x + tickGrip.width / 2, tickGrip.y + tickGrip.height / 2);
  await page.mouse.down();
  await page.mouse.move(tickGrip.x + 40, tickGrip.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(chart.getByRole("dialog", { name: "x-axis scale" })).toBeVisible();
  expect((await chart.locator(".interactiveChart__tickBox").boundingBox())?.height ?? 0).toBeGreaterThan(ticksBefore.height);
  await page.keyboard.press("Escape");

  // dragging the corner resizes the figure with no ceiling, and the toolbar resets it
  const stageBox = () => chart.locator(".interactiveChart__stage").boundingBox();
  const before = await stageBox();
  const handle = await chart.getByRole("button", { name: "Resize the figure" }).boundingBox();
  if (!before || !handle) throw new Error("Stage or handle has no bounds");
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 700, handle.y + 200, { steps: 5 });
  await page.mouse.up();
  const enlarged = await stageBox();
  expect(enlarged?.width ?? 0).toBeGreaterThan(before.width + 300);
  // shown in full over the page's margin: what is drawn at the figure's far
  // edge is the figure, not the card's clip
  await page.evaluate((x) => window.scrollTo(x - window.innerWidth / 2, window.scrollY), (enlarged?.x ?? 0) + (enlarged?.width ?? 0));
  // the scroll and the figure's redraw settle a moment after the drag
  await expect.poll(() => page.evaluate(([right, top]) => {
    const element = document.elementFromPoint(right - 30 - window.scrollX, top + 100 - window.scrollY);
    return element?.tagName;
  }, [(enlarged?.x ?? 0) + (enlarged?.width ?? 0), (enlarged?.y ?? 0)])).toBe("CANVAS");
  await chart.getByRole("button", { name: "Reset figure size" }).click();
  expect(Math.round((await stageBox())?.width ?? 0)).toBe(Math.round(before.width));
});

for (const plotterPath of ["plotters/fits-plotter/", "plotters/csv-fits-viewer/"]) {
  test(`${plotterPath} keeps the colormap beside the scale in both views`, async ({ page }) => {
    await page.goto(plotterPath);
    const viewer = page.locator(".fitsImageFrame");
    const scale = viewer.getByRole("group", { name: "Colorbar intensity scale" });
    await expect(scale.locator(".fitsColorbar__label")).toHaveText(["453", "327"]);
    await expect(page.locator(".resultCard", { hasText: "Range" })).toHaveText("Range 327 to 453");
    await expect(viewer.getByText("51 × 51 px", { exact: true })).toHaveCount(0);
    const select = scale.getByRole("combobox", { name: "Colormap", exact: true });
    const bar = scale.locator(".fitsColorbar__scale");
    const before = await bar.getAttribute("style");
    await select.selectOption("viridis");
    await expect(select).toHaveValue("viridis");
    await expect(bar).not.toHaveAttribute("style", before!);
    await viewer.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("combobox", { name: "Search chart features" }).fill("Surface view");
    await page.keyboard.press("Enter");
    await expect(viewer.locator(".fitsSurfaceHost")).toBeVisible();
    const imageStops = await bar.getAttribute("style");
    await select.selectOption("plasma");
    await expect(select).toHaveValue("plasma");
    await expect(bar).not.toHaveAttribute("style", imageStops!);
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(select).toBeVisible();
    const bounds = await select.boundingBox();
    expect(bounds!.width).toBeLessThan(150);
  });
}

test("CSV Plotter derives a single series y-label and keeps an edited label", async ({ page }) => {
  await page.goto("plotters/generic-csv-plotter/");
  const chart = page.locator(".interactiveChart");
  await expect(chart.getByRole("button", { name: "Add y-axis label", exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "signal_b", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "signal_c", exact: true }).uncheck();
  await expect(chart.locator(".interactiveChart__legendEntry")).toHaveCount(0);
  const target = chart.getByRole("button", { name: "Edit y-axis label", exact: true });
  await target.click();
  const input = chart.getByRole("textbox", { name: "y-axis label text", exact: true });
  await expect(input).toHaveValue("signal_a");
  await input.press("Escape");
  await page.getByRole("checkbox", { name: "signal_b", exact: true }).check();
  await expect(chart.getByRole("button", { name: "Add y-axis label", exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "signal_b", exact: true }).uncheck();
  await target.click();
  await input.fill("Power (W)");
  await input.press("Enter");
  await page.getByRole("checkbox", { name: "signal_a", exact: true }).uncheck();
  await expect(page.locator(".resultCard")).toHaveText("Pick a y column.");
  await page.getByRole("checkbox", { name: "signal_b", exact: true }).check();
  await target.click();
  await expect(input).toHaveValue("Power (W)");
});

for (const plotterPath of ["plotters/generic-csv-plotter/", "plotters/csv-plotter/"]) {
  test(`${plotterPath} avoids repainting a 7000-row chart for controls and box selection`, async ({ page }) => {
    await page.goto(plotterPath);
    const csv = ["time,signal_a,signal_b", ...Array.from({ length: 7000 }, (_, index) =>
      `${index},${Math.sin(index / 100).toFixed(20)},${Math.cos(index / 100).toFixed(20)}`,
    )].join("\n");
    await page.getByLabel("Choose a CSV, TSV or TXT file").setInputFiles({
      name: "7000-rows.csv", mimeType: "text/csv", buffer: Buffer.from(csv),
    });
    await expect(page.locator(".resultCard")).toHaveText("7000 rows");
    const chart = page.locator(".interactiveChart");
    const canvas = chart.locator("canvas");
    await canvas.evaluate(async () => { await document.fonts.ready; });
    await zoomAction(chart, "Cancel zoom");
    await page.waitForTimeout(1200);
    await canvas.evaluate((element) => {
      const context = (element as HTMLCanvasElement).getContext("2d")!;
      const clear = context.clearRect.bind(context);
      element.dataset.paints = "0";
      context.clearRect = (...args) => {
        element.dataset.paints = String(Number(element.dataset.paints) + 1);
        clear(...args);
      };
    });
    await chart.getByRole("button", { name: /^Search/ }).click();
    await expect(page.getByRole("dialog", { name: "Chart features" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    expect(await canvas.getAttribute("data-paints")).toBe("0");
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error("Chart canvas has no bounds");
    await page.mouse.move(bounds.x + bounds.width * 0.3, bounds.y + bounds.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.7, { steps: 5 });
    await expect(chart.locator(".interactiveChart__selection")).toBeVisible();
    await page.waitForTimeout(200);
    expect(await canvas.getAttribute("data-paints")).toBe("0");
    await page.mouse.up();
    await expect.poll(async () => Number(await canvas.getAttribute("data-paints"))).toBeGreaterThan(0);
    await page.waitForTimeout(100);
    const paints = await canvas.getAttribute("data-paints");
    await page.waitForTimeout(200);
    expect(await canvas.getAttribute("data-paints")).toBe(paints);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });

  test("a legend entry opens its editor, and nothing covers the legend or the title", async ({ page }) => {
    await page.goto("plotters/generic-csv-plotter/");
    const chart = page.locator(".interactiveChart").first();
    const entry = chart.getByRole("button", { name: "Edit signal_a in the legend" });
    await expect(entry).toHaveCount(1);
    expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(chart.locator(".interactiveChart__legendPencil")).toHaveCount(0);

    const stage = (await chart.locator(".interactiveChart__stage").boundingBox())!;
    const addLabel = (await chart.getByRole("button", { name: "Add y-axis label" }).boundingBox())!;
    expect(addLabel.y).toBeGreaterThanOrEqual(stage.y + stage.height);

    await entry.tap();
    const editor = chart.locator(".interactiveChart__legendEditor");
    await expect(editor.getByLabel("Legend label")).not.toBeFocused();
    const reset = (await editor.getByRole("button", { name: "Reset this series" }).boundingBox())!;
    expect(reset.x + reset.width).toBeLessThanOrEqual(stage.x + stage.width);
    await editor.getByRole("button", { name: "Hide series" }).tap();
    await expect(editor.getByRole("button", { name: "Show series" })).toBeVisible();

    await chart.getByRole("button", { name: "Add y-axis label" }).tap();
    await expect(editor).toHaveCount(0);
    await expect(chart.locator(".interactiveChart__inlineText input")).toBeFocused();
  });
});
