import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { cpus } from "node:os";
import { settleAims } from "../src/components/builder/aim-settling.ts";
import { traceScene } from "../src/components/builder/trace-scene.ts";
import { newComponent, SCENE_VERSION } from "../src/components/builder/types.ts";

const components = [];
for (let lane = 0; lane < 50; lane++) {
  const z = Math.floor(lane / 5) * 150;
  const offsetX = (lane % 5) * 1000;
  const part = (type, suffix, x, offsetZ = 0, extra = {}) => ({
    ...newComponent(type, `${suffix}-${lane}`, x + offsetX, z + offsetZ), label: `${suffix} ${lane}`, ...extra,
  });
  components.push(
    part("laser-source", "laser", 0),
    ...[1, 2, 3, 4, 5, 6].map((index) => part("filter", `window${index}`, index * 70)),
    part("mirror-mount", "mirror", 500, 0, { aim: `fold-${lane}` }),
    part("mirror-mount", "fold", 500, 70, { aim: `detector-${lane}` }),
    part("photodiode", "detector", 650, 70),
  );
}
const setup = settleAims({ version: SCENE_VERSION, components, beams: [], connections: [], frames: [], groups: [] }).scene;
assert.equal(setup.components.length, 500);
const quantile = (values, share) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))];
const summary = (values) => ({ medianMs: quantile(values, 0.5), p95Ms: quantile(values, 0.95), maxMs: Math.max(...values) });
const environment = { node: process.version, cpu: cpus()[0].model, logicalCpus: cpus().length, components: 500, lasers: 50 };

if (!process.argv[2]) {
  const samples = [];
  for (let frame = 0; frame < 35; frame++) {
    const moved = { ...setup, components: setup.components.map((part) => part.id === "laser-26"
      ? { ...part, position: [part.position[0] + (frame % 10), part.position[1], part.position[2]] } : part) };
    const start = performance.now();
    const settled = settleAims(moved);
    const trace = traceScene(settled.scene);
    const elapsed = performance.now() - start;
    assert.equal(trace.trees.flatMap((tree) => tree.segments).filter((segment) => segment.toId?.startsWith("detector-")).length, 50);
    if (frame >= 5) samples.push(elapsed);
  }
  console.log(JSON.stringify({ ...environment, measurement: "CPU settleAims + traceScene per edit; excludes browser rendering", warmup: 5, samples: samples.length, ...summary(samples) }, null, 2));
} else {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--font-render-hinting=none"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await page.addInitScript((setup) => {
      localStorage.setItem("site-theme", "blueprint");
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
    }, setup);
    await page.goto(`${process.argv[2].replace(/\/$/, "")}/builder/tabletop/`);
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await page.getByRole("menuitem", { name: /Fit/ }).click();
    await page.keyboard.press("ControlOrMeta+k");
    const search = page.getByTestId("spotlight-input");
    await search.fill("laser 26");
    await search.press("Enter");
    const selected = page.locator(".builderCallout.is-selected").filter({ hasText: /^laser 26$/ });
    await selected.waitFor({ state: "attached" });
    const foot = await selected.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left, y: rect.top };
    });
    for (const button of await page.getByRole("button", { name: /^Minimise / }).all()) {
      if (await button.isVisible()) await button.click();
    }
    await page.keyboard.press("ControlOrMeta+k");
    await search.fill("hide labels");
    await search.press("Enter");
    await page.locator(".builderCallout").first().waitFor({ state: "detached" });
    assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, foot), "CANVAS", "The drag must reach the canvas rather than a floating control");
    const canvasBox = await page.locator(".builderCanvasHost canvas").boundingBox();
    assert.ok(canvasBox && foot.x > canvasBox.x && foot.x < canvasBox.x + canvasBox.width && foot.y > canvasBox.y && foot.y < canvasBox.y + canvasBox.height,
      `Selected Component foot is outside the canvas: ${JSON.stringify({ foot, canvasBox })}`);
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")).components.find((part) => part.id === "laser-26").position);
    await page.mouse.move(foot.x, foot.y);
    await page.mouse.down();
    await page.evaluate(() => {
      window.dragFrames = [];
      window.dragActive = true;
      let previous = performance.now();
      const frame = (now) => {
        window.dragFrames.push(now - previous);
        previous = now;
        if (window.dragActive) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    const inputTimes = [];
    for (let step = 1; step <= 30; step++) {
      const start = performance.now();
      await page.mouse.move(foot.x + step * 2, foot.y - step);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
      inputTimes.push(performance.now() - start);
    }
    await page.mouse.up();
    const frames = await page.evaluate(() => { window.dragActive = false; return window.dragFrames; });
    await page.waitForFunction((before) => {
      const after = JSON.parse(localStorage.getItem("quop.builder.scene.v1")).components.find((part) => part.id === "laser-26").position;
      return after.some((value, axis) => value !== before[axis]);
    }, before);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")).components.find((part) => part.id === "laser-26").position);
    console.log(JSON.stringify({ ...environment, measurement: "Browser Laser source drag; Blueprint top view, labels off, headless Chromium, software WebGL, 1280x900", chromium: browser.version(), steps: 30, before, after, frameIntervals: summary(frames), mouseMoveAndNextFrame: summary(inputTimes) }, null, 2));
  } finally {
    await browser.close();
  }
}
