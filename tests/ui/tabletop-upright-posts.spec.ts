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
    await expect(workspace).toHaveScreenshot(`pitched-periscope-${theme.toLowerCase()}.png`, { maxDiffPixelRatio: 0.01 });
    await testInfo.attach("Periscope at rest", { body: await workspace.screenshot(), contentType: "image/png" });

    const lower = page.locator(".builderLabel").filter({ hasText: /^Lower Mirror$/ });
    const foot = await lower.evaluate((element) => {
      const rect = element.closest(".builderCallout")!.getBoundingClientRect();
      return { x: rect.left, y: rect.top };
    });
    await page.mouse.click(foot.x, foot.y);
    await expect(page.getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
    await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveText("Lower Mirror");
    await expect(page.locator(".builderInspector").getByRole("spinbutton", { name: /^Height\b/ })).toHaveValue("100");

    // Coincident pedestals pick the lower Mirror; search reaches the upper one independently.
    await page.keyboard.press("ControlOrMeta+k");
    const search = page.getByTestId("spotlight-input");
    await search.fill("Upper Mirror");
    await search.press("Enter");
    await expect(page.locator(".builderCallout.is-selected .builderLabel")).toHaveText("Upper Mirror");
    await expect(page.locator(".builderInspector").getByRole("spinbutton", { name: /^Height\b/ })).toHaveValue("250");
    await testInfo.attach("Selected upper Mirror", { body: await workspace.screenshot(), contentType: "image/png" });
  });
}
