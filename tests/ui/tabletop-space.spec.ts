import { expect, test } from "./checks";

test("Space sets labels in Gillius and keeps the Light panel's buttons on the screen", async ({ page }, testInfo) => {
  await page.goto("builder/tabletop/?beams=1");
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

test("Space labels have a merged arrow at the nearest top corner through camera changes", async ({ page }) => {
  test.setTimeout(60_000);
  const { readFileSync } = await import("node:fs");
  const setup = JSON.parse(readFileSync("docs/reviews/space-label-callouts/setup.json", "utf8"));
  setup.labelScale = 1.5;
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "space");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  // only the earlier view draws the plate and its arrow; the default view draws a callout in every Theme
  await page.goto("builder/tabletop/?beams=1");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.locator(".builderLabel.is-callout")).toHaveCount(6);
  await expect(page.locator(".builderCallout__line")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);

  const checkShape = async () => {
    await expect.poll(() => page.locator(".builderCallout__shape").evaluateAll((shapes) => shapes.every((element) => {
      const shape = element as SVGSVGElement;
      const label = shape.parentElement!.querySelector<HTMLElement>(".builderLabel")!;
      const rect = label.getBoundingClientRect();
      const foot = shape.parentElement!.getBoundingClientRect();
      const cornerX = shape.dataset.corner === "left" ? 0 : shape.width.baseVal.value;
      const dx = foot.left - rect.left - cornerX;
      const dy = foot.top - rect.top;
      const tipX = Number(shape.dataset.tipX) - cornerX;
      const tipY = Number(shape.dataset.tipY);
      const path = shape.querySelector("path")!.getAttribute("d") ?? "";
      const otherX = shape.width.baseVal.value - cornerX;
      return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight &&
        path.startsWith("M") && path.endsWith(" Z") && (path.match(/M/g) ?? []).length === 1 &&
        tipX * dx + tipY * dy > 0 && Math.abs(tipX * dy - tipY * dx) < 0.1 &&
        (tipY <= 0 || Math.abs(tipX) >= 1) &&
        Math.hypot(dx, dy) <= Math.hypot(foot.left - rect.left - otherX, dy) + 0.1;
    }))).toBe(true);
  };
  await checkShape();
  await expect(page.locator(".builderCallout__shape").first()).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await checkShape();
  const foot = await page.locator(".builderCallout").first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
  await page.mouse.click(foot.x, foot.y);
  await expect(page.locator(".builderCallout.is-selected")).toHaveCount(1);
  await checkShape();
  await page.getByRole("button", { name: /Theme: Space/ }).click();
  await page.getByRole("menuitemradio", { name: "Station", exact: true }).click();
  await expect(page.locator(".builderCallout[data-style=station]")).toHaveCount(6);
  await expect(page.locator(".builderCallout__marker")).toHaveCount(6);
  await expect(page.locator(".builderLabel")).toHaveCount(6);
});

test("PNG export includes the merged Space arrowhead", async ({ page }) => {
  const { readFileSync } = await import("node:fs");
  const setup = JSON.parse(readFileSync("docs/reviews/space-label-callouts/setup.json", "utf8"));
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "space");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  // only the earlier view draws the plate and its arrowhead
  await page.goto("builder/tabletop/?beams=1");
  await expect.poll(() => page.locator(".builderCallout__shape path").first().getAttribute("d")).toMatch(/^M/);
  const foot = await page.locator(".builderCallout").first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
  await page.mouse.click(foot.x, foot.y);
  await expect(page.locator(".builderCallout.is-selected")).toHaveCount(1);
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
    const shape = document.querySelector<SVGSVGElement>(".builderCallout.is-selected .builderCallout__shape")!;
    const origin = shape.getBoundingClientRect();
    const tipX = Number(shape.dataset.tipX);
    const tipY = Number(shape.dataset.tipY);
    const cornerX = shape.dataset.corner === "left" ? 0 : shape.width.baseVal.value;
    const arrow = Math.hypot(tipX - cornerX, tipY);
    const base = Math.min(arrow * 0.65, shape.width.baseVal.value / 3, shape.height.baseVal.value / 3);
    const baseX = tipY > 0 ? 2 * cornerX : shape.dataset.corner === "left" ? base : 2 * cornerX - base;
    const x = Math.round((origin.left - rect.left + (3 * tipX + baseX) / 5) * scale);
    const y = Math.round((origin.top - rect.top + (3 * tipY + base) / 5) * scale);
    const a = context.getImageData(x - 1, y - 1, 3, 3).data;
    const b = originalContext.getImageData(x - 1, y - 1, 3, 3).data;
    return a.some((channel, i) => Math.abs(channel - b[i]) > 10);
  }, png);
  expect(changed).toBe(true);
});
