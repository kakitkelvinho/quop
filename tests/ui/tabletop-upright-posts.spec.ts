import { readFileSync } from "node:fs";
import { expect, test } from "./checks";

for (const theme of ["Space", "Blueprint"] as const) {
  test(`${theme} draws and selects pitched Mirrors on upright posts`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const setup = JSON.parse(readFileSync("tests/ui/fixtures/pitched-periscope.json", "utf8"));
    await page.addInitScript(({ setup, theme }) => {
      localStorage.setItem("site-theme", theme.toLowerCase());
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
    }, { setup, theme });
    await page.goto("builder/tabletop/");
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await page.getByRole("button", { name: "Minimise Light" }).click();
    await expect(page.locator(".builderLabel")).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);
    const upper = page.locator(".builderLabel").filter({ hasText: /^Upper Mirror$/ });
    await expect(upper).toBeVisible();
    const workspace = page.locator(".builderWorkspace");
    await expect(workspace).toHaveScreenshot(`pitched-periscope-${theme.toLowerCase()}.png`, { maxDiffPixelRatio: 0.001 });
    await testInfo.attach("Periscope at rest", { body: await workspace.screenshot(), contentType: "image/png" });
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
    await expect(workspace).toHaveScreenshot(`pitched-periscope-top-${theme.toLowerCase()}.png`, { maxDiffPixelRatio: 0.001 });

    const lower = page.locator(".builderLabel").filter({ hasText: /^Lower Mirror$/ });
    const foot = await lower.evaluate((element) => {
      const rect = element.closest(".builderCallout")!.getBoundingClientRect();
      return { x: rect.left, y: rect.top };
    });
    const otherFoot = await upper.evaluate((element) => {
      const rect = element.closest(".builderCallout")!.getBoundingClientRect();
      return { x: rect.left, y: rect.top };
    });
    expect(Math.hypot(foot.x - otherFoot.x, foot.y - otherFoot.y)).toBeGreaterThan(20);
    await page.mouse.click(foot.x, foot.y);
    await expect(page.getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
    await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveText("Lower Mirror");
    await expect(page.locator(".builderInspector").getByRole("spinbutton", { name: /^Height\b/ })).toHaveValue("100");

    await page.keyboard.press("ControlOrMeta+k");
    const search = page.getByTestId("spotlight-input");
    await search.fill("Upper Mirror");
    await search.press("Enter");
    await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveText("Upper Mirror");
    await expect(page.locator(".builderInspector").getByRole("spinbutton", { name: /^Height\b/ })).toHaveValue("250");
    const upperFoot = await upper.evaluate((element) => {
      const rect = element.closest(".builderCallout")!.getBoundingClientRect();
      return { x: rect.left, y: rect.top };
    });
    await page.keyboard.press("Escape");
    await page.mouse.click(upperFoot.x, upperFoot.y);
    await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveText("Upper Mirror");
    await testInfo.attach("Selected upper Mirror", { body: await workspace.screenshot(), contentType: "image/png" });
  });
}

for (const theme of ["Space", "Blueprint"] as const) {
  test(`${theme} keeps the dedicated Periscope on its RS99 support`, async ({ page }) => {
    test.setTimeout(90_000);
    const setup = JSON.parse(readFileSync("docs/reviews/periscope-one-part/setup.json", "utf8"));
    setup.components = setup.components.filter((part: { id: string }) => ["laser", "p0", "dump"].includes(part.id));
    setup.beams = setup.beams.filter((beam: { id: string }) => beam.id === "b1");
    await page.addInitScript(({ setup, theme }) => {
      localStorage.setItem("site-theme", theme.toLowerCase());
      localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
    }, { setup, theme });
    await page.goto("builder/tabletop/");
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await page.getByRole("button", { name: "Minimise Light" }).click();
    await expect(page.locator(".builderLabel")).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".builderWorkspace")).toHaveScreenshot(`native-periscope-${theme.toLowerCase()}.png`, { maxDiffPixelRatio: 0.001 });
    const foot = await page.locator(".builderLabel").filter({ hasText: /^Periscope$/ }).evaluate((element) => {
      const rect = element.closest(".builderCallout")!.getBoundingClientRect();
      return { x: rect.left, y: rect.top };
    });
    await page.mouse.click(foot.x, foot.y);
    await expect(page.getByRole("heading", { name: "Periscope", exact: true, level: 2 })).toBeVisible();
    await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveText("Periscope");
  });
}

test("target look keeps the transferred mirror supports and quiet labels", async ({ page }) => {
  const setup = JSON.parse(readFileSync("tests/ui/fixtures/pitched-periscope.json", "utf8"));
  await page.addInitScript((setup) => {
    localStorage.setItem("site-theme", "station");
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/?look=target");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.getByRole("button", { name: "Minimise Light" }).click();
  await expect(page.locator(".builderCanvasHost")).toHaveClass(/is-targetLook/);
  await expect(page.locator(".builderLabel")).toHaveCount(4);
  const readFeet = () => page.locator(".builderCallout").filter({ hasText: /^(Upper|Lower) Mirror$/ }).evaluateAll((labels) => labels.map((label) => {
    const rect = label.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  }));
  await expect.poll(async () => {
    const feet = await readFeet();
    return feet.length === 2 ? Math.hypot(feet[0].x - feet[1].x, feet[0].y - feet[1].y) : 0;
  }).toBeGreaterThan(20);
  const feet = await readFeet();
  await page.mouse.click(feet[0].x, feet[0].y);
  await expect(page.getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
  await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveCount(1);
});
