import { expect, shownMessage, test } from "./checks";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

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

test("traced light is the only view, whatever the address asks", async ({ page }) => {
  await page.goto("builder/tabletop/");
  const light = page.getByRole("region", { name: "Light", exact: true });
  await expect(light).toBeVisible();
  await expect(light.getByRole("heading", { name: "Legacy" })).toHaveCount(0);
  await expect(light.getByRole("heading", { name: "Lasers" })).toBeVisible();
  await expect(light.getByRole("button", { name: /^Pin route to/ })).toHaveCount(0);

  await page.goto("builder/tabletop/?traced=0");
  await expect(page.getByRole("region", { name: "Light", exact: true })).toBeVisible();
});

test("a selected traced Beam keeps its width, opacity and arrow controls", async ({ page }) => {
  await page.goto("builder/tabletop/?beams=1");
  // the wider Light panel runs under the centred what's-new card at this width
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  await page.getByRole("region", { name: "Light", exact: true }).getByRole("button", { name: /^Pin route to/ }).first().click();
  await page.locator(".builderInspector").getByText("Appearance", { exact: true }).click();
  const width = page.getByRole("slider", { name: /Width/ });
  const opacity = page.getByRole("slider", { name: /Opacity/ });
  await expect(width).toBeVisible();
  await expect(opacity).toBeVisible();
  await width.press("End");
  await expect(width).toHaveValue("10");
  await opacity.press("Home");
  await expect(opacity).toHaveValue("0.1");
  const arrowOff = page.getByRole("group", { name: "Direction arrow" }).getByRole("button", { name: "Off" });
  await arrowOff.click();
  await expect(arrowOff).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Traced length")).toBeVisible();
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

test("Add stops ends when another beam is selected", async ({ page }) => {
  await page.goto("builder/tabletop/?beams=1");
  // the wider Light panel runs under the centred what's-new card at this width
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  const light = page.getByRole("region", { name: "Light", exact: true });
  await light.getByRole("button", { name: /^Pin route to/ }).first().click();
  await light.getByRole("button", { name: /^Pin route to/ }).first().click();
  const rows = light.locator(".builderLightList__beam");
  await rows.first().click();
  await page.getByRole("button", { name: "Add stops" }).click();
  await expect(page.getByRole("button", { name: "Done adding stops" })).toBeVisible();
  await rows.nth(1).click();
  await expect(page.getByRole("button", { name: "Add stops" })).toBeVisible();
  await rows.first().click();
  await expect(page.getByRole("button", { name: "Add stops" })).toBeVisible();
});

test("Light reveals an unpinned route, pins it for export, and labels distances without pins", async ({ page }) => {
  await page.goto("builder/tabletop/?beams=1");
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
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
  await page.locator('input[type="file"]').setInputFiles({ name: "unsaved.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(setup)) });
  await page.getByRole("button", { name: "Replace the table" }).click();
  const light = page.getByRole("region", { name: "Light", exact: true });
  const route = light.locator(".builderLightList__route");
  await expect(route).toHaveCount(1);
  const pin = route.getByRole("button", { name: "Pin route to Dump" });
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  await expect(pin.locator("svg mask")).toHaveCount(1);
  await page.getByRole("button", { name: /^Show: / }).click();
  await page.getByRole("toolbar", { name: "Show" }).getByRole("button", { name: "Distances between Components reached by light" }).click();
  await expect(page.locator(".builderDistance")).toHaveText("200 mm");
  await expect(page.locator(".builderDistance")).toBeVisible();
  await page.keyboard.press("Escape");
  const panel = light;
  const pathLength = route.getByRole("button", { name: /^Path length:/ });
  const closedWidth = await panel.evaluate((element) => element.getBoundingClientRect().width);
  await expect(pathLength).toHaveAttribute("aria-pressed", "false");
  await pathLength.click();
  await expect(pathLength).toHaveAttribute("aria-pressed", "true");
  await expect(route.locator(".builderLightList__readoutValue").nth(1)).toContainText("mm");
  await expect.poll(() => panel.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(closedWidth);
  await pathLength.click();
  await expect(pathLength).toHaveAttribute("aria-pressed", "false");
  // polarization is an icon in the readouts, its word shown only on a click
  await expect(route).not.toContainText("Polarization:");
  const polarization = route.getByRole("button", { name: /^Polarization: / });
  await polarization.click();
  await expect(polarization).toHaveAttribute("aria-pressed", "true");
  await expect(polarization.locator(".builderLightList__readoutValue")).toBeVisible();
  await polarization.click();
  const canvas = page.locator("canvas").first();
  // the clicks above left the focus in the route's row, which highlights it: leave the row first
  const leaveRow = async () => {
    await page.getByRole("button", { name: /^Show: / }).focus();
    await page.mouse.move(640, 250);
  };
  await leaveRow();
  let before = await canvas.screenshot();
  await expect.poll(async () => {
    const last = before;
    before = await canvas.screenshot();
    return before.equals(last);
  }, { message: "the table is still", intervals: [1000] }).toBe(true);
  const isHighlighted = async () => !(await canvas.screenshot()).equals(before);
  await route.getByRole("button", { name: "Highlight route to Dump" }).focus();
  await expect.poll(isHighlighted).toBe(true);
  await leaveRow();
  await expect.poll(isHighlighted).toBe(false);
  await route.hover();
  await expect.poll(isHighlighted).toBe(true);
  await pin.click();
  await expect(route).toContainText("Laser → Dump");
  const unpin = route.getByRole("button", { name: "Unpin Laser → Dump" });
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(unpin.locator("svg mask")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Pinned route" })).toBeVisible();
  await expect.poll(async () => JSON.parse(await page.evaluate(() => localStorage.getItem("quop.builder.scene.v1")) || "{}").beams?.length).toBe(1);
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem("quop.builder.scene.v1")))!);
  expect(saved.beams[0].path).toEqual(["laser", "stop"]);
  expect(saved.beams[0].color).toMatch(/^#/);
  await route.getByRole("button", { name: "Hide Laser → Dump" }).click();
  await expect(route.getByRole("button", { name: "Show Laser → Dump" })).toBeVisible();
  await expect(page.locator(".builderDistance")).toBeVisible();
  await route.getByRole("button", { name: "Show Laser → Dump" }).click();
  await unpin.click();
  await expect(route.getByRole("button", { name: "Pin route to Dump" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".builderDistance")).toBeVisible();
  await expect.poll(async () => JSON.parse(await page.evaluate(() => localStorage.getItem("quop.builder.scene.v1")) || "{}").beams?.length).toBe(0);
  await route.getByRole("button", { name: "Blocked by stop" }).click();
  await expect(page.locator(".builderInspector")).toContainText("Beam block");
});

test("every saved Setup fixture opens with Light, including hand-drawn Beams", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "QUOP" }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  const json = page.getByRole("textbox", { name: "The setup, as JSON" });
  for (let version = 1; version <= 21; version++) {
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
