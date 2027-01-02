import type { CDPSession, Locator, Page } from "@playwright/test";
import { expect, footOnceStill, test } from "./checks";

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

const SCENE_KEY = "quop.builder.scene.v1";

/** The top view, from a touch screen's View sheet or the computer's camera menu. */
async function lookFromAbove(page: Page) {
  if (await page.locator(".builderWorkspace.is-touch").count()) {
    await page.getByRole("button", { name: "View", exact: true }).tap();
    await page.getByRole("switch", { name: "From above" }).tap();
    await page.getByRole("button", { name: "Done", exact: true }).tap();
    return;
  }
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
}

async function openPhoneTable(page: Page) {
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({
      version: 23,
      components: [
        { id: "laser", type: "laser-source", label: "Laser", position: [-150, 100, 0], orientation: [0, 0, 0, 1] },
        { id: "l1", type: "lens", label: "L1", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
      ],
      beams: [], connections: [], frames: [], groups: [],
    }));
  }, SCENE_KEY);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await lookFromAbove(page);
}

/** Where a part stands on screen: its label's foot. */
async function footOf(page: Page, name: string) {
  const label = page.locator(".builderLabel").filter({ hasText: new RegExp(`^${name}$`) });
  await expect(label).toBeVisible();
  return footOnceStill(label);
}

const savedPositions = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).components.map((part: { position: number[] }) => part.position), SCENE_KEY);

/** A swiped table glides on for about 70 drawn frames: up to 30 s on a loaded machine with no graphics card. */
const GLIDE_MS = 90_000;

type Finger = { x: number; y: number };
const swiping = new WeakSet<CDPSession>();
async function touch(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", fingers: Finger[]) {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: fingers.map((finger, index) => ({ ...finger, id: index + 1 })) });
  if (type === "touchMove") swiping.add(cdp);
  if (type !== "touchEnd" || !swiping.delete(cdp)) return;
  // Let a slow page catch up with the swipe, then pause as a person would:
  // Chromium sends no click for a tap about 150 ms after a swipe.
  await cdp.send("Runtime.evaluate", { expression: "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))", awaitPromise: true });
  await new Promise((resume) => setTimeout(resume, 500));
}

test("a tapped part turns the bar into its actions, stays in view, and then drags", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, "L1");
  await tapAt(cdp, foot);
  await touch(cdp, "touchStart", [foot]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: foot.x + 8 * step, y: foot.y - 4 * step }]);
  await touch(cdp, "touchEnd", []);

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "L1", exact: true })).toBeVisible();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toHaveCount(0);
  await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual([0, 100, 0]);
  const [x, , z] = (await savedPositions(page))[1];
  await expect(inspector).toContainText(`X ${x} · Z ${z} mm`.replaceAll("-", "−"));

  await inspector.getByRole("button", { name: "Edit", exact: true }).tap();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();
  // the sheet has risen over the lower table: the part is still above it
  await expect.poll(async () => (await footOf(page, "L1")).y).toBeLessThan((await inspector.boundingBox())!.y);
  await inspector.getByRole("button", { name: "Done", exact: true }).tap();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toHaveCount(0);
  await inspector.getByRole("button", { name: "Deselect" }).tap();
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
});

test("two fingers twisting turn the view, even when the first lands on a part", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const before = await savedPositions(page);
  const laser = await footOf(page, "Laser");
  const lens = await footOf(page, "L1");
  // one finger on the laser's body at the label's foot, the middle of its plates, the other on
  // bare table above it, turning 60° clockwise about their midpoint
  const radius = 60;
  const centre = { x: laser.x, y: laser.y - radius };
  const startRad = -Math.PI / 2;
  const tagAt = (point: Finger) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, point);
  expect(await tagAt(laser), "the first finger lands on the table's canvas").toBe("CANVAS");
  expect(await tagAt({ x: centre.x, y: centre.y - radius })).toBe("CANVAS");
  const fingersAt = (rad: number): Finger[] => [
    { x: centre.x - radius * Math.cos(rad), y: centre.y - radius * Math.sin(rad) },
    { x: centre.x + radius * Math.cos(rad), y: centre.y + radius * Math.sin(rad) },
  ];
  await touch(cdp, "touchStart", [fingersAt(startRad)[0]]);
  await touch(cdp, "touchStart", fingersAt(startRad));
  for (let step = 1; step <= 20; step++) await touch(cdp, "touchMove", fingersAt(startRad + (Math.PI / 3) * (step / 20)));
  await touch(cdp, "touchEnd", []);

  const after = await footOf(page, "L1");
  const angleDeg = (point: Finger) => (Math.atan2(point.y - centre.y, point.x - centre.x) * 180) / Math.PI;
  const turnedDeg = ((angleDeg(after) - angleDeg(lens) + 540) % 360) - 180;
  // looking straight down, the table turns with the fingers, less the 12° it takes to engage
  expect(turnedDeg).toBeGreaterThan(44);
  expect(turnedDeg).toBeLessThan(52);
  // the first finger did land on the laser, but a twist neither selects nor moves it
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeHidden();
  expect(await savedPositions(page)).toEqual(before);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
});

test("two fingers sliding up together tilt the view, and sliding down brings it back above", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const saved = await savedPositions(page);
  await viewSaysFromAbove(page, true);
  const laser = await footOf(page, "Laser");
  const spread = async () => {
    const lens = await footOf(page, "L1");
    const source = await footOf(page, "Laser");
    return Math.hypot(lens.x - source.x, lens.y - source.y);
  };
  const before = await spread();
  const slide = async (byPx: number) => {
    const fingers = (y: number) => [{ x: 130, y }, { x: 250, y: y + 8 }];
    const from = byPx < 0 ? 420 : 160;
    await touch(cdp, "touchStart", [fingers(from)[0]]);
    await touch(cdp, "touchStart", fingers(from));
    for (let step = 1; step <= 20; step++) await touch(cdp, "touchMove", fingers(from + (byPx * step) / 20));
    await touch(cdp, "touchEnd", []);
  };

  await slide(-180);
  await viewSaysFromAbove(page, false);
  // the parts stand in a row across the screen, so a tilt without a zoom leaves their spacing
  expect(await spread()).toBeCloseTo(before, 0);
  await slide(240);
  await viewSaysFromAbove(page, true);
  const back = await footOf(page, "Laser");
  expect(Math.abs(back.x - laser.x)).toBeLessThan(2);
  expect(await savedPositions(page)).toEqual(saved);
});

/** Opens View, checks whether it says the table is seen from above, and closes it. */
async function viewSaysFromAbove(page: Page, fromAbove: boolean) {
  await page.getByRole("button", { name: "View", exact: true }).tap();
  await expect(page.getByRole("switch", { name: "From above" })).toHaveAttribute("aria-checked", String(fromAbove));
  await page.getByRole("button", { name: "Done", exact: true }).tap();
}

test("the shelf shows a picture of each part, the open tab's first", async ({ page }) => {
  await openPhoneTable(page);
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  await page.getByRole("button", { name: "Detection", exact: true }).tap();
  const tiles = page.getByRole("group", { name: "Detection" }).locator(".touchTile");
  await expect(tiles.locator("img")).toHaveCount(await tiles.count(), { timeout: 90_000 });
});

const BUTTONS = "button, [role=button], [role=menuitem]";

/** Buttons whose hit area misses a point 20 px left, right, above or below their centre. */
function smallTargets(page: Page) {
  return page.evaluate((selector) => {
    const missed: string[] = [];
    for (const button of document.querySelectorAll(`.builderWorkspace :is(${selector})`)) {
      if (button.closest(".builderHtmlLayer")) continue;
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      if (!rect.width || !rect.height || style.visibility === "hidden") continue;
      const name = button.getAttribute("aria-label") ?? button.textContent?.trim().slice(0, 30) ?? button.className;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // a button under another box (the sheet over the status strip) can't be tapped at all
      if (!document.elementFromPoint(cx, cy)?.closest(selector)?.isSameNode(button)) continue;
      for (const [dx, dy, side] of [[-20, 0, "left"], [20, 0, "right"], [0, -20, "above"], [0, 20, "below"]] as const) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        if (!document.elementFromPoint(x, y)?.closest(selector)) missed.push(`${name} (${side})`);
      }
    }
    return missed;
  }, BUTTONS);
}

test("every Tabletop button has a 44 px hit area on a touch screen", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, "L1");
  await touch(cdp, "touchStart", [foot]);
  await touch(cdp, "touchEnd", []);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "L1", exact: true })).toBeVisible();
  expect(await smallTargets(page), "buttons with a hit area under 44 px, part selected").toEqual([]);

  for (const tool of ["Edit", "Nudge"]) {
    await inspector.getByRole("button", { name: tool, exact: true }).tap();
    await expect(inspector.getByRole("button", { name: "Done", exact: true })).toBeVisible();
    expect(await smallTargets(page), `buttons with a hit area under 44 px, ${tool}`).toEqual([]);
    await inspector.getByRole("button", { name: "Done", exact: true }).tap();
  }
  await inspector.getByRole("button", { name: "Deselect" }).tap();
  expect(await smallTargets(page), "buttons with a hit area under 44 px, at rest").toEqual([]);
  for (const sheet of ["Add", "Light", "View"]) {
    await page.getByRole("button", { name: sheet, exact: true }).tap();
    expect(await smallTargets(page), `buttons with a hit area under 44 px, ${sheet}`).toEqual([]);
    await page.getByRole("button", { name: "Done", exact: true }).tap();
  }
  await page.getByRole("button", { name: "QUOP menu" }).tap();
  expect(await smallTargets(page), "buttons with a hit area under 44 px, QUOP menu").toEqual([]);
});

test.describe("a landscape phone", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("the bar stays one row at the bottom, and a part on the right can be dragged", async ({ page, context }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, JSON.stringify({
        version: 23,
        components: [
          { id: "laser", type: "laser-source", label: "Laser", position: [-150, 100, 0], orientation: [0, 0, 0, 1] },
          { id: "l1", type: "lens", label: "L1", position: [300, 100, 0], orientation: [0, 0, 0, 1] },
        ],
        beams: [], connections: [], frames: [], groups: [],
      }));
    }, SCENE_KEY);
    await page.goto("builder/tabletop/");
    await page.getByRole("button", { name: "Got it", exact: true }).click();
    await lookFromAbove(page);

    const cdp = await context.newCDPSession(page);
    const foot = await footOf(page, "L1");
    await tapAt(cdp, foot);
    await touch(cdp, "touchStart", [foot]);
    for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: foot.x - 8 * step, y: foot.y - 2 * step }]);
    await touch(cdp, "touchEnd", []);

    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector.getByRole("heading", { name: "L1", exact: true })).toBeVisible();
    await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual([300, 100, 0]);

    const bar = (await inspector.boundingBox())!;
    expect(bar.height).toBeLessThanOrEqual(53);
    // a gap of 8 px keeps the glass squares off the screen's edge
    expect(bar.y + bar.height).toBeCloseTo(382, 0);
    const actions = await inspector.getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
    expect(Math.min(...actions.map(({ left }) => left))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...actions.map(({ right }) => right))).toBeLessThanOrEqual(844);
    await inspector.getByRole("button", { name: "Deselect" }).tap();
    const rest = (await page.getByRole("complementary", { name: "Controls" }).boundingBox())!;
    expect(rest.height).toBeLessThanOrEqual(53);
    expect(rest.y + rest.height).toBeCloseTo(382, 0);
  });
});

type SceneComponent = { id: string; type: string; label: string; position: number[]; orientation: number[] };

async function openSceneOnPhone(page: Page, components: SceneComponent[], version = 23) {
  await page.addInitScript(([key, parts, version]) => {
    localStorage.setItem(key as string, JSON.stringify({ version, components: parts, beams: [], connections: [], frames: [], groups: [] }));
  }, [SCENE_KEY, components, version] as const);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await lookFromAbove(page);
}

const savedOrientations = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).components.map((part: { orientation: number[] }) => part.orientation), SCENE_KEY);

async function tapPart(page: Page, context: import("@playwright/test").BrowserContext, name: string) {
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, name);
  await tapAt(cdp, foot);
}

const L1_PART: SceneComponent = { id: "l1", type: "lens", label: "L1", position: [0, 100, 0], orientation: [0, 0, 0, 1] };
const LASER: SceneComponent = { id: "laser", type: "laser-source", label: "Laser", position: [-150, 100, 0], orientation: [0, 0, 0, 1] };

test("the bar turns and nudges a part, and Undo is one tap away", async ({ page, context }) => {
  await openSceneOnPhone(page, [LASER, L1_PART]);
  const before = await savedOrientations(page);
  await tapPart(page, context, "L1");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  // a lens can't be flipped
  await expect(inspector.getByRole("button", { name: "Flip" })).toHaveCount(0);
  await inspector.getByRole("button", { name: "Turn", exact: true }).tap();
  await expect.poll(async () => (await savedOrientations(page))[1]).not.toEqual(before[1]);

  await inspector.getByRole("button", { name: "Nudge", exact: true }).tap();
  await inspector.getByRole("button", { name: "Nudge +X" }).tap();
  await expect.poll(async () => (await savedPositions(page))[1]).toEqual([25, 100, 0]);
  await inspector.getByRole("button", { name: "5 mm", exact: true }).tap();
  await inspector.getByRole("button", { name: "Nudge −Z" }).tap();
  await expect.poll(async () => (await savedPositions(page))[1]).toEqual([25, 100, -5]);

  await inspector.getByRole("button", { name: "Done", exact: true }).tap();
  await inspector.getByRole("button", { name: "Deselect" }).tap();
  await page.getByRole("button", { name: "Undo", exact: true }).tap();
  await expect.poll(async () => (await savedPositions(page))[1]).toEqual([25, 100, 0]);
});

test("the table shows through the bar, and a sheet covers it", async ({ page, context }) => {
  await openPhoneTable(page);
  const plate = (name: string) =>
    page.getByRole("complementary", { name }).evaluate((element) => getComputedStyle(element).backgroundColor);
  const clear = "rgba(0, 0, 0, 0)";
  expect(await plate("Controls")).toBe(clear);
  await tapPart(page, context, "L1");
  await expect.poll(() => plate("Inspector")).toBe(clear);
  await page.getByRole("button", { name: "Edit", exact: true }).tap();
  await expect.poll(() => plate("Inspector")).not.toBe(clear);
});

test("the hint to turn the phone goes for good once dismissed, or once the phone is turned", async ({ page }) => {
  const hint = page.getByText("Turn your phone for a wider table");
  const open = async () => {
    await page.goto("builder/tabletop/");
    await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
  };
  await open();
  // one card at a time
  await expect(hint).toHaveCount(0);
  await page.getByRole("button", { name: "Got it", exact: true }).tap();
  await expect(hint).toBeVisible();
  await page.getByRole("button", { name: "Dismiss the turn hint" }).tap();
  await expect(hint).toHaveCount(0);
  await open();
  await expect(hint).toHaveCount(0);

  await page.evaluate(() => localStorage.removeItem("quop:builder:turn-hint"));
  await open();
  await expect(hint).toBeVisible();
  await page.setViewportSize({ width: 740, height: 360 });
  await expect(hint).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 664 });
  await expect(hint).toHaveCount(0);
});

test("turning the phone keeps the sheet open and the part clear of it", async ({ page, context }) => {
  await openSceneOnPhone(page, [LASER, L1_PART, { ...L1_PART, id: "l2", label: "L2", position: [0, 100, 250] }]);
  await tapPart(page, context, "L2");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Edit", exact: true }).tap();
  await page.setViewportSize({ width: 740, height: 360 });
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();
  await expect.poll(async () => (await inspector.boundingBox())!.width).toBe(740);
  await expect.poll(async () => (await inspector.boundingBox())!.y - (await footOf(page, "L2")).y).toBeGreaterThan(0);
});

test("the bar flips a mirror, copies it and deletes the copy", async ({ page, context }) => {
  await openSceneOnPhone(page, [LASER, { id: "m1", type: "mirror-mount", label: "M1", position: [0, 100, 0], orientation: [0, 0, 0, 1] }]);
  const before = await savedOrientations(page);
  await tapPart(page, context, "M1");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Flip", exact: true }).tap();
  await expect.poll(async () => (await savedOrientations(page))[1]).not.toEqual(before[1]);
  await inspector.getByRole("button", { name: "Copy", exact: true }).tap();
  await expect.poll(async () => (await savedPositions(page)).length).toBe(3);
  await inspector.getByRole("button", { name: "Delete", exact: true }).tap();
  await expect.poll(async () => (await savedPositions(page)).length).toBe(2);
});

test("Light switches a laser off and names a detector with no light", async ({ page }) => {
  await openSceneOnPhone(page, [LASER, { id: "pd", type: "photodiode", label: "PD", position: [150, 100, 0], orientation: [0, 0, 0, 1] }]);
  await page.getByRole("button", { name: /^Light/ }).tap();
  const detector = page.getByRole("region", { name: "Detectors" }).getByRole("button");
  await expect(detector).toContainText(/PD\d+ mm/);
  await page.getByRole("switch", { name: "Laser on" }).tap();
  await expect(detector).toContainText("no light");
  await detector.tap();
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "PD" })).toBeVisible();
});

test("a tile pulled up off the shelf is placed where it is let go, and dropped on the bar adds nothing", async ({ page, context }) => {
  await openEmptyTable(page);
  const cdp = await context.newCDPSession(page);
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  const tile = (await page.getByRole("button", { name: "Laser source" }).boundingBox())!;
  const from = { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 };
  const pull = async (to: Finger, back?: Finger) => {
    await touch(cdp, "touchStart", [from]);
    for (let step = 1; step <= 10; step++) await touch(cdp, "touchMove", [{ x: from.x + ((to.x - from.x) * step) / 10, y: from.y + ((to.y - from.y) * step) / 10 }]);
    if (back) await touch(cdp, "touchMove", [back]);
    await touch(cdp, "touchEnd", []);
  };
  await pull({ x: 200, y: 300 }, from);
  await expect(page.getByRole("complementary", { name: "Parts" })).toBeVisible();
  expect(await savedParts(page, "laser-source")).toEqual([]);

  await pull({ x: 200, y: 300 });
  await expect.poll(async () => (await savedParts(page, "laser-source")).length).toBe(1);
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
  // it is held clear above the finger
  const foot = await page.locator(".builderLabel").first().evaluate((element) => element.closest(".builderCallout")!.getBoundingClientRect().top);
  expect(foot).toBeLessThan(300);
});

test.describe("a 375 px phone", () => {
  test.use({ viewport: { width: 375, height: 664 } });

  test("the bar keeps a long-named part on one line, its buttons on screen", async ({ page, context }) => {
    await openSceneOnPhone(page, [LASER, { id: "fc", type: "fiber-collimator", label: "Fibre collimator to the cavity", position: [0, 100, 0], orientation: [0, 0, 0, 1] }]);
    await tapPart(page, context, "Fibre collimator to the cavity");
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector.getByRole("heading", { name: "Fibre collimator to the cavity" })).toBeVisible();
    const close = (await inspector.getByRole("button", { name: "Deselect" }).boundingBox())!;
    expect(close.x + close.width).toBeLessThanOrEqual(375);
    expect((await inspector.boundingBox())!.height).toBeLessThanOrEqual(120);
  });
});

test("a Monitor's reading stays in view and changes while a lens is dragged", async ({ page, context }) => {
  await openSceneOnPhone(page, [
    { ...LASER, position: [-150, 100, 0] },
    { ...L1_PART, position: [-50, 100, 0] },
    { id: "mon", type: "monitor", label: "Mon", position: [100, 100, 0], orientation: [0, 0, 0, 1] },
  ], 28);
  const readings = page.getByRole("list", { name: "Monitors" });
  await expect(readings).toHaveCount(0);
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, "L1");
  await tapAt(cdp, foot);
  await expect(readings).toHaveText(/^Mon100% · r /);
  const before = await readings.textContent();
  const bar = (await page.getByRole("complementary", { name: "Inspector" }).boundingBox())!;
  const line = (await readings.boundingBox())!;
  expect(line.y + line.height).toBeLessThanOrEqual(bar.y + 1);

  await touch(cdp, "touchStart", [foot]);
  for (let step = 1; step <= 6; step++) await touch(cdp, "touchMove", [{ x: foot.x - 8 * step, y: foot.y }]);
  // the finger is still down
  await expect(readings).not.toHaveText(before!);
  await expect(readings).toHaveText(/^Mon100% · r /);
  await touch(cdp, "touchEnd", []);

  await page.getByRole("button", { name: "Deselect" }).tap();
  await expect(readings).toHaveCount(0);
  await page.getByRole("button", { name: "View", exact: true }).tap();
  await page.getByRole("switch", { name: "Monitors" }).tap();
  await page.getByRole("button", { name: "Done", exact: true }).tap();
  await tapAt(cdp, await footOf(page, "L1"));
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
  await expect(readings).toHaveCount(0);
});

test("a touch drag shows the part's position above the finger", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, "L1");
  const readout = page.locator(".builderDragReadout");
  await expect(readout).toHaveCount(0);
  await tapAt(cdp, foot);
  await touch(cdp, "touchStart", [foot]);
  // a press that hasn't moved the part shows nothing yet
  await expect(readout).toHaveCount(0);
  const along = (step: number) => ({ x: foot.x + 8 * step, y: foot.y - 4 * step });
  const finger = along(8);
  // CDP returns before a slow page has seen every move, and the badge follows the moves it has seen
  const lastMove = await page.evaluateHandle((endX) => {
    const seen = new Promise<void>((resolve) => window.addEventListener("pointermove", (event) => {
      if (Math.abs(event.clientX - endX) < 0.5) requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }, true));
    return { seen };
  }, finger.x);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [along(step)]);
  await lastMove.evaluate(({ seen }) => seen);
  await expect(readout).toBeVisible();
  await expect(readout).toHaveAttribute("aria-hidden", "true");
  const readoutOfSaved = async () => {
    const [x, , z] = (await savedPositions(page))[1];
    return `X ${x} mm · Z ${z} mm`.replaceAll("-", "−");
  };
  await expect.poll(async () => (await readout.textContent()) === await readoutOfSaved()).toBe(true);
  const shown = (await readout.textContent())!;
  expect(shown).toMatch(/^X [−\d.]+ mm · Z [−\d.]+ mm$/);
  const box = (await readout.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(finger.y);
  expect(box.x).toBeGreaterThanOrEqual(8);
  expect(box.x + box.width).toBeLessThanOrEqual(390 - 8);
  // it never takes a touch
  expect(await readout.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("none");

  await touch(cdp, "touchEnd", []);
  await expect(readout).toHaveCount(0);
  await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual([0, 100, 0]);
  expect(shown).toBe(await readoutOfSaved());
});

test.describe("with a mouse", () => {
  test.use({ viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false });

  test("dragging a part shows no readout", async ({ page }) => {
    await openPhoneTable(page);
    const foot = await footOf(page, "L1");
    await page.mouse.move(foot.x, foot.y);
    await page.mouse.down();
    for (let step = 1; step <= 8; step++) await page.mouse.move(foot.x + 30 * step, foot.y - 10 * step, { steps: 3 });
    await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual([0, 100, 0]);
    await expect(page.locator(".builderDragReadout")).toHaveCount(0);
    await page.mouse.up();
  });
});

// ---- selecting several parts by touch (#486) ----


/** Hold a finger on bare table, then drag it to `to`: a box. Returns where the finger lifted. */
async function holdBox(page: Page, cdp: CDPSession, from: Finger, to: Finger) {
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, from), "the box starts on bare table").toBe("CANVAS");
  await touch(cdp, "touchStart", [from]);
  await page.waitForTimeout(500);
  for (let step = 1; step <= 10; step++) {
    await touch(cdp, "touchMove", [{ x: from.x + ((to.x - from.x) * step) / 10, y: from.y + ((to.y - from.y) * step) / 10 }]);
  }
  await touch(cdp, "touchEnd", []);
}

async function tapAt(cdp: CDPSession, point: Finger) {
  // sent together: on a busy page, waiting for the first would make the tap a long press
  await Promise.all([touch(cdp, "touchStart", [point]), touch(cdp, "touchEnd", [])]);
}

async function openTwoParts(page: Page, context: import("@playwright/test").BrowserContext) {
  await openSceneOnPhone(page, [LASER, L1_PART]);
  const cdp = await context.newCDPSession(page);
  const laser = await footOf(page, "Laser");
  const lens = await footOf(page, "L1");
  // a box that takes both parts, and one that takes the lens alone, over bare table
  const both = { from: { x: Math.min(laser.x, lens.x) - 70, y: Math.min(laser.y, lens.y) - 70 }, to: { x: Math.max(laser.x, lens.x) + 50, y: Math.max(laser.y, lens.y) + 50 } };
  const lensOnly = { from: { x: lens.x - 30, y: lens.y - 40 }, to: { x: lens.x + 30, y: lens.y + 30 } };
  return { cdp, laser, lens, both, lensOnly, inspector: page.getByRole("complementary", { name: "Inspector" }) };
}

test("holding the table, then dragging a box, replaces the selection", async ({ page, context }) => {
  const { cdp, laser, both, lensOnly, inspector } = await openTwoParts(page, context);
  const before = await savedPositions(page);
  await tapAt(cdp, laser);
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();

  await holdBox(page, cdp, both.from, both.to);
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
  expect(await savedPositions(page)).toEqual(before);

  // a box round the lens alone replaces the two, it doesn't add to them
  await holdBox(page, cdp, lensOnly.from, lensOnly.to);
  await expect(inspector.getByRole("heading", { name: "L1", exact: true })).toBeVisible();
  await expect(inspector.getByRole("heading", { name: "2 parts selected" })).toHaveCount(0);
  expect(await savedPositions(page)).toEqual(before);
});

test("moving at once is a pan: no hold, no box", async ({ page, context }) => {
  const { cdp, both } = await openTwoParts(page, context);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, both.from)).toBe("CANVAS");
  await touch(cdp, "touchStart", [both.from]);
  for (let step = 1; step <= 10; step++) {
    await touch(cdp, "touchMove", [{ x: both.from.x + ((both.to.x - both.from.x) * step) / 10, y: both.from.y + ((both.to.y - both.from.y) * step) / 10 }]);
    await expect(page.locator(".builderBoxSelect")).toHaveCount(0);
  }
  await touch(cdp, "touchEnd", []);
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeHidden();
  await expect(page.locator(".builderBoxSelect")).toHaveCount(0);
});

test("a hold shows its ring, and letting go without moving changes nothing", async ({ page, context }) => {
  const { cdp, laser, both, inspector } = await openTwoParts(page, context);
  await tapAt(cdp, laser);
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();
  await touch(cdp, "touchStart", [both.from]);
  await expect(page.locator(".builderHoldRing")).toBeVisible();
  await touch(cdp, "touchEnd", []);
  await expect(page.locator(".builderHoldRing")).toHaveCount(0);
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();
});

test("Select mode: taps add and take out parts, the table does nothing, Done ends it", async ({ page, context }) => {
  const { cdp, laser, lens, inspector } = await openTwoParts(page, context);
  await tapAt(cdp, laser);
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();
  await inspector.getByRole("button", { name: "Select more parts" }).tap();

  await tapAt(cdp, lens);
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
  await tapAt(cdp, lens);
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();

  // bare table does nothing: no deselect
  await tapAt(cdp, { x: lens.x, y: lens.y - 150 });
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();

  const done = inspector.getByRole("button", { name: "Done selecting" });
  await expect(done).toHaveAttribute("aria-pressed", "true");
  await done.tap();
  await expect(inspector.getByRole("button", { name: "Select more parts" })).toHaveAttribute("aria-pressed", "false");
});

test("in Select mode a held box adds to the selection", async ({ page, context }) => {
  const { cdp, laser, lensOnly, inspector } = await openTwoParts(page, context);
  await tapAt(cdp, laser);
  await inspector.getByRole("button", { name: "Select more parts" }).tap();
  await holdBox(page, cdp, lensOnly.from, lensOnly.to);
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
});

test("in group mode a tap picks a part, as a click does", async ({ page, context }) => {
  const { cdp, laser, lens, inspector } = await openTwoParts(page, context);
  await page.getByRole("button", { name: "QUOP menu" }).tap();
  await page.getByRole("button", { name: "Group parts" }).tap();
  await tapAt(cdp, laser);
  await tapAt(cdp, lens);
  await page.getByRole("button", { name: "Group 2 parts" }).tap();
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).groups.length, SCENE_KEY)).toBe(1);
});

async function openEmptyTable(page: Page) {
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ version: 23, components: [], beams: [], connections: [], frames: [], groups: [] }));
  }, SCENE_KEY);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await lookFromAbove(page);
}

async function pickPart(page: Page, category: string, name: string) {
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await parts.getByRole("button", { name: category, exact: true }).tap();
  await parts.getByRole("button", { name, exact: true }).tap();
  await expect(parts).toBeHidden();
}

const savedParts = (page: Page, type: string) =>
  page.evaluate(([key, kind]) => (JSON.parse(localStorage.getItem(key as string)!).components as { type: string; position: number[] }[])
    .filter((part) => part.type === kind).map((part) => part.position), [SCENE_KEY, type] as const);

test("a picked part lands mid-view with Place and Cancel in the bar", async ({ page }) => {
  await openEmptyTable(page);
  await pickPart(page, "Steering", "Mirror");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
  const place = page.getByRole("button", { name: "Place", exact: true });
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(place).toBeVisible();
  await expect(cancel).toBeVisible();
  await expect.poll(async () => (await savedParts(page, "mirror-mount")).length).toBe(1);

  // near the middle of the view, clear of the bar, each button a finger's size
  const centre = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
  const foot = await footOf(page, "Mirror");
  expect(Math.hypot(foot.x - centre.x, foot.y - centre.y)).toBeLessThan(120);
  for (const button of [place, cancel]) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y).toBeGreaterThan(foot.y);
  }

  await place.tap();
  await expect(place).toBeHidden();
  await expect(cancel).toBeHidden();
  await expect(inspector).toBeHidden();
  expect(await savedParts(page, "mirror-mount")).toHaveLength(1);
});

test("a picked part can be dragged before Place keeps it where it was dropped", async ({ page, context }) => {
  await openEmptyTable(page);
  await pickPart(page, "Shaping", "Lens");
  const place = page.getByRole("button", { name: "Place", exact: true });
  await expect(place).toBeVisible();
  const [landed] = await savedParts(page, "lens");
  const cdp = await context.newCDPSession(page);
  const foot = await footOnceStill(page.locator(".builderLabel").first());
  const start = foot;
  await touch(cdp, "touchStart", [start]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: start.x + 15 * step, y: start.y }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(async () => (await savedParts(page, "lens"))[0]).not.toEqual(landed);
  const dragged = (await savedParts(page, "lens"))[0];
  await expect(place).toBeVisible();

  await place.tap();
  await expect(place).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeHidden();
  expect(await savedParts(page, "lens")).toEqual([dragged]);
});

test("Cancel removes a picked part, and Undo brings it back", async ({ page }) => {
  await openEmptyTable(page);
  await pickPart(page, "Shaping", "Lens");
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).tap();
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(0);
  await expect(page.getByRole("button", { name: "Place", exact: true })).toBeHidden();
  await page.getByRole("button", { name: /^Undo/ }).tap();
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(1);
});

test("two parts picked in a row don't share a spot", async ({ page }) => {
  await openEmptyTable(page);
  await pickPart(page, "Shaping", "Lens");
  await page.getByRole("button", { name: "Place", exact: true }).tap();
  await pickPart(page, "Shaping", "Lens");
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(2);
  const [first, second] = await savedParts(page, "lens");
  expect(second).not.toEqual(first);
  expect(Math.abs(first[0] - second[0]) >= 25 || Math.abs(first[2] - second[2]) >= 25).toBe(true);
});

test("a swipe across a part that isn't selected pans, and moves and selects nothing", async ({ page, context }) => {
  const { cdp, lens, inspector } = await openTwoParts(page, context);
  const before = await savedPositions(page);
  const swipe = async (from: Finger, dx: number, dy: number) => {
    await touch(cdp, "touchStart", [from]);
    for (let step = 1; step <= 10; step++) await touch(cdp, "touchMove", [{ x: from.x + (dx * step) / 10, y: from.y + (dy * step) / 10 }]);
    await touch(cdp, "touchEnd", []);
  };
  await swipe(lens, -20, 80);
  // the table went with the finger, so the parts moved on screen and not on the table
  await expect.poll(async () => (await footOf(page, "L1")).y, { timeout: GLIDE_MS }).toBeGreaterThan(lens.y + 50);
  await expect(inspector).toBeHidden();
  expect(await savedPositions(page)).toEqual(before);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();

  // with the laser selected, a swipe on the lens still pans, and the laser stays selected
  await page.waitForTimeout(600);
  await tapAt(cdp, await footOf(page, "Laser"));
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();
  await swipe(await footOf(page, "L1"), 0, -60);
  await expect(inspector.getByRole("heading", { name: "Laser", exact: true })).toBeVisible();
  expect(await savedPositions(page)).toEqual(before);
});

test("the example fills a phone's width when it opens", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  const feet = await Promise.all(["Laser", "Mirror", "Spec"].map((name) => footOf(page, name)));
  const xs = feet.map((foot) => foot.x);
  // a fit to one box round the whole layout leaves about 190 px here
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(220);
});

test("a cable is tapped to select it, and a swipe across it pans", async ({ page, context }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({
      version: 23,
      components: [
        { id: "a", type: "block", position: [-300, 100, 0], orientation: [0, 0, 0, 1], label: "Start" },
        { id: "b", type: "block", position: [300, 100, 0], orientation: [0, 0, 0, 1], label: "End" },
      ],
      beams: [], frames: [], groups: [],
      connections: [{ id: "f", kind: "fiber", from: "a", to: "b", color: "#eab308", label: "Fibre", lengthM: 2, refractiveIndex: 1.468 }],
    }));
  }, SCENE_KEY);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await lookFromAbove(page);
  const cdp = await context.newCDPSession(page);
  const route = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).connections[0].routeOffsetMm, SCENE_KEY);
  const label = page.locator(".builderLabel").filter({ hasText: /^Fibre$/ });
  await expect(label).toBeVisible();
  const onCable = () => footOnceStill(label);
  const handle = page.locator('[data-connection-route-handle="f"]');

  const from = await onCable();
  await touch(cdp, "touchStart", [from]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: from.x, y: from.y + 8 * step }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(async () => (await onCable()).y, { timeout: GLIDE_MS }).toBeGreaterThan(from.y + 40);
  await expect(handle).toHaveCount(0);
  expect(await route()).toBeUndefined();

  await page.waitForTimeout(600);
  await tapAt(cdp, await onCable());
  await expect(handle).toBeVisible();
  expect(await route()).toBeUndefined();
});

test.describe("on a tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("the panel turns, flips, nudges and deletes the selected part", async ({ page, context }) => {
    await openSceneOnPhone(page, [LASER, { id: "m1", type: "mirror-mount", label: "M1", position: [0, 100, 0], orientation: [0, 0, 0, 1] }]);
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector).toHaveCount(0);
    await tapPart(page, context, "M1");
    await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();

    for (const action of ["Right", "Left", "Flip"]) {
      const before = await savedOrientations(page);
      await inspector.getByRole("button", { name: action, exact: true }).first().tap();
      await expect.poll(async () => (await savedOrientations(page))[1], action).not.toEqual(before[1]);
    }
    await inspector.getByRole("button", { name: "Nudge +X" }).tap();
    await expect.poll(async () => (await savedPositions(page))[1]).toEqual([25, 100, 0]);
    await inspector.getByRole("button", { name: "5 mm", exact: true }).tap();
    await inspector.getByRole("button", { name: "Nudge −Z" }).tap();
    await expect.poll(async () => (await savedPositions(page))[1]).toEqual([25, 100, -5]);

    await inspector.getByRole("button", { name: "Delete", exact: true }).tap();
    await expect.poll(async () => (await savedPositions(page)).length).toBe(1);
    await expect(inspector).toHaveCount(0);
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect.poll(async () => (await savedPositions(page)).length).toBe(2);
  });

  test("a selected part stays clear of the panel", async ({ page, context }) => {
    await openSceneOnPhone(page, [LASER, { ...L1_PART, position: [300, 100, 0] }]);
    const before = await footOf(page, "L1");
    await tapPart(page, context, "L1");
    const panel = (await page.getByRole("complementary", { name: "Inspector" }).boundingBox())!;
    expect(before.x, "the panel opens over where the part stood").toBeGreaterThan(panel.x);
    await expect.poll(async () => (await footOf(page, "L1")).x).toBeLessThan(panel.x);
  });

  test("a tile pulled off the tray is placed where it is let go, and a swipe along the tray scrolls it", async ({ page, context }) => {
    await openPhoneTable(page);
    const cdp = await context.newCDPSession(page);
    const tray = page.getByRole("complementary", { name: "Parts" });
    await page.getByRole("button", { name: "Add", exact: true }).tap();
    const tile = tray.getByRole("button", { name: "Mirror", exact: true });
    const box = (await tile.boundingBox())!;
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    await touch(cdp, "touchStart", [from]);
    for (let step = 1; step <= 10; step++) await touch(cdp, "touchMove", [{ x: from.x, y: from.y - 10 * step }]);
    await touch(cdp, "touchEnd", []);
    await expect.poll(async () => (await tile.boundingBox())!.y).toBeLessThan(box.y - 40);
    expect(await savedParts(page, "mirror-mount")).toHaveLength(0);
    await page.waitForTimeout(600);

    // a fast swipe coasts on until the tile is out of the tray's view
    await tile.scrollIntoViewIfNeeded();
    const now = (await tile.boundingBox())!;
    const start = { x: now.x + now.width / 2, y: now.y + now.height / 2 };
    // sideways off the tray first: a movement that starts up or down is its scroll
    await touch(cdp, "touchStart", [start]);
    for (let step = 1; step <= 10; step++) await touch(cdp, "touchMove", [{ x: start.x + 40 * step, y: start.y }]);
    for (let step = 1; step <= 10; step++) await touch(cdp, "touchMove", [{ x: start.x + 400, y: start.y + 60 * step }]);
    await touch(cdp, "touchEnd", []);
    await expect.poll(() => savedParts(page, "mirror-mount")).toHaveLength(1);
    await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
    await expect(tray).toHaveCount(0);
  });

  test("the + opens the parts, and it, the bare table or a selection closes them", async ({ page, context }) => {
    await openPhoneTable(page);
    const cdp = await context.newCDPSession(page);
    const tray = page.getByRole("complementary", { name: "Parts" });
    const add = page.getByRole("button", { name: "Add", exact: true });
    const menu = (await page.getByRole("button", { name: "QUOP menu" }).boundingBox())!;
    expect((await add.boundingBox())!.x, "the + is clear of QUOP").toBeGreaterThanOrEqual(menu.x + menu.width);
    await expect(tray).toHaveCount(0);
    await add.tap();
    await expect(tray).toBeVisible();
    await add.tap();
    await expect(tray).toHaveCount(0);
    await add.tap();
    await expect(tray).toBeVisible();
    await tapAt(cdp, { x: 600, y: 1000 });
    await expect(tray).toHaveCount(0);
    await tapPart(page, context, "L1");
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
    await add.tap();
    await expect(tray).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toHaveCount(0);
  });

  test("a tapped tile lands mid-view and waits for Place", async ({ page }) => {
    await openPhoneTable(page);
    await page.getByRole("button", { name: "Add", exact: true }).tap();
    await page.getByRole("complementary", { name: "Parts" }).getByRole("button", { name: "Iris", exact: true }).tap();
    await expect.poll(() => savedParts(page, "iris")).toHaveLength(1);
    const place = page.getByRole("button", { name: "Place", exact: true });
    await expect(place).toBeVisible();
    // the panel stays out of the way until the part is placed
    await expect(page.getByRole("complementary", { name: "Inspector" })).toHaveCount(0);
    await place.tap();
    await expect(place).toHaveCount(0);
    await expect.poll(() => savedParts(page, "iris")).toHaveLength(1);
  });

  test("the panel shows one thing at a time", async ({ page, context }) => {
    await openPhoneTable(page);
    const panel = (name: string) => page.getByRole("complementary", { name, exact: true });
    await tapPart(page, context, "L1");
    await expect(panel("Inspector")).toBeVisible();
    await page.getByRole("button", { name: /^Light/ }).tap();
    await expect(panel("Light")).toBeVisible();
    await expect(panel("Inspector")).toHaveCount(0);
    await page.getByRole("button", { name: "View", exact: true }).tap();
    await expect(panel("View")).toBeVisible();
    await expect(panel("Light")).toHaveCount(0);
    await tapPart(page, context, "L1");
    await expect(panel("Inspector")).toBeVisible();
    await expect(panel("View")).toHaveCount(0);
  });

  test("a Monitor's reading stands beside the panel while a part is selected", async ({ page, context }) => {
    await openSceneOnPhone(page, [
      LASER, { ...L1_PART, position: [-50, 100, 0] },
      { id: "mon", type: "monitor", label: "Mon", position: [100, 100, 0], orientation: [0, 0, 0, 1] },
    ], 28);
    const readings = page.getByRole("list", { name: "Monitors" });
    await expect(readings).toHaveCount(0);
    await tapPart(page, context, "L1");
    await expect(readings).toHaveText(/^Mon100% · r /);
    const line = (await readings.boundingBox())!;
    const panel = (await page.getByRole("complementary", { name: "Inspector" }).boundingBox())!;
    expect(line.x + line.width).toBeLessThanOrEqual(panel.x);
  });

  test("a mode says what to tap at the foot of the table, and its button ends it", async ({ page }) => {
    await openPhoneTable(page);
    await page.getByRole("button", { name: "QUOP menu" }).tap();
    await page.getByRole("button", { name: "Frame", exact: true }).tap();
    const strip = page.getByRole("complementary", { name: "Controls" });
    await expect(strip).toContainText("Drag a box, or tap corners");
    await strip.getByRole("button", { name: "Cancel" }).tap();
    await expect(strip).toHaveCount(0);
  });

  test("a beam is drawn with the buttons at the foot of the table, and no panel covers it", async ({ page, context }) => {
    const { cdp, laser, lens, inspector } = await openTwoParts(page, context);
    const strip = await startDrawing(page, "Beam");
    await tapAt(cdp, laser);
    await expect(strip).toContainText("From Laser");
    await tapAt(cdp, lens);
    await expect(strip).toContainText("2 stops, to L1");
    await expect(inspector).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    await strip.getByRole("button", { name: "Done" }).tap();
    await expect.poll(async () => (await saved(page, "beams")).length).toBe(1);
    await expect(strip).toHaveCount(0);
  });

  test("the guide tags the tablet's controls", async ({ page }) => {
    await openPhoneTable(page);
    await page.getByRole("button", { name: "QUOP menu" }).tap();
    await page.getByRole("button", { name: "Guide", exact: true }).tap();
    await expect(page.getByRole("heading", { name: "Quick guide" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Controls" }).getByRole("listitem")).toHaveText([
      "Add a part", "Search · draw · open · save", "Undo · redo", "Lasers, checks", "From above · labels · shadows",
    ]);
  });

  test("no key is named until a keyboard is used", async ({ page }) => {
    await openPhoneTable(page);
    const menu = page.getByRole("button", { name: "QUOP menu" });
    const keys = page.getByRole("combobox", { name: "Keys" });
    await menu.tap();
    await expect(page.getByRole("combobox", { name: "Theme" })).toBeVisible();
    await expect(keys).toHaveCount(0);

    // typing in a text field may be the on-screen keyboard
    await page.getByRole("button", { name: "Search", exact: true }).tap();
    await page.getByRole("combobox").pressSequentially("lens");
    // the first Esc clears the field, the second closes the search
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Search" })).toBeHidden();
    await menu.tap();
    await expect(keys).toHaveCount(0);

    await page.keyboard.press("Shift");
    await expect(keys).toBeVisible();
    await page.getByRole("button", { name: "Cheat sheet", exact: true }).tap();
    await expect(page.locator("#builder-cheat-sheet")).toBeVisible();
  });
});

async function startDrawing(page: Page, what: "Beam" | "Frame" | "Cable") {
  await page.getByRole("button", { name: "QUOP menu" }).tap();
  await page.getByRole("button", { name: what, exact: true }).tap();
  return page.getByRole("complementary", { name: "Controls" });
}

const saved = (page: Page, list: "beams" | "frames" | "connections") =>
  page.evaluate(([key, name]) => JSON.parse(localStorage.getItem(key)!)[name], [SCENE_KEY, list]);

/** Taps a frame's corners in turn, each once the bar has counted the one before. */
async function tapCorners(cdp: CDPSession, bar: Locator, corners: Finger[]) {
  for (const [at, corner] of corners.entries()) {
    await tapAt(cdp, corner);
    await expect(bar).toContainText(at === 0 ? "1 corner" : `${at + 1} corners`);
  }
}

const FRAME_CORNERS = [{ x: 120, y: 400 }, { x: 260, y: 400 }, { x: 260, y: 460 }, { x: 120, y: 460 }];

test("a frame drawn by touch takes a corner back, and Done finishes it", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const bar = await startDrawing(page, "Frame");
  await expect(bar).toContainText("Drag a box, or tap corners");
  await expect(bar.getByRole("button", { name: "Back" })).toBeDisabled();
  await tapCorners(cdp, bar, FRAME_CORNERS);
  await bar.getByRole("button", { name: "Back" }).tap();
  await expect(bar).toContainText("3 corners");
  await bar.getByRole("button", { name: "Done" }).tap();
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Frame" })).toBeVisible();
  await expect.poll(async () => (await saved(page, "frames")).length).toBe(1);
});

test("a tap near a frame's first corner finishes it", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const bar = await startDrawing(page, "Frame");
  await tapCorners(cdp, bar, FRAME_CORNERS);
  await tapAt(cdp, { x: FRAME_CORNERS[0].x - 12, y: FRAME_CORNERS[0].y - 12 });
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Frame" })).toBeVisible();
});

test("a second finger while a frame's box is dragged out leaves no frame", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const bar = await startDrawing(page, "Frame");
  await touch(cdp, "touchStart", [FRAME_CORNERS[0]]);
  for (let step = 1; step <= 5; step++) await touch(cdp, "touchMove", [{ x: 120 + 20 * step, y: 400 + 10 * step }]);
  await touch(cdp, "touchStart", [{ x: 220, y: 450 }, { x: 300, y: 300 }]);
  await touch(cdp, "touchEnd", []);
  await expect(bar).toContainText("Drag a box, or tap corners");
  expect(await saved(page, "frames")).toEqual([]);
});

test("a beam drawn by touch takes a stop back, and Done saves it", async ({ page, context }) => {
  const { cdp, laser, lens } = await openTwoParts(page, context);
  const bar = await startDrawing(page, "Beam");
  await expect(bar).toContainText("Tap parts in order");
  await tapAt(cdp, lens);
  await expect(bar).toContainText("From L1");
  await expect(bar.getByRole("button", { name: "Done" })).toBeDisabled();
  await bar.getByRole("button", { name: "Back" }).tap();
  await expect(bar).toContainText("Tap parts in order");
  await tapAt(cdp, laser);
  await expect(bar).toContainText("From Laser");
  await tapAt(cdp, lens);
  await expect(bar).toContainText("2 stops, to L1");
  await bar.getByRole("button", { name: "Done" }).tap();
  await expect.poll(async () => (await saved(page, "beams")).map((beam: { path: string[] }) => beam.path)).toEqual([["laser", "l1"]]);
  await expect(page.getByRole("toolbar", { name: "Tabletop" })).toBeVisible();
});

test("a swipe or a pinch that starts on a part while drawing moves the view and picks nothing", async ({ page, context }) => {
  const { cdp, lens } = await openTwoParts(page, context);
  const bar = await startDrawing(page, "Beam");
  await touch(cdp, "touchStart", [lens]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: lens.x, y: lens.y + 8 * step }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(async () => (await footOf(page, "L1")).y, { timeout: GLIDE_MS }).toBeGreaterThan(lens.y + 40);
  await expect(bar).toContainText("Tap parts in order");

  await page.waitForTimeout(600);
  const moved = await footOf(page, "L1");
  await touch(cdp, "touchStart", [moved]);
  await touch(cdp, "touchStart", [moved, { x: moved.x + 60, y: moved.y + 60 }]);
  await touch(cdp, "touchEnd", []);
  await expect(bar).toContainText("Tap parts in order");
});

test("a cable's kind is picked in the bar, and its second tap adds it", async ({ page, context }) => {
  const { cdp, laser, lens, inspector } = await openTwoParts(page, context);
  const bar = await startDrawing(page, "Cable");
  await bar.getByRole("button", { name: "Cable", exact: true }).tap();
  await expect(bar.getByRole("button", { name: "Cable", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tapAt(cdp, laser);
  await expect(bar).toContainText("From Laser, to…");
  await tapAt(cdp, lens);
  await expect(inspector.getByRole("heading", { name: "Cable" })).toBeVisible();
  await expect.poll(async () => (await saved(page, "connections")).map(({ kind, from, to }: { kind: string; from: string; to: string }) => ({ kind, from, to })))
    .toEqual([{ kind: "cable", from: "laser", to: "l1" }]);
});

const THIN_PARTS = [
  { id: "p", type: "periscope", label: "Riser", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
  { id: "i", type: "iris", label: "Iris", position: [150, 100, 0], orientation: [0, 0, 0, 1] },
];

test("a tap beside a thin part selects the nearest one, and a swipe from there only pans", async ({ page, context }) => {
  await openSceneOnPhone(page, THIN_PARTS, 28);
  const cdp = await context.newCDPSession(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const heading = (name: string) => inspector.getByRole("heading", { name, exact: true });
  const riser = await footOf(page, "Riser");
  const iris = await footOf(page, "Iris");
  // the way from one to the other, so a tap can lean towards its neighbour
  const awayPx = iris.x - riser.x;
  const leanPx = Math.min(16, awayPx * 0.35);

  await touch(cdp, "touchStart", [{ x: riser.x + leanPx, y: riser.y }]);
  for (let step = 1; step <= 6; step++) await touch(cdp, "touchMove", [{ x: riser.x + leanPx, y: riser.y + 6 * step }]);
  await touch(cdp, "touchEnd", []);
  await expect(heading("Riser")).toHaveCount(0);

  const riserNow = await footOf(page, "Riser");
  await tapAt(cdp, { x: riserNow.x + leanPx, y: riserNow.y });
  await expect(heading("Riser")).toBeVisible();
  const irisNow = await footOf(page, "Iris");
  await tapAt(cdp, { x: irisNow.x - leanPx, y: irisNow.y });
  await expect(heading("Iris")).toBeVisible();
});

test("a swipe from beside the selected part drags it", async ({ page, context }) => {
  await openSceneOnPhone(page, THIN_PARTS, 28);
  const cdp = await context.newCDPSession(page);
  await tapAt(cdp, await footOf(page, "Iris"));
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Iris", exact: true })).toBeVisible();
  const foot = await footOf(page, "Iris");
  const beside = { x: foot.x + 16, y: foot.y };
  await touch(cdp, "touchStart", [beside]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: beside.x, y: beside.y + 6 * step }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual(THIN_PARTS[1].position);
  expect((await savedPositions(page))[0]).toEqual(THIN_PARTS[0].position);
});

test("a second finger during a frame's reshape puts the frame back", async ({ page, context }) => {
  const corners = [[-130, 60], [-30, 60], [-30, 150], [-130, 150]];
  await page.addInitScript(({ key, corners }) => {
    localStorage.setItem(key, JSON.stringify({
      version: 30,
      components: [
        { id: "l1", type: "lens", label: "L1", position: [-150, 100, 0], orientation: [0, 0, 0, 1] },
        { id: "l2", type: "lens", label: "L2", position: [0, 100, 0], orientation: [0, 0, 0, 1] },
      ],
      beams: [], connections: [], groups: [], frames: [{ id: "box", label: "Box", corners, color: "#ff8a3d" }],
    }));
  }, { key: SCENE_KEY, corners });
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await lookFromAbove(page);
  const savedCorners = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).frames[0].corners, SCENE_KEY);
  const left = await footOf(page, "L1");
  const right = await footOf(page, "L2");
  const pxPerMm = (right.x - left.x) / 150;
  const at = (xMm: number, zMm: number) => ({ x: right.x + xMm * pxPerMm, y: right.y + zMm * pxPerMm });

  const cdp = await context.newCDPSession(page);
  // the first press on its edge selects the frame; the next, on a corner, reshapes it
  await tapAt(cdp, at(-60, 60));
  const corner = at(-30, 150);
  await touch(cdp, "touchStart", [corner]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: corner.x + 5 * step, y: corner.y + 5 * step }]);
  await expect.poll(savedCorners).not.toEqual(corners);
  await touch(cdp, "touchStart", [{ x: corner.x + 40, y: corner.y + 40 }, { x: 60, y: 120 }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(savedCorners).toEqual(corners);
});
