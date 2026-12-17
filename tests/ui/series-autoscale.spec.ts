import fs from "node:fs/promises";
import { expect, test } from "./checks";

test("autoscale follows the selected series and visible x range in the figure and export", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("plotters/generic-csv-plotter/");
  await page.getByLabel("Choose a CSV, TSV or TXT file").setInputFiles({
    name: "autoscale.csv", mimeType: "text/csv",
    buffer: Buffer.from("x,signal,reference\n0,1000,10000\n1,10,10000\n2,20,10000\n3,30,10000\n4,1000,10000\n"),
  });
  const chart = page.locator(".interactiveChart");
  await chart.getByRole("button", { name: "Search", exact: true }).click();
  const features = page.getByRole("dialog", { name: "Chart features" });
  await features.getByRole("combobox", { name: "Search chart features" }).fill("autoscale");
  await features.getByRole("button", { name: /^Autoscale y/ }).click();
  const picker = chart.getByRole("combobox", { name: "Autoscale series" });
  await picker.selectOption({ label: "signal" });
  await expect(chart.getByLabel("Autoscale padding percent")).toHaveValue("8");
  const zoom = chart.getByRole("group", { name: "Quick chart tools" });
  await zoom.getByRole("button", { name: "Zoom in", exact: true }).click();
  await zoom.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(picker).toHaveValue("0");

  await chart.getByRole("button", { name: "Save figure", exact: true }).click();
  const save = chart.getByRole("group", { name: "Save", exact: true });
  await save.getByRole("radio", { name: "SVG", exact: true }).check();
  async function exportedNumbers() {
    const pending = page.waitForEvent("download");
    await save.getByRole("button", { name: "Save SVG", exact: true }).click();
    const download = await pending;
    const filePath = await download.path();
    if (!filePath) throw new Error("No exported figure");
    const svg = await fs.readFile(filePath, "utf8");
    return page.evaluate((text) => {
      const doc = new DOMParser().parseFromString(text, "image/svg+xml");
      return [...doc.querySelectorAll("text")].map((node) => Number(node.textContent?.replaceAll("−", "-").replace(/[,\s]/g, ""))).filter(Number.isFinite);
    }, svg);
  }
  const signalTicks = await exportedNumbers();
  expect(Math.max(...signalTicks)).toBeLessThan(100);
  expect(Math.max(...signalTicks)).toBeGreaterThanOrEqual(30);
  const xTicks = await chart.getByRole("button", { name: "Edit x-axis scale", exact: true }).boundingBox();
  if (!xTicks) throw new Error("No x ticks");
  await page.mouse.move(xTicks.x + xTicks.width * 0.3, xTicks.y + xTicks.height / 2);
  await page.mouse.down();
  await page.mouse.move(xTicks.x + xTicks.width * 0.8, xTicks.y + xTicks.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(picker).toHaveValue("0");
  expect(Math.max(...await exportedNumbers())).toBeGreaterThan(100);
  await picker.selectOption({ label: "reference" });
  expect(Math.max(...await exportedNumbers())).toBeGreaterThanOrEqual(10000);
  await picker.selectOption("off");
  const manualTicks = await exportedNumbers();
  expect(Math.max(...manualTicks)).toBeGreaterThanOrEqual(10000);
  await zoom.getByRole("button", { name: "Reset zoom", exact: true }).click();
  await expect(picker).toHaveValue("off");
  await picker.selectOption({ label: "signal" });
  await zoom.getByRole("button", { name: "Reset zoom", exact: true }).click();
  await expect(picker).toHaveValue("off");
  await picker.selectOption({ label: "signal" });
  await chart.getByRole("button", { name: "Search", exact: true }).click();
  await features.getByRole("combobox", { name: "Search chart features" }).fill("Scroll zoom");
  await features.getByRole("button", { name: /^Scroll zoom/ }).click();
  await chart.locator("canvas").hover();
  await page.mouse.wheel(0, -100);
  await expect(picker).toHaveValue("off");
});
