import type { Page } from "@playwright/test";
import { expect, test } from "./checks";

type Part = { id: string; type: string; label?: string; position: number[]; orientation?: number[]; [field: string]: unknown };

const AFTER_LENS: Part[] = [
  { id: "laser", type: "laser-source", label: "Laser", position: [-300, 100, 0], beamWaistMm: 1, beamWavelengthNm: 780 },
  { id: "l1", type: "lens", label: "L1", position: [-100, 100, 0], focalLength: 150 },
  { id: "mon", type: "monitor", label: "Monitor 1", position: [20, 100, 0] },
  { id: "pd", type: "photodiode", label: "PD", position: [250, 100, 0] },
];

// Both arms of a Mach–Zehnder reach the second cube by equal paths.
const MACH_ZEHNDER: Part[] = [
  { id: "laser", type: "laser-source", label: "Laser", position: [0, 100, 0] },
  { id: "bs1", type: "beam-splitter", label: "BS1", position: [200, 100, 0], aim: "m2" },
  { id: "m1", type: "mirror-mount", label: "M1", position: [400, 100, 0], aim: "bs2" },
  { id: "m2", type: "mirror-mount", label: "M2", position: [200, 100, -200], aim: "bs2" },
  { id: "bs2", type: "beam-splitter", label: "BS2", position: [400, 100, -200], aim: "pd" },
  { id: "pd", type: "photodiode", label: "PD", position: [600, 100, -200] },
  { id: "mon", type: "monitor", label: "Monitor 1", position: [500, 100, -200] },
];

async function openMonitor(page: Page, parts: Part[], theme: string) {
  await page.addInitScript(({ parts, theme }) => {
    localStorage.setItem("site-theme", theme);
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
      version: 28,
      components: parts.map((part) => ({ orientation: [0, 0, 0, 1], ...part })),
      beams: [], connections: [], frames: [], groups: [],
    }));
  }, { parts, theme });
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await page.getByRole("button", { name: "Minimise Light" }).click();
  const label = page.locator(".builderLabel").filter({ hasText: /^Monitor 1$/ });
  await expect(label).toBeVisible();
  const foot = await label.evaluate((element) => {
    const rect = element.closest(".builderCallout")!.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
  await page.mouse.click(foot.x, foot.y);
  await expect(page.getByRole("heading", { name: "Monitor", exact: true })).toBeVisible();
  return page.getByLabel("Light on the Monitor");
}

for (const theme of ["station", "blueprint"]) {
  test.describe(`Monitor (${theme})`, () => {
    test("after a lens, reads the focus it is heading for", async ({ page }) => {
      const view = await openMonitor(page, AFTER_LENS, theme);
      // f = 150 mm on a 1 mm waist at 780 nm focuses to λf/(πw) = 37.2 µm, 30 mm past the Monitor.
      await expect(view.locator("dd").filter({ hasText: /^w₀ 37\.2 µm, 30\.\d mm ahead$/ })).toBeVisible();
      await expect(view.locator("dd").filter({ hasText: /converging/ })).toBeVisible();
      await expect(view.locator("canvas")).toBeVisible();
      await expect(view.getByText(/^x profile · wx = /)).toBeVisible();
    });

    test("where two arms meet, reads both with Δ and overlap", async ({ page }) => {
      const view = await openMonitor(page, MACH_ZEHNDER, theme);
      await expect(view.locator("summary")).toHaveText([/^⊙ via M1 · 25\.0%/, /^⊙ via M2 · 25\.0%/]);
      await expect(view.getByText("via M1 ↔ via M2: Δ path 0 mm · Δ t 0 ps · overlap 100%")).toBeVisible();
    });
  });
}

test("Show → Monitors hides them from the table, and the Light panel lists them", async ({ page }) => {
  await page.addInitScript((parts) => {
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
      version: 28,
      components: parts.map((part) => ({ orientation: [0, 0, 0, 1], ...part })),
      beams: [], connections: [], frames: [], groups: [],
    }));
  }, AFTER_LENS);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.getByRole("region", { name: "Monitors" }).getByRole("button", { name: /^Monitor 1\b/ })).toContainText("100% · r");
  const label = page.locator(".builderLabel").filter({ hasText: /^Monitor 1$/ });
  await expect(label).toBeVisible();
  await page.getByRole("button", { name: /^Show: / }).click();
  await page.getByRole("toolbar", { name: "Show" }).getByRole("button", { name: "Monitors on the table and in a PNG" }).click();
  await expect(label).toHaveCount(0);
});

test("a laser switched off leaves its Monitor dark, and stays off after a reload", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript((parts) => {
    if (localStorage.getItem("quop.builder.scene.v1")) return;
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
      version: 29,
      components: parts.map((part) => ({ orientation: [0, 0, 0, 1], ...part })),
      beams: [], connections: [], frames: [], groups: [],
    }));
  }, AFTER_LENS);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  const row = page.getByRole("region", { name: "Monitors" }).getByRole("button", { name: /^Monitor 1\b/ });
  await expect(row).toContainText("100% · r");
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  const label = page.locator(".builderLabel").filter({ hasText: /^Laser$/ });
  const foot = await label.evaluate((element) => {
    const rect = element.closest(".builderCallout")!.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
  await page.mouse.click(foot.x, foot.y);
  await expect(page.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();
  const laser = page.getByRole("group", { name: "Laser", exact: true });
  await laser.getByRole("button", { name: "Off" }).click();
  await expect(laser.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true");
  await expect(row).toContainText("no light here");
  await page.reload();
  await expect(page.getByRole("region", { name: "Monitors" }).getByRole("button", { name: /^Monitor 1\b/ })).toContainText("no light here");
  // the rocker on the laser's housing switches it back on, without selecting it first
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  const anchor = (name: string) => page.locator(".builderLabel").filter({ hasText: new RegExp(`^${name}$`) })
    .evaluate((element) => { const rect = element.closest(".builderCallout")!.getBoundingClientRect(); return { x: rect.left, y: rect.top }; });
  // top view is orthographic, so screen x is linear in table x: two parts on the axis fix the map
  const [monitor, pd] = [await anchor("Monitor 1"), await anchor("PD")];
  const pxPerMm = (pd.x - monitor.x) / (250 - 20);
  const switchXMm = -300 - 96 / 2 + 22;
  const target = { x: monitor.x + (switchXMm - 20) * pxPerMm, y: monitor.y };
  await page.mouse.click(target.x, target.y);
  await expect(page.getByRole("region", { name: "Monitors" }).getByRole("button", { name: /^Monitor 1\b/ })).toContainText("100% · r");
  await expect(page.getByRole("heading", { name: "Laser source", exact: true })).toBeHidden();
});
