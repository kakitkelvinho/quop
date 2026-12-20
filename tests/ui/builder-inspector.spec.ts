import type { Page } from "@playwright/test";
import { fromYawPitchRollDeg, toYawPitchRollDeg } from "../../src/components/builder/quaternion";
import { expect, test } from "./checks";

async function openInspector(page: Page, type = "laser-source", heading = "Laser source") {
  await page.addInitScript(({ orientation, type }) => {
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
      version: 23,
      components: [{ id: "laser", type, label: "Source", position: [0, 100, 0], orientation }],
      beams: [], connections: [], frames: [], groups: [],
    }));
  }, { orientation: fromYawPitchRollDeg({ yawDeg: 0, pitchDeg: 0, rollDeg: 0 }), type });
  await page.goto("builder/tabletop/");
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await page.getByRole("button", { name: "Minimise Light" }).click();
  const label = page.locator(".builderLabel").filter({ hasText: /^Source$/ });
  await expect(label).toBeVisible();
  const foot = await label.evaluate((element) => {
    const rect = element.closest(".builderCallout")!.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
  await page.mouse.click(foot.x, foot.y);
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  const inspector = page.locator(".builderInspector");
  const disclosure = inspector.locator("summary").filter({ hasText: /^3D orientation$/ });
  await disclosure.click();
  const pitch = inspector.getByRole("spinbutton", { name: /^Pitch\b/ });
  await pitch.fill("10");
  await pitch.press("Enter");
  if (type === "laser-source") {
    const roll = inspector.getByRole("spinbutton", { name: /^Roll\b/ });
    await roll.fill("20");
    await roll.press("Enter");
  }
  await disclosure.click();
  return inspector;
}

test("Space inspector headings and numeric fields use the theme's label and data fonts", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("site-theme", "space"));
  const inspector = await openInspector(page);
  const labelFont = await inspector.locator(".builderField__label").first().evaluate((element) => getComputedStyle(element).fontFamily);
  const dataFont = await inspector.locator(".builderReadout").first().evaluate((element) => getComputedStyle(element).fontFamily);

  for (const heading of await inspector.locator(".builderInspectorSection__heading").all()) {
    await expect(heading).toHaveCSS("font-family", labelFont);
    await expect(heading).toHaveCSS("font-weight", "400");
    await expect(heading).toHaveCSS("text-transform", "uppercase");
  }
  for (const input of await inspector.locator('input[type="number"]').all()) {
    await expect(input).toHaveCSS("font-family", dataFont);
    await expect(input).toHaveCSS("font-variant-numeric", "tabular-nums");
  }
});

test("placement edits preserve hidden 3D angles and advanced edits survive collapsing", async ({ page }) => {
  const inspector = await openInspector(page);
  const pitch = inspector.getByRole("spinbutton", { name: /^Pitch\b/ });
  await expect(pitch).toBeHidden();
  const rotation = inspector.getByRole("spinbutton", { name: /^Rotation\b/ });
  await rotation.fill("45");
  await rotation.press("Enter");
  const savedAngles = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")!).components[0].orientation);
  await expect.poll(async () => toYawPitchRollDeg(await savedAngles()).yawDeg).toBeCloseTo(45);
  expect(toYawPitchRollDeg(await savedAngles()).pitchDeg).toBeCloseTo(10);
  expect(toYawPitchRollDeg(await savedAngles()).rollDeg).toBeCloseTo(20);

  const disclosure = inspector.locator("summary").filter({ hasText: /^3D orientation$/ });
  await disclosure.focus();
  await disclosure.press("Enter");
  await pitch.fill("15");
  await pitch.press("Enter");
  await disclosure.click();
  await expect(pitch).toBeHidden();
  await inspector.getByRole("spinbutton", { name: /^Height\b/ }).fill("120");
  await inspector.getByRole("spinbutton", { name: /^Height\b/ }).press("Enter");
  await disclosure.click();
  await expect(pitch).toHaveValue("15");
  await expect(rotation).toHaveValue("45");
  await expect(inspector.getByRole("spinbutton", { name: /^Height\b/ })).toHaveValue("120");
});

test("the inspector stays within a narrow viewport and its disclosures remain reachable", async ({ page }) => {
  const inspector = await openInspector(page);
  await page.setViewportSize({ width: 400, height: 900 });
  // at phone width the selection's sheet is folded to its head (444f1e5)
  await page.getByRole("button", { name: "Unfold the inspector" }).click();
  const disclosure = inspector.locator("summary").filter({ hasText: /^3D orientation$/ });
  await disclosure.click();
  await expect(inspector.getByRole("spinbutton", { name: /^Roll\b/ })).toBeVisible();
  const panel = await page.locator(".builderHud__inspector").boundingBox();
  expect(panel!.x).toBeGreaterThanOrEqual(0);
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
});

test("a waveplate keeps its fast axis in Optics and rotation preserves its setting", async ({ page }) => {
  const inspector = await openInspector(page, "waveplate", "Waveplate");
  const axis = inspector.getByRole("slider", { name: /^Fast axis/ });
  await expect(axis).toBeVisible();
  await axis.press("End");
  await expect(axis).toHaveValue("90");
  await inspector.getByRole("button", { name: "Rotate +15° (R)" }).click();
  await inspector.locator("summary").filter({ hasText: /^3D orientation$/ }).click();
  await expect(inspector.getByRole("spinbutton", { name: /^Pitch\b/ })).toBeVisible();
  await expect(inspector.getByRole("spinbutton", { name: /^Roll\b/ })).toHaveCount(0);
  await expect(axis).toHaveValue("90");
  await expect.poll(async () => {
    const orientation = await page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")!).components[0].orientation);
    return toYawPitchRollDeg(orientation).rollDeg;
  }).toBeCloseTo(90);
});

test("the desktop inspector's head has no turning buttons of its own", async ({ page }) => {
  await openInspector(page);
  await expect(page.locator(".builderInspector__headTurn")).toBeHidden();
  await expect(page.locator(".builderInspector").getByRole("button", { name: /^Rotate \+15°/ })).toHaveCount(1);
});
