import { expect, test } from "./checks";
import { readFileSync } from "node:fs";

const statusBar = (page: import("@playwright/test").Page) => page.getByRole("toolbar", { name: "Tabletop status" });

test("what's new appears once", { tag: "@bothModes" }, async ({ page }) => {
  await page.goto("builder/tabletop/");
  const card = page.getByRole("region", { name: "See the beam on a Monitor" });
  await expect(card).toBeVisible();
  const gotItColors = await card.getByRole("button", { name: "Got it" }).evaluate((button) => {
    const style = getComputedStyle(button);
    return { background: style.backgroundColor, text: style.color };
  });
  expect(gotItColors.text).not.toBe(gotItColors.background);
  await expect(card.getByRole("button", { name: "Use earlier view" })).toHaveCount(0);
  await card.getByRole("button", { name: "Got it" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(card).toHaveCount(0);
});

test("mode hints move to the bar and Select shows at rest", async ({ page }) => {
  await page.goto("builder/tabletop/");
  const bar = statusBar(page);
  await expect(bar.locator(".builderStatusBar__mode")).toContainText("Select");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("complementary", { name: "Parts" }).getByRole("button", { name: "Laser source" }).click();
  await expect(bar.locator(".builderStatusBar__mode")).toContainText("place");
  await expect(bar.locator(".builderStatusBar__mode kbd")).toContainText(["Click", "Esc"]);
});

test("a part is picked even when its picture arrives during the press", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  // the list keeps its drawn icons, so the swap can be timed
  await parts.getByRole("button", { name: "Parts view" }).click();
  await parts.getByRole("menuitemradio", { name: "List" }).click();
  const part = parts.getByRole("button", { name: "Laser source" });
  const box = (await part.locator("svg").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await part.locator("svg").evaluate((icon) => icon.replaceWith(document.createElement("img")));
  await page.mouse.up();
  await expect(statusBar(page).locator(".builderStatusBar__mode")).toContainText("place");
});

test("checks popover closes with Esc and selects its Component", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const setup = {
    version: 21,
    components: [
      { id: "laser", type: "laser-source", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
      { id: "stop", type: "beam-block", position: [200, 100, 0], orientation: [0, 0, 0, 1] },
    ],
    beams: [], connections: [], frames: [], groups: [],
  };
  await page.locator('input[type="file"]').setInputFiles({ name: "blocked.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(setup)) });
  await page.getByRole("button", { name: "Replace the table" }).click();
  const checks = statusBar(page).getByRole("button", { name: /check/ });
  await expect(checks).toHaveAccessibleName("1 check");
  await checks.hover();
  await expect(page.getByRole("dialog", { name: "Checks" })).toContainText("Blocked by stop");
  await checks.click();
  await expect(page.getByRole("dialog", { name: "Checks" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Checks" })).toHaveCount(0);
  await checks.click();
  await page.getByRole("dialog", { name: "Checks" }).getByRole("button", { name: "Blocked by stop" }).click();
  await expect(page.locator(".builderInspector")).toContainText("Beam block");
  await expect(page.getByRole("dialog", { name: "Checks" })).toHaveCount(0);
});

test("the 400 px bar has no wrapping or overlapping controls", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto("builder/tabletop/");
  const bar = statusBar(page);
  await expect(bar).toBeVisible();
  await expect(bar.locator(".builderStatusBar__mode")).toBeHidden();
  const measure = () => bar.evaluate((element) => ({
    width: element.getBoundingClientRect().width,
    height: element.getBoundingClientRect().height,
    children: [...element.children].filter((child) => getComputedStyle(child).display !== "none" && child.getBoundingClientRect().width > 0).map((child) => ({
      left: child.getBoundingClientRect().left,
      right: child.getBoundingClientRect().right,
      height: child.getBoundingClientRect().height,
    })),
  }));
  const geometry = await measure();
  expect(geometry.width).toBe(400);
  for (let at = 1; at < geometry.children.length; at++) expect(geometry.children[at].left).toBeGreaterThanOrEqual(geometry.children[at - 1].right - 1);
  expect(geometry.children.every((child) => child.height <= geometry.height)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
});

test("an upgraded Setup keeps its notice in the bar", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "setup-v1.json", mimeType: "application/json",
    buffer: readFileSync("src/components/builder/setup-fixtures/setup-v1.json"),
  });
  await page.getByRole("button", { name: "Replace the table" }).click();
  await expect(statusBar(page).locator(".builderStatusBar__upgrade")).toContainText("Upgraded");
  await expect(statusBar(page).locator(".builderStatusBar__upgrade")).toHaveAttribute("aria-label", /This file was upgraded/);
});

test("the theme menu opens upward, switches to Space and persists across pages", async ({ page }) => {
  await page.goto("builder/tabletop/");
  const trigger = statusBar(page).getByRole("button", { name: /^Theme:/ });
  await expect(trigger).toHaveAccessibleName("Theme: Station");
  await trigger.click();
  const menu = page.getByRole("menu", { name: "Theme" });
  const [menuBox, triggerBox] = [await menu.boundingBox(), await trigger.boundingBox()];
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(triggerBox!.y);
  await expect(menu.getByRole("menuitemradio", { name: "Station" })).toHaveAttribute("aria-checked", "true");
  await menu.getByRole("menuitemradio", { name: "Space" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");
  await page.reload();
  await expect(statusBar(page).getByRole("button", { name: "Theme: Space" })).toBeVisible();
  await page.goto("calculators/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");
});

test("a theme saved as 2001 opens as Space", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => localStorage.setItem("site-theme", "2001"));
  await page.goto("builder/tabletop/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");
  expect(await page.evaluate(() => localStorage.getItem("site-theme"))).toBe("space");
});

test("saved preferences migrate without resetting night mode or the Space theme", { tag: "@bothModes" }, async ({ page }, testInfo) => {
  await page.goto("./");
  await page.evaluate(() => {
    localStorage.setItem(["theme", "preference"].join("-"), "dark");
    localStorage.setItem(["builder", "look"].join("-"), "2001");
  });
  await page.goto("builder/tabletop/");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");
  await expect(statusBar(page).getByRole("button", { name: "Theme: Space" })).toBeVisible();
  const saved = await page.evaluate(() => ({
    mode: localStorage.getItem("mode-preference"),
    theme: localStorage.getItem("site-theme"),
    oldMode: localStorage.getItem(["theme", "preference"].join("-")),
    oldTheme: localStorage.getItem(["builder", "look"].join("-")),
  }));
  expect(saved).toEqual({ mode: "dark", theme: "space", oldMode: null, oldTheme: null });
  await page.goto("calculators/");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "space");
  await page.evaluate(() => localStorage.removeItem("mode-preference"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", testInfo.project.name);
});
