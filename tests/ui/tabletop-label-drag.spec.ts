import { readFileSync } from "node:fs";
import { expect, test } from "./checks";

for (const theme of ["station", "blueprint", "space"] as const) {
  test(`${theme} labels drag independently, reset and never change the saved Setup`, async ({ page }) => {
    const setup = JSON.parse(readFileSync("docs/reviews/station-blueprint-labels/setup.json", "utf8"));
    await page.addInitScript(({ setup, theme }) => {
      localStorage.setItem("site-theme", theme);
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
    }, { setup, theme });
    await page.goto("builder/tabletop/");
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    if (theme === "station") await page.getByRole("button", { name: "Group parts", exact: true }).click();
    const label = page.getByRole("button", { name: "Move Lens on beam label", exact: true });
    await expect(label).toHaveAttribute("data-placement", "auto");
    // the page saves the old fixture again in today's version soon after it opens
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")!).version)).toBeGreaterThan(setup.version);
    const saved = await page.evaluate(() => localStorage.getItem("quop.builder.scene.v1"));
    const foot = await label.evaluate((element) => { const r = element.closest(".builderCallout")!.getBoundingClientRect(); return { x: r.left, y: r.top }; });
    const original = (await label.boundingBox())!;
    await page.mouse.move(original.x + original.width / 2, original.y + original.height / 2);
    await page.mouse.down();
    await page.mouse.move(original.x + original.width / 2 + 100, original.y + original.height / 2 - 70, { steps: 8 });
    await page.mouse.up();
    await expect(label).toHaveAttribute("data-placement", "manual");
    await expect.poll(async () => Math.round((await label.boundingBox())!.x - original.x)).toBe(100);
    await expect.poll(async () => Math.round((await label.boundingBox())!.y - original.y)).toBe(-70);
    const afterFoot = await label.evaluate((element) => { const r = element.closest(".builderCallout")!.getBoundingClientRect(); return { x: r.left, y: r.top }; });
    expect(afterFoot).toEqual(foot);
    await expect(page.locator(".builderCallout.is-selected")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("quop.builder.scene.v1"))).toBe(saved);
    await expect(page.locator('.builderLabel[data-placement="manual"]')).toHaveCount(1);
    await label.press("ArrowRight");
    await expect.poll(async () => Math.round((await label.boundingBox())!.x - original.x)).toBe(105);
    expect(await page.evaluate(() => localStorage.getItem("quop.builder.scene.v1"))).toBe(saved);
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
    await expect(label).toHaveAttribute("data-placement", "manual");
    await label.dblclick();
    await expect(label).toHaveAttribute("data-placement", "auto");
    const reset = (await label.boundingBox())!;
    await page.mouse.move(reset.x + reset.width / 2, reset.y + reset.height / 2);
    await page.mouse.down();
    await page.mouse.move(reset.x + reset.width / 2 - 80, reset.y + reset.height / 2 + 50, { steps: 5 });
    await label.press("Escape");
    await page.mouse.up();
    await expect(label).toHaveAttribute("data-placement", "auto");
    await label.press("ArrowLeft");
    await expect(label).toHaveAttribute("data-placement", "manual");
    await page.reload();
    await expect(label).toHaveAttribute("data-placement", "auto");
    await expect(page.locator('.builderLabel[data-placement="manual"]')).toHaveCount(0);
  });
}

test("waiting Mirrors leave no stray blue aiming circle", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const setup = JSON.parse(readFileSync("docs/reviews/station-blueprint-labels/setup.json", "utf8"));
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "station");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.getByText("Mirror off beam: waiting for light")).toBeVisible();
  await expect(page.getByRole("button", { name: "Move Mirror off beam label", exact: true })).toHaveAttribute("data-placement", "auto");
  await expect.poll(() => page.evaluate(() => {
    const source = document.querySelector<HTMLCanvasElement>(".builderCanvasHost canvas")!;
    const canvas = document.createElement("canvas"); canvas.width = source.width; canvas.height = source.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(source, 0, 0);
    const rect = source.getBoundingClientRect(), scale = source.width / rect.width;
    const data = ctx.getImageData((532 - rect.left) * scale, (359 - rect.top) * scale, 22 * scale, 15 * scale).data;
    let blue = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 2] > data[i] * 1.3 && data[i + 2] > data[i + 1] * 1.1) blue++;
    return blue;
  })).toBe(0);
});
