import { readFileSync } from "node:fs";
import { expect, footOnceStill, test } from "./checks";

for (const theme of ["station", "blueprint"] as const) {
  test(`${theme} labels point at their Components through camera and size changes, including PNG export`, async ({ page }) => {
    const setup = JSON.parse(readFileSync("docs/reviews/station-blueprint-labels/setup.json", "utf8"));
    setup.labelScale = 1.5;
    await page.addInitScript(({ setup, theme }) => {
      localStorage.setItem("site-theme", theme);
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
    }, { setup, theme });
    // Station's sign and Blueprint's own underline are drawn only in the earlier view
    await page.goto("builder/tabletop/?beams=1");
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(`.builderCallout[data-style=${theme}]`)).toHaveCount(6);
    await expect(page.locator(".builderLabel.is-callout").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const checkDirections = async () => {
      await expect.poll(() => page.locator(".builderCallout__shape").evaluateAll((shapes) => shapes.every((element) => {
        const svg = element as SVGSVGElement;
        const label = svg.parentElement!.querySelector<HTMLElement>(".builderLabel")!;
        const rect = label.getBoundingClientRect();
        const origin = svg.getBoundingClientRect();
        const foot = svg.parentElement!.getBoundingClientRect();
        if (getComputedStyle(svg).visibility !== "visible" || rect.left < 4 || rect.right > innerWidth - 4 || rect.top < 4 || rect.bottom > innerHeight - 4) return false;
        const fx = foot.left - origin.left, fy = foot.top - origin.top;
        if (svg.parentElement!.dataset.style === "station") {
          const marker = svg.querySelector<SVGPathElement>(".builderCallout__marker")!;
          const arrow = svg.querySelector<SVGPathElement>(".builderCallout__arrow")!;
          if (!arrow.getAttribute("d")) return false;
          const box = marker.getBBox();
          const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
          const tip = { x: Number(svg.dataset.tipX), y: Number(svg.dataset.tipY) };
          const tx = tip.x - cx, ty = tip.y - cy;
          const dx = fx - cx, dy = fy - cy;
          const text = label.firstElementChild!.getBoundingClientRect();
          const boxLeft = origin.left + box.x, boxRight = boxLeft + box.width;
          return text.left >= rect.left && text.right <= rect.right && (text.right < boxLeft || text.left > boxRight) &&
            tx * dx + ty * dy > 0 && Math.abs(tx * dy - ty * dx) < 0.1;
        }
        const path = svg.querySelector("path")!;
        const d = path.getAttribute("d") ?? "";
        const cornerX = svg.dataset.corner === "left" ? 0 : svg.width.baseVal.value;
        const height = svg.height.baseVal.value;
        const tip = { x: Number(svg.dataset.tipX), y: Number(svg.dataset.tipY) };
        return getComputedStyle(path).fill === "none" && d.startsWith("M") && !d.endsWith("Z") &&
          Math.abs(Math.hypot(fx - tip.x, fy - tip.y) - 5) < 0.1 &&
          Math.abs((tip.x - cornerX) * (fy - height) - (tip.y - height) * (fx - cornerX)) < 0.1;
      }))).toBe(true);
    };
    await checkDirections();
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
    await checkDirections();
    for (const scale of [0.5, 2]) {
      await page.locator(".builderCanvasHost").evaluate((host, scale) => (host as HTMLElement).style.setProperty("--label-scale", String(scale)), scale);
      await checkDirections();
    }
    const foot = await footOnceStill(page.locator(".builderCallout").filter({ hasText: /^Lens on beam$/ }));
    await page.mouse.click(foot.x, foot.y);
    await expect(page.locator(".builderCallout.is-selected")).toHaveCount(1);
    await checkDirections();
    await page.getByRole("button", { name: "QUOP", exact: true }).click();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: /^\.png/ }).click();
    const png = readFileSync((await (await downloaded).path())!).toString("base64");
    const changed = await page.evaluate(async (png) => {
      const source = document.querySelector<HTMLCanvasElement>(".builderCanvasHost canvas")!;
      const rect = source.getBoundingClientRect();
      const scale = source.width / rect.width;
      const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
      const exported = document.createElement("canvas"); exported.width = source.width; exported.height = source.height;
      const context = exported.getContext("2d")!; context.drawImage(image, 0, 0);
      const original = document.createElement("canvas"); original.width = source.width; original.height = source.height;
      const originalContext = original.getContext("2d")!; originalContext.drawImage(source, 0, 0);
      const svg = document.querySelector<SVGSVGElement>(".builderCallout.is-selected .builderCallout__shape")!;
      const origin = svg.getBoundingClientRect();
      const path = svg.querySelector<SVGPathElement>(".builderCallout__arrow") ?? svg.querySelector<SVGPathElement>("path")!;
      const point = path.getPointAtLength(path.getTotalLength() * 0.6);
      const x = Math.round((origin.left - rect.left + point.x) * scale);
      const y = Math.round((origin.top - rect.top + point.y) * scale);
      const a = context.getImageData(x - 2, y - 2, 5, 5).data;
      const b = originalContext.getImageData(x - 2, y - 2, 5, 5).data;
      return a.some((channel, i) => Math.abs(channel - b[i]) > 10);
    }, png);
    expect(changed, "direction decoration appears in exported pixels").toBe(true);
  });
}

test("the default view draws every Theme's labels as callouts, on through a change of Theme", async ({ page }) => {
  const setup = JSON.parse(readFileSync("docs/reviews/station-blueprint-labels/setup.json", "utf8"));
  await page.addInitScript((setup) => {
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.evaluate(() => document.fonts.ready);
  for (const theme of ["Space", "Station", "Blueprint"]) {
    await page.getByRole("button", { name: /^Theme:/ }).click();
    await page.getByRole("menuitemradio", { name: theme, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
    await expect.poll(() => page.locator(".builderCallout").evaluateAll((callouts) => callouts.length === 6 && callouts.every((callout) => {
      const svg = callout.querySelector<SVGSVGElement>(".builderCallout__shape")!;
      const [underline] = svg.querySelectorAll("path");
      const leader = svg.querySelector<SVGPathElement>(".builderCallout__leader")!;
      // empty until the labels are first laid out
      if (!leader.getAttribute("d")) return false;
      const words = callout.querySelector(".builderLabel > span")!.getBoundingClientRect();
      const line = underline.getBoundingClientRect();
      const foot = callout.getBoundingClientRect(), origin = svg.getBoundingClientRect();
      const end = leader.getPointAtLength(leader.getTotalLength());
      return getComputedStyle(callout).visibility === "visible" && getComputedStyle(underline).stroke === getComputedStyle(callout.querySelector(".builderLabel")!).color &&
        line.left <= words.left && line.right >= words.right && line.bottom >= words.bottom &&
        Math.abs(Math.hypot(origin.left + end.x - foot.left, origin.top + end.y - foot.top) - 4) < 0.5;
    }))).toBe(true);
  }
});
