import { expect, footOnceStill, shownMessage, test } from "./checks";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

import { SCENE_VERSION } from "../../src/components/builder/scene-model";

async function partFoot(label: import("@playwright/test").Locator) {
  return label.evaluate((element) => {
    const rect = element.closest(".builderCallout")!.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
}

async function clickPart(page: Page, index: number) {
  const foot = await partFoot(page.locator(".builderLabel").nth(index));
  await page.mouse.click(foot.x, foot.y);
}

async function clickLabeledPart(page: Page, label: string) {
  const foot = await partFoot(page.locator(".builderLabel").filter({ hasText: label }));
  await page.mouse.click(foot.x, foot.y);
}

async function topView(page: Page) {
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
}

test("Group mode picks with plain clicks and additive box drags, then restores normal clicks", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await topView(page);

  const groups = page.locator('[data-slot="groups"]');
  const mode = page.getByRole("toolbar", { name: "Tabletop status" }).locator(".builderStatusBar__mode");
  await groups.click();
  await expect(mode).toContainText("Click pick");
  await expect(mode).toContainText("Drag box");
  await clickPart(page, 0);
  await clickPart(page, 8);
  await expect(page.getByRole("heading", { name: "2 parts selected" })).toBeVisible();
  await clickPart(page, 0);
  await expect(page.getByRole("heading", { name: "2 parts selected" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(mode).toContainText("Select");
  await clickPart(page, 0);
  await expect(page.getByRole("heading", { name: "2 parts selected" })).toHaveCount(0);

  await groups.click();
  const { x, y } = await partFoot(page.locator(".builderLabel").nth(8));
  await page.mouse.move(x - 24, y - 24);
  await page.mouse.down();
  await page.mouse.move(x + 24, y + 24, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "2 parts selected" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(mode).toContainText("Select");
  await expect(groups.locator(".builderRail__count")).toHaveText("1");
  await clickPart(page, 2);
  await expect(page.getByRole("heading", { name: "2 parts selected" })).toHaveCount(0);
});

test("a hand-drawn Beam keeps its width, opacity and arrow controls, and Add stops ends when another is picked", async ({ page }) => {
  const setup = readFileSync("src/components/builder/setup-fixtures/setup-v1.json", "utf8");
  await page.addInitScript((setup) => localStorage.setItem("quop.builder.scene.v1", setup), setup);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  const rows = page.getByRole("region", { name: "Drawn" }).locator(".builderLightList__drawnRow > button:first-child");
  await rows.first().click();
  await page.locator(".builderInspector").getByText("Appearance", { exact: true }).click();
  const width = page.getByRole("slider", { name: /Width/ });
  const opacity = page.getByRole("slider", { name: /Opacity/ });
  await width.press("End");
  await expect(width).toHaveValue("10");
  await opacity.press("Home");
  await expect(opacity).toHaveValue("0.1");
  const arrowOff = page.getByRole("group", { name: "Direction arrow" }).getByRole("button", { name: "Off" });
  await arrowOff.click();
  await expect(arrowOff).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Add stops" }).click();
  await expect(page.getByRole("button", { name: "Done adding stops" })).toBeVisible();
  await rows.nth(1).click();
  await expect(page.getByRole("button", { name: "Add stops" })).toBeVisible();
});

test("Flip in the panel acts on the selected Mirror without dismissing it", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await topView(page);
  await page.getByRole("button", { name: "Minimise Light" }).click();
  await clickLabeledPart(page, "Mirror");
  const hint = page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Flip F" });
  await expect(hint).toBeVisible();
  await hint.click();
  await expect(page.getByRole("heading", { name: "Mirror" })).toBeVisible();
  await expect(hint).toBeVisible();
});

test("a click on a part's name selects the part and does not count as moving the name", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await topView(page);
  const name = page.getByRole("button", { name: "Move Mirror label", exact: true });
  // names find their places a moment after the view stops, so a press can land where the name just was
  await expect(async () => {
    await name.hover();
    const box = (await name.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 2, y + 1);
    await page.mouse.up();
    await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Mirror" })).toBeVisible({ timeout: 5000 });
  }).toPass();
  await expect(name).toHaveAttribute("data-placement", "auto");
});

test("Pick on table re-aims a Mirror and Esc cancels without changing it", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await topView(page);
  await page.getByRole("button", { name: "Minimise Light" }).click();
  await clickLabeledPart(page, "Mirror");
  const aim = page.getByRole("combobox", { name: "Aim reflected light at" });
  await expect(aim).toHaveValue("pd-ref");
  const pick = page.getByRole("button", { name: "Pick on table" });
  await pick.click();
  await expect(page.getByRole("button", { name: /Picking/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("toolbar", { name: "Tabletop status" })).toContainText("target");
  await page.keyboard.press("Escape");
  await expect(pick).toBeVisible();
  await expect(aim).toHaveValue("pd-ref");
  await aim.selectOption("spectrometer-1");
  await expect(aim).toHaveValue("spectrometer-1");
  await pick.click();
  await clickLabeledPart(page, "PD");
  await expect(aim).toHaveValue("pd-ref");
  await expect(page.getByRole("heading", { name: "Mirror" })).toBeVisible();
  await shownMessage(page, /^Aimed at PD\.$/m);
});

test("switching drawing tools discards the previous draft", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await topView(page);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("complementary", { name: "Parts" }).getByRole("button", { name: "Beam", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New beam" })).toBeVisible();

  // The example has labelled parts; click one to leave an unfinished beam.
  await clickPart(page, 0);
  await expect(page.getByText("1 stop", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Draw a frame" }).click();
  await expect(page.getByRole("heading", { name: "New beam" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Stop drawing the frame" })).toBeVisible();
  await page.getByRole("button", { name: "Stop adding" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("complementary", { name: "Parts" }).getByRole("button", { name: "Cable", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New fibre" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop drawing the frame" })).toBeHidden();
  await clickPart(page, 0);
  await expect(page.getByText(/From /)).toBeVisible();
  await clickPart(page, 1);
  await expect(page.getByRole("heading", { name: "New fibre" })).toBeHidden();
  await shownMessage(page, /^Fibre added\.$/m);
});

test("Escape cancels Place before closing Parts", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  const kind = parts.getByRole("button", { name: "Laser source" });
  await kind.click();
  await expect(kind).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(kind).toHaveAttribute("aria-pressed", "false");
  await expect(parts).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(parts).toBeHidden();
});

test("placing one part keeps Parts open and saves one component", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /Clear: Empty the table/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  const kind = parts.getByRole("button", { name: "Laser source" });
  await kind.click();
  const canvas = await page.locator(".builderCanvasHost canvas").boundingBox();
  expect(canvas).not.toBeNull();
  await page.mouse.click(canvas!.x + canvas!.width / 2, canvas!.y + canvas!.height / 2);
  await expect(kind).toHaveAttribute("aria-pressed", "false");
  await expect(parts).toBeVisible();
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const json = page.getByRole("textbox", { name: "The setup, as JSON" });
  await expect.poll(async () => JSON.parse(await json.inputValue()).components.length).toBe(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => JSON.parse(await json.inputValue()).components.length).toBe(0);
});

test("clearing the setup cancels a drawing tool", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Draw a frame" }).click();
  await expect(page.getByRole("button", { name: "Stop drawing the frame" })).toBeVisible();
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /Clear: Empty the table/ }).click();
  await expect(page.getByRole("button", { name: "Stop drawing the frame" })).toBeHidden();
  await shownMessage(page, /^Table cleared\. ⌘Z undoes\.$/m);
});

test("replacing the setup clears Place", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const kind = page.getByRole("complementary", { name: "Parts" }).getByRole("button", { name: "Laser source" });
  await kind.click();
  await expect(kind).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const json = page.getByRole("textbox", { name: "The setup, as JSON" });
  const original = JSON.parse(await json.inputValue());
  await page.locator('input[type="file"]').setInputFiles({
    name: "empty.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...original, components: [], beams: [], connections: [] })),
  });
  await page.getByRole("button", { name: "Replace the table" }).click();
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
  await expect.poll(async () => JSON.parse(await json.inputValue()).components.length).toBe(0);
});

test("Show → Lengths labels the distance traced light runs", async ({ page }) => {
  const setup = {
    version: 21,
    components: [
      { id: "laser", type: "laser-source", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
      { id: "stop", type: "beam-block", position: [200, 100, 0], orientation: [0, 0, 0, 1] },
    ],
    beams: [], connections: [], frames: [], groups: [],
  };
  await page.addInitScript((setup) => localStorage.setItem("quop.builder.scene.v1", setup), JSON.stringify(setup));
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: /^Show: / }).click();
  await page.getByRole("toolbar", { name: "Show" }).getByRole("button", { name: "Distances between Components reached by light" }).click();
  await expect(page.locator(".builderDistance")).toHaveText("200 mm");
  await expect(page.locator(".builderDistance")).toBeVisible();
});

test("the oldest and the newest saved Setup open with Light, including hand-drawn Beams", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const json = page.getByRole("textbox", { name: "The setup, as JSON" });
  // setup-files.test.ts opens every version's fixture without a browser
  for (const version of [1, SCENE_VERSION]) {
    const fixture = readFileSync(`src/components/builder/setup-fixtures/setup-v${version}.json`);
    const expected = JSON.parse(fixture.toString()).components.length;
    await page.locator('input[type="file"]').setInputFiles({ name: `setup-v${version}.json`, mimeType: "application/json", buffer: fixture });
    await page.getByRole("button", { name: "Replace the table" }).click();
    await expect.poll(async () => JSON.parse(await json.inputValue()).components.length).toBe(expected);
    await expect(page.getByRole("region", { name: "Light", exact: true })).toBeVisible();
    if (version === 1) {
      // the default view lists hand-drawn Beams under Drawn; Legacy is the earlier view's name (1a661de)
      const drawn = page.getByRole("region", { name: "Drawn" });
      await expect(drawn.getByRole("heading", { name: "Drawn" })).toBeVisible();
      await expect(drawn.getByRole("listitem")).toHaveCount(3);
    }
  }
});

test("A part dragged out of the gallery is placed where it is let go", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await expect(parts).toHaveClass(/builderParts--gallery/);
  const tile = parts.getByRole("button", { name: "Beam cube" });
  const from = (await tile.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(600, 300, { steps: 6 });
  await page.mouse.move(980, 280, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "Beam cube" })).toBeVisible();
});

test("one press on + opens everything that can be added, and search reaches the drawing tools", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /Clear: Empty the table/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await expect(parts.getByText("Draw", { exact: true })).toBeVisible();
  await expect(parts.getByRole("button", { name: "Laser source" })).toBeVisible();
  // a beam or a cable needs two parts to join
  await expect(parts.getByRole("button", { name: "Beam", exact: true })).toBeDisabled();
  await expect(parts.getByRole("button", { name: "Cable", exact: true })).toBeDisabled();
  await parts.getByRole("searchbox", { name: "Find a part" }).fill("frame");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Stop drawing the frame" })).toBeVisible();
  await expect(parts).toHaveCount(0);
  await page.getByRole("button", { name: "Stop adding" }).click();
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
});

test("The parts panel opens as a gallery and switches to the list", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await expect(parts).toHaveClass(/builderParts--gallery/);
  await parts.getByRole("button", { name: "Parts view" }).click();
  await parts.getByRole("menuitemradio", { name: "List" }).click();
  await expect(parts).not.toHaveClass(/builderParts--gallery/);
});

test("⌘A after a cable selects only the parts, so Delete takes the parts", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
    version: 23,
    components: [
      { id: "a", type: "block", position: [-150, 100, 0], orientation: [0, 0, 0, 1], label: "Start" },
      { id: "b", type: "block", position: [150, 100, 0], orientation: [0, 0, 0, 1], label: "End" },
      { id: "c", type: "lens", position: [0, 100, 150], orientation: [0, 0, 0, 1], label: "Lens" },
    ],
    beams: [], frames: [], groups: [],
    connections: [{ id: "f", kind: "fiber", from: "a", to: "b", color: "#eab308", label: "Fibre", lengthM: 2, refractiveIndex: 1.468 }],
  })));
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  const cable = await footOnceStill(page.locator(".builderLabel").filter({ hasText: "Fibre" }));
  await page.mouse.click(cable.x, cable.y);
  await expect(page.locator('[data-connection-route-handle="f"]')).toBeVisible();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator('[data-connection-route-handle="f"]')).toHaveCount(0);
  await page.keyboard.press("Delete");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")!).components.length)).toBe(0);
});

test("clicking into a branch's Name keeps redo, and a typed name is one undo step", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("quop.builder.scene.v1", JSON.stringify({
    version: 30,
    components: [
      { id: "laser", type: "laser-source", label: "Laser", position: [-150, 100, 0], orientation: [0, 0, 0, 1] },
      { id: "stop", type: "beam-block", position: [150, 100, 0], orientation: [0, 0, 0, 1] },
    ],
    beams: [{ id: "b1", path: ["laser", "stop"], color: "#ff8a3d", hidden: true }],
    connections: [], frames: [], groups: [],
  })));
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.getByRole("region", { name: "Light" }).getByRole("button", { name: "1 hidden" }).click();
  await page.getByRole("button", { name: "Show this branch" }).click();
  await page.getByRole("button", { name: /^Undo/ }).click();
  const undo = page.getByRole("button", { name: /^Undo/ });
  const redo = page.getByRole("button", { name: /^Redo/ });
  const name = page.locator(".builderInspector").getByRole("textbox", { name: "Name" });

  await name.click();
  await expect(redo).toBeEnabled();
  await expect(undo).toBeDisabled();

  await name.pressSequentially("Pump");
  await expect(name).toHaveValue("Pump");
  await undo.click();
  await expect(name).toHaveValue("");
  await expect(undo).toBeDisabled();
});
