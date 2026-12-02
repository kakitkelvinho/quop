import { expect, test } from "./checks";

test("Space sets labels in Gillius and keeps the Light panel's buttons on the screen", async ({ page }, testInfo) => {
  await page.goto("builder/tabletop/");
  await page.evaluate(() => localStorage.setItem("site-theme", "space"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");

  const title = page.locator(".builderLightList__panel .builderPanelBar__title");
  await expect(title).toHaveCSS("font-family", /gillius/i);
  await expect(page.locator(".builderLightList__readouts").first()).toHaveCSS("font-family", /archivo/i);

  // the buttons take the screen's colour, white by day and black by night,
  // with the phosphor ink on it, rather than the page surface
  const readout = page.locator(".builderLightList__readout").first();
  const night = testInfo.project.name === "dark";
  await expect(readout).toHaveCSS("background-color", night ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
  await expect(readout).toHaveCSS("color", night ? "rgb(232, 241, 245)" : "rgb(13, 19, 23)");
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

test("Space labels stay on the right and show connectors only for inspection", async ({ page }) => {
  test.setTimeout(60_000);
  const { readFileSync } = await import("node:fs");
  const setup = JSON.parse(readFileSync("docs/reviews/space-label-callouts/setup.json", "utf8"));
  setup.labelScale = 1.5;
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "space");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/");
  const gotIt = page.getByRole("button", { name: "Got it", exact: true });
  await expect(gotIt).toBeVisible();
  await gotIt.click();
  await expect(page.locator(".builderLabel.is-callout")).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.locator(".builderLabel.is-callout").first().evaluate((label) => label.scrollWidth <= label.clientWidth)).toBe(true);

  const checkPlacement = async () => {
    await expect.poll(() => page.evaluate(() => {
      const labels = [...document.querySelectorAll(".builderLabel.is-callout")];
      const panels = [...document.querySelectorAll(".builderIsland, .builderStatusBar")].map((panel) => panel.getBoundingClientRect());
      const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return labels.every((element) => {
        const label = element.getBoundingClientRect();
        return label.width > 0 && label.left >= 0 && label.right <= innerWidth && label.top >= 0 && label.bottom <= innerHeight &&
          (!element.classList.contains("is-selected") || panels.every((panel) => !overlaps(label, panel)));
      });
    })).toBe(true);
    const connectors = await page.locator(".builderCallout__line polyline").evaluateAll((lines) => lines.every((element) => {
      const line = element as SVGPolylineElement;
      const points = [...line.points];
      const label = line.closest(".builderCallout")!.querySelector(".builderLabel")!.getBoundingClientRect();
      return points.length === 4 && points.every((point, i) => i === 0 || point.x === points[i - 1].x || point.y === points[i - 1].y) &&
        Math.abs(points[3].y) <= label.height + 7 && points[3].x > 0;
    }));
    expect(connectors).toBe(true);
  };
  await checkPlacement();
  await expect(page.locator(".builderCallout__line").first()).toHaveCSS("opacity", "0");
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await checkPlacement();
  const svg = await page.locator(".builderCallout__line").first().boundingBox();
  await page.mouse.move(svg!.x, svg!.y);
  await expect(page.locator(".builderCallout__line").first()).toHaveCSS("opacity", "0.8");
  await page.mouse.move(20, 200);
  await expect(page.locator(".builderCallout__line").first()).toHaveCSS("opacity", "0");
  await page.mouse.click(svg!.x, svg!.y);
  await expect(page.locator(".builderCallout.is-selected")).toHaveCount(1);
  await expect(page.locator(".builderCallout.is-selected .builderCallout__line")).toHaveCSS("opacity", "0.8");
  await expect(page.locator(".builderCallout:not(.is-selected):not(.is-hovered) .builderCallout__line").first()).toHaveCSS("opacity", "0");
  await checkPlacement();
  await page.getByRole("button", { name: /Theme: Space/ }).click();
  await page.getByRole("menuitemradio", { name: "Station", exact: true }).click();
  await expect(page.locator(".builderCallout")).toHaveCount(0);
  await expect(page.locator(".builderLabel")).toHaveCount(6);
});

test("PNG export includes the selected Space connector", async ({ page }) => {
  const { readFileSync } = await import("node:fs");
  const setup = JSON.parse(readFileSync("docs/reviews/space-label-callouts/setup.json", "utf8"));
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "space");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/");
  await expect.poll(() => page.locator(".builderCallout__line polyline").first().getAttribute("points")).not.toBe("0,0 0,0");
  const svg = await page.locator(".builderCallout__line").first().boundingBox();
  await page.mouse.click(svg!.x, svg!.y);
  await expect(page.locator(".builderCallout.is-selected .builderCallout__line")).toHaveCSS("opacity", "0.8");
  await page.getByRole("button", { name: "QUOP", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^\.png/ }).click();
  const download = await downloaded;
  const png = readFileSync((await download.path())!).toString("base64");
  const changed = await page.evaluate(async (png) => {
    const source = document.querySelector<HTMLCanvasElement>(".builderCanvasHost canvas")!;
    const rect = source.getBoundingClientRect();
    const scale = source.width / rect.width;
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const exported = document.createElement("canvas");
    exported.width = source.width; exported.height = source.height;
    const context = exported.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const original = document.createElement("canvas");
    original.width = source.width; original.height = source.height;
    const originalContext = original.getContext("2d")!;
    originalContext.drawImage(source, 0, 0);
    const line = document.querySelector<SVGPolylineElement>(".builderCallout__line polyline")!;
    const origin = line.ownerSVGElement!.getBoundingClientRect();
    const points = [...line.points];
    return points.slice(1).some((point, i) => {
      const start = points[i];
      if (Math.hypot(point.x - start.x, point.y - start.y) < 4) return false;
      const x = Math.round((origin.left - rect.left + (start.x + point.x) / 2) * scale);
      const y = Math.round((origin.top - rect.top + (start.y + point.y) / 2) * scale);
      const a = context.getImageData(x - 1, y - 1, 3, 3).data;
      const b = originalContext.getImageData(x - 1, y - 1, 3, 3).data;
      return a.some((channel, i) => Math.abs(channel - b[i]) > 10);
    });
  }, png);
  expect(changed).toBe(true);
});
