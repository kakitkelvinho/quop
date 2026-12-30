import { readFileSync } from "node:fs";
import { expect, test } from "./checks";

// About 15 parts in 600 × 300 mm with 33–43 character names, a Beam folded by two mirrors and a fibre: the bench of #464.
const setup = JSON.parse(readFileSync("tests/ui/fixtures/crowded-bench.json", "utf8"));
// A colour nothing else on the table has, so the light's pixels can be told apart under a label.
// Traced light takes its laser's colour (713d314); the Beam's colour still tints the branch it overrides.
setup.components.find((part: { type: string }) => part.type === "laser-source").lightColor = "#ff00ff";
setup.beams[0].color = "#ff00ff";

for (const theme of ["space", "station", "blueprint"] as const) {
  test(`${theme} labels on a crowded bench do not overlap${theme === "space" ? ", cover the Beam or cover parts" : ""}`, { tag: theme === "space" ? "@bothModes" : [] }, async ({ page }, testInfo) => {
    await page.addInitScript(({ setup, theme }) => {
      localStorage.setItem("site-theme", theme);
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
    }, { setup, theme });
    await page.goto("builder/tabletop/");
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    const labels = page.locator(".builderCallout .builderLabel.is-callout");
    await expect(labels).toHaveCount(setup.components.length);
    await expect.poll(() => labels.evaluateAll((elements) => elements.every((element) =>
      (element as HTMLElement).dataset.placement === "auto" &&
      getComputedStyle(element.parentElement!.querySelector(".builderCallout__shape")!).visibility === "visible"))).toBe(true);

    const rects = await labels.evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const text = element.firstElementChild!;
      return {
        name: element.textContent ?? "", x: rect.left, y: rect.top, width: rect.width, height: rect.height,
        textWidth: text.getBoundingClientRect().width, textMaxWidth: getComputedStyle(text).maxWidth,
      };
    }));
    // A name wider than its cap wraps instead of running into its neighbours.
    for (const rect of rects) {
      expect(rect.textMaxWidth, rect.name).toBe("220px");
      expect(rect.textWidth, rect.name).toBeLessThanOrEqual(220.5);
    }
    expect(rects.some((rect) => rect.height > 1.5 * Math.min(...rects.map((other) => other.height))), "a long name wraps").toBe(true);
    const overlaps: string[] = [];
    for (const [index, a] of rects.entries()) {
      for (const b of rects.slice(index + 1)) {
        const area = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
          Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
        if (area > 1) overlaps.push(`${a.name} / ${b.name}`);
      }
    }
    expect(overlaps, "label rectangles that overlap").toEqual([]);

    // Blueprint draws Beams and parts in one ink, so only Space's coloured Beam can be found by its pixels.
    if (theme !== "space") return;
    // The labels are HTML over the canvas, so the canvas still holds the Beam drawn under each of them.
    const { covered, beamPixels, onParts } = await page.evaluate(({ rects, dark }) => {
      const source = document.querySelector<HTMLCanvasElement>(".builderCanvasHost canvas")!;
      const box = source.getBoundingClientRect();
      const scale = source.width / box.width;
      const copy = document.createElement("canvas");
      copy.width = source.width; copy.height = source.height;
      const context = copy.getContext("2d")!;
      context.drawImage(source, 0, 0);
      const pixelsIn = (x: number, y: number, width: number, height: number) => {
        const data = context.getImageData(x, y, width, height).data;
        let beam = 0, part = 0;
        for (let index = 0; index < data.length; index += 4) {
          const [r, g, b] = [data[index], data[index + 1], data[index + 2]];
          // by day the light is pale on a white table, by night a dim glow round a white core
          // (3e8efdc, 3bafbcf), so it is told apart by its magenta hue, not its brightness
          if (r - g > 60 && b - g > 60) beam += 1;
          // the parts are grey and white; the Beam, fibres and lens glass are coloured
          else if (Math.max(r, g, b) > 70 && Math.max(r, g, b) - Math.min(r, g, b) < 40) part += 1;
        }
        return { beam, part, area: data.length / 4 };
      };
      const inside = rects.map((rect) => {
        // inset, so the Beam's glow along a label's edge does not count
        const x = Math.round((rect.x - box.left + 2) * scale), y = Math.round((rect.y - box.top + 2) * scale);
        const width = Math.round((rect.width - 4) * scale), height = Math.round((rect.height - 4) * scale);
        return { name: rect.name, ...pixelsIn(x, y, width, height) };
      });
      return {
        covered: inside.filter((rect) => rect.beam > 4 * scale * scale).map((rect) => rect.name),
        // Only Space by night has a black table, so grey and white pixels there are parts.
        onParts: dark ? inside.filter((rect) => rect.part > 0.02 * rect.area).map((rect) => `${rect.name}: ${Math.round(100 * rect.part / rect.area)}%`) : [],
        beamPixels: pixelsIn(0, 0, copy.width, copy.height).beam,
      };
    }, { rects, dark: testInfo.project.name === "dark" });
    // the colour test finds the Beam at all, so an empty list below means something
    expect(beamPixels).toBeGreaterThan(500);
    expect(covered, "labels lying across the Beam").toEqual([]);
    expect(onParts, "labels lying on parts").toEqual([]);
  });
}
