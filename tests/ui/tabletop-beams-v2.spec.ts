import { expect, test } from "./checks";

const statusBar = (page: import("@playwright/test").Page) => page.getByRole("toolbar", { name: "Tabletop status" });

test("the plain URL opens the newest view with Beam size, and ?beams=1 keeps the earlier view", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("builder/tabletop/?beams=1");
  await expect(page.locator(".builderCanvasHost")).not.toHaveClass(/is-targetLook/);
  await page.getByRole("button", { name: /^Show: / }).click();
  const show = page.getByRole("toolbar", { name: "Show" });
  await expect(show.getByRole("button", { name: "How many times its real size traced light is drawn" })).toHaveCount(0);

  await page.goto("builder/tabletop/");
  await expect(page.locator(".builderCanvasHost")).toHaveClass(/is-targetLook/);
  await page.getByRole("button", { name: /^Show: / }).click();
  await show.getByRole("button", { name: "How many times its real size traced light is drawn" }).click();
  const slider = page.getByRole("slider", { name: "Beam size" });
  await expect(slider).toBeVisible();
  await expect(statusBar(page)).not.toContainText("beams ×");
  await slider.focus();
  await slider.press("End");
  await expect(statusBar(page)).toContainText("beams ×20");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").beamSize)).toBe(20);
});

test("by default a lit laser draws its light, and a clicked branch saves its overrides only once set", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("builder/tabletop/");
  await expect(page.locator(".builderCanvasHost")).toHaveClass(/is-targetLook/);
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const setup = {
    version: 30,
    components: [
      { id: "laser", type: "laser-source", position: [-150, 100, 0], orientation: [0, 0, 0, 1] },
      { id: "stop", type: "beam-block", position: [150, 100, 0], orientation: [0, 0, 0, 1] },
    ],
    beams: [], connections: [], frames: [], groups: [],
  };
  await page.locator('input[type="file"]').setInputFiles({ name: "branch.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(setup)) });
  await page.getByRole("button", { name: "Replace the table" }).click();
  await page.getByRole("button", { name: "Close Setup JSON" }).click();
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await page.getByRole("button", { name: "Minimise Light" }).click();

  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}"));
  await expect.poll(async () => (await saved()).components?.length).toBe(2);
  const foot = async (name: string) => {
    const box = (await page.locator(".builderLabel").filter({ hasText: new RegExp(`^${name}$`) }).locator("xpath=ancestor::*[contains(@class,'builderCallout')][1]").boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height };
  };
  const [laser, dump] = [await foot("Laser"), await foot("Dump")];
  await page.mouse.click((laser.x + dump.x) / 2, (laser.y + dump.y) / 2);

  await expect(page.getByRole("heading", { name: "Branch" })).toBeVisible();
  await expect(page.locator(".builderInspector")).toContainText("Laser → Dump");
  expect((await saved()).beams).toEqual([]);

  await page.getByRole("button", { name: "Hide this branch" }).click();
  await expect(page.getByRole("button", { name: "Show this branch" })).toBeVisible();
  await expect.poll(async () => (await saved()).beams?.length).toBe(1);
  const [branch] = (await saved()).beams;
  expect(branch.path).toEqual(["laser", "stop"]);
  expect(branch.hidden).toBe(true);

  await page.getByRole("button", { name: "Reset to the laser's light" }).click();
  await expect(page.getByRole("heading", { name: "Branch" })).toBeVisible();
  await expect.poll(async () => (await saved()).beams?.length).toBe(0);
});

test("by default the Light panel lists lasers with switches, Monitors in mW, finds a hidden branch, and lists no routes", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("quop.builder.scene.v1")) return;
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
      version: 30,
      components: [
        { id: "laser", type: "laser-source", label: "Laser", position: [-150, 100, 0], orientation: [0, 0, 0, 1], beamWavelengthNm: 780, powerMw: 20 },
        { id: "stop", type: "beam-block", position: [150, 100, 0], orientation: [0, 0, 0, 1] },
        { id: "mon", type: "monitor", label: "Monitor 1", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
      ],
      beams: [{ id: "b1", path: ["laser", "stop"], color: "#ff8a3d", hidden: true }],
      connections: [], frames: [], groups: [],
    }));
  });
  await page.goto("builder/tabletop/");
  await expect(page.locator(".builderCanvasHost")).toHaveClass(/is-targetLook/);
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  const light = page.getByRole("region", { name: "Light" });
  await expect(light.getByRole("heading", { name: "Lasers" })).toBeVisible();
  await expect(light).toContainText("780 nm · 20 mW");
  await expect(light.getByRole("button", { name: /^Pin route/ })).toHaveCount(0);
  // with the laser's Power set, a Monitor reads the light in mW
  await expect(light.getByRole("button", { name: /^Monitor 1/ })).toContainText("20.0 mW");

  await light.getByRole("button", { name: "1 hidden" }).click();
  await expect(page.getByRole("heading", { name: "Branch" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show this branch" })).toBeVisible();

  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}"));
  const power = light.getByRole("switch", { name: "Laser on" });
  await expect(power).toBeChecked();
  await power.click();
  await expect(power).not.toBeChecked();
  await expect.poll(async () => (await saved()).components?.find((part: { id: string }) => part.id === "laser")?.on).toBe(false);
});
