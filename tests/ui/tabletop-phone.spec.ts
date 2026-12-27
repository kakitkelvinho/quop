import type { CDPSession, Page } from "@playwright/test";
import { expect, test } from "./checks";

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

const SCENE_KEY = "quop.builder.scene.v1";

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
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
}

/** Where a part stands on screen: its label's foot. */
async function footOf(page: Page, name: string) {
  const label = page.locator(".builderLabel").filter({ hasText: new RegExp(`^${name}$`) });
  await expect(label).toBeVisible();
  return label.evaluate((element) => {
    const rect = element.closest(".builderCallout")!.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
}

const savedPositions = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).components.map((part: { position: number[] }) => part.position), SCENE_KEY);

type Finger = { x: number; y: number };
const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", fingers: Finger[]) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: fingers.map((finger, index) => ({ ...finger, id: index + 1 })) });

test("a tapped part opens a folded sheet, so it stays in view, and then drags", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, "L1");
  await tapAt(cdp, foot);
  await touch(cdp, "touchStart", [foot]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: foot.x + 8 * step, y: foot.y - 4 * step }]);
  await touch(cdp, "touchEnd", []);

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Lens", exact: true })).toBeVisible();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
  await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual([0, 100, 0]);

  await inspector.getByRole("button", { name: "Unfold the inspector" }).tap();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();
  await inspector.getByRole("button", { name: "Fold the inspector" }).tap();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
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
  await expect(page.getByRole("button", { name: /^Undo/ })).toBeDisabled();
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
  await expect(inspector.getByRole("heading", { name: "Lens", exact: true })).toBeVisible();
  expect(await smallTargets(page), "buttons with a hit area under 44 px").toEqual([]);

  await inspector.getByRole("button", { name: "Unfold the inspector" }).tap();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();
  expect(await smallTargets(page), "buttons with a hit area under 44 px, inspector unfolded").toEqual([]);

  await page.getByRole("button", { name: "Add", exact: true }).tap();
  await expect(page.getByRole("menuitem", { name: /Part: Open the parts panel/ })).toBeVisible();
  expect(await smallTargets(page), "buttons with a hit area under 44 px, + menu open").toEqual([]);
});

test.describe("a landscape phone", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("a part on the right of the table opens a folded inspector, so it can still be dragged", async ({ page, context }) => {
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
    await page.getByRole("button", { name: "Camera", exact: true }).click();
    await page.getByRole("menuitem", { name: /Top: Top view/ }).click();

    const cdp = await context.newCDPSession(page);
    const foot = await footOf(page, "L1");
    // the part stands where the wide inspector panel would cover it
    expect(foot.x).toBeGreaterThan(844 - 0.9 * 16 - 16.5 * 16);
    await tapAt(cdp, foot);
    await touch(cdp, "touchStart", [foot]);
    for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: foot.x - 8 * step, y: foot.y - 2 * step }]);
    await touch(cdp, "touchEnd", []);

    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector.getByRole("heading", { name: "Lens", exact: true })).toBeVisible();
    await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
    await expect.poll(async () => (await savedPositions(page))[1]).not.toEqual([300, 100, 0]);

    await inspector.getByRole("button", { name: "Unfold the inspector" }).tap();
    await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();
  });
});

type SceneComponent = { id: string; type: string; label: string; position: number[]; orientation: number[] };

async function openSceneOnPhone(page: Page, components: SceneComponent[]) {
  await page.addInitScript(([key, parts]) => {
    localStorage.setItem(key as string, JSON.stringify({ version: 23, components: parts, beams: [], connections: [], frames: [], groups: [] }));
  }, [SCENE_KEY, components] as const);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
}

const savedOrientations = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).components.map((part: { orientation: number[] }) => part.orientation), SCENE_KEY);

async function tapPart(page: Page, context: import("@playwright/test").BrowserContext, name: string) {
  const cdp = await context.newCDPSession(page);
  const foot = await footOf(page, name);
  await touch(cdp, "touchStart", [foot]);
  await touch(cdp, "touchEnd", []);
}

const LASER: SceneComponent = { id: "laser", type: "laser-source", label: "Laser", position: [-150, 100, 0], orientation: [0, 0, 0, 1] };

test("the folded head turns a part without unfolding", async ({ page, context }) => {
  await openSceneOnPhone(page, [LASER, { id: "l1", type: "lens", label: "L1", position: [0, 100, 0], orientation: [0, 0, 0, 1] }]);
  const before = await savedOrientations(page);
  await tapPart(page, context, "L1");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Lens", exact: true })).toBeVisible();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
  await inspector.getByRole("button", { name: /^Rotate \+15°/ }).tap();
  await expect.poll(async () => (await savedOrientations(page))[1]).not.toEqual(before[1]);
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
  // a lens has no Reflection section, so no Flip
  await expect(inspector.getByRole("button", { name: /^Flip|^Step turn/ })).toHaveCount(0);

  // unfolded, the head's buttons give way to the ones in Placement: one Rotate +15° shows
  await inspector.getByRole("button", { name: "Unfold the inspector" }).tap();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeVisible();
  await expect(inspector.getByRole("button", { name: /^Rotate \+15°/ })).toHaveCount(1);
});

test("the folded head flips a mirror", async ({ page, context }) => {
  await openSceneOnPhone(page, [LASER, { id: "m1", type: "mirror-mount", label: "M1", position: [0, 100, 0], orientation: [0, 0, 0, 1] }]);
  const before = await savedOrientations(page);
  await tapPart(page, context, "M1");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
  await inspector.getByRole("button", { name: "Flip (F)" }).tap();
  await expect.poll(async () => (await savedOrientations(page))[1]).not.toEqual(before[1]);
  await expect(inspector.getByRole("textbox", { name: "Label" })).toBeHidden();
});

test.describe("a 375 px phone", () => {
  test.use({ viewport: { width: 375, height: 664 } });

  test("the folded head of a long-named part stays on one line", async ({ page, context }) => {
    await openSceneOnPhone(page, [LASER, { id: "fc", type: "fiber-collimator", label: "FC", position: [0, 100, 0], orientation: [0, 0, 0, 1] }]);
    await tapPart(page, context, "FC");
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector.getByRole("heading", { name: "Fibre collimator", exact: true })).toBeVisible();
    await expect(inspector.getByRole("button", { name: /^Rotate \+15°/ })).toBeVisible();
    const head = await inspector.locator(".builderInspector__head").evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      height: element.getBoundingClientRect().height,
    }));
    expect(head.scrollWidth).toBeLessThanOrEqual(head.clientWidth);
    expect(head.height).toBeLessThan(48);
  });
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
  let finger = foot;
  for (let step = 1; step <= 8; step++) {
    finger = { x: foot.x + 8 * step, y: foot.y - 4 * step };
    await touch(cdp, "touchMove", [finger]);
  }
  await expect(readout).toBeVisible();
  await expect(readout).toHaveAttribute("aria-hidden", "true");
  // The badge appears at an early move; the last move reaches it a frame after CDP returns.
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

const L1_PART: SceneComponent = { id: "l1", type: "lens", label: "L1", position: [0, 100, 0], orientation: [0, 0, 0, 1] };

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
  await touch(cdp, "touchStart", [point]);
  await touch(cdp, "touchEnd", []);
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
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();

  await holdBox(page, cdp, both.from, both.to);
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
  expect(await savedPositions(page)).toEqual(before);

  // a box round the lens alone replaces the two, it doesn't add to them
  await holdBox(page, cdp, lensOnly.from, lensOnly.to);
  await expect(inspector.getByRole("heading", { name: "Lens", exact: true })).toBeVisible();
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
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();
  await touch(cdp, "touchStart", [both.from]);
  await expect(page.locator(".builderHoldRing")).toBeVisible();
  await touch(cdp, "touchEnd", []);
  await expect(page.locator(".builderHoldRing")).toHaveCount(0);
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();
});

test("Select mode: taps add and take out parts, the table does nothing, Done ends it", async ({ page, context }) => {
  const { cdp, laser, lens, inspector } = await openTwoParts(page, context);
  await tapAt(cdp, laser);
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();
  await inspector.getByRole("button", { name: "Select more parts" }).tap();
  await expect(page.getByText("Hold, drag").first()).toBeVisible();

  await tapAt(cdp, lens);
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
  await tapAt(cdp, lens);
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();

  // bare table does nothing: no deselect
  await tapAt(cdp, { x: lens.x, y: lens.y - 150 });
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();

  const done = inspector.getByRole("button", { name: "Done selecting" });
  await expect(done).toHaveAttribute("aria-pressed", "true");
  await done.tap();
  await expect(page.getByText("Hold, drag")).toHaveCount(0);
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
  await page.getByRole("button", { name: "Group parts" }).tap();
  await tapAt(cdp, laser);
  await tapAt(cdp, lens);
  await expect(inspector.getByRole("heading", { name: "2 parts selected", exact: true })).toBeVisible();
});

async function openEmptyTable(page: Page) {
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ version: 23, components: [], beams: [], connections: [], frames: [], groups: [] }));
  }, SCENE_KEY);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
}

async function pickPart(page: Page, name: RegExp) {
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  await page.getByRole("menuitem", { name: /Part: Open the parts panel/ }).tap();
  const parts = page.getByRole("complementary", { name: "Parts" });
  await parts.getByRole("button", { name }).first().tap();
  await expect(parts).toBeHidden();
}

const savedParts = (page: Page, type: string) =>
  page.evaluate(([key, kind]) => (JSON.parse(localStorage.getItem(key as string)!).components as { type: string; position: number[] }[])
    .filter((part) => part.type === kind).map((part) => part.position), [SCENE_KEY, type] as const);

test("a picked part lands mid-view with Place and Cancel above it", async ({ page }) => {
  await openEmptyTable(page);
  await pickPart(page, /Mirror/);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Mirror", exact: true })).toBeVisible();
  const place = page.getByRole("button", { name: "Place", exact: true });
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(place).toBeVisible();
  await expect(cancel).toBeVisible();
  await expect.poll(async () => (await savedParts(page, "mirror-mount")).length).toBe(1);

  // near the middle of the view, and the island clears the part, each button a finger's size
  const centre = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
  const foot = await footOf(page, "Mirror");
  expect(Math.hypot(foot.x - centre.x, foot.y - centre.y)).toBeLessThan(120);
  for (const button of [place, cancel]) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y + box.height).toBeLessThan(foot.y);
  }

  await place.tap();
  await expect(place).toBeHidden();
  await expect(cancel).toBeHidden();
  await expect(inspector).toBeHidden();
  expect(await savedParts(page, "mirror-mount")).toHaveLength(1);
});

test("a picked part can be dragged before Place keeps it where it was dropped", async ({ page, context }) => {
  await openEmptyTable(page);
  await pickPart(page, /^Lens/);
  const place = page.getByRole("button", { name: "Place", exact: true });
  await expect(place).toBeVisible();
  const [landed] = await savedParts(page, "lens");
  const cdp = await context.newCDPSession(page);
  const foot = await page.locator(".builderLabel").first().evaluate((element) => {
    const rect = element.closest(".builderCallout")!.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  });
  const start = foot;
  await touch(cdp, "touchStart", [start]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: start.x + 15 * step, y: start.y }]);
  // the island steps aside while the part is dragged
  await expect(place).toBeHidden();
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
  await pickPart(page, /^Lens/);
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).tap();
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(0);
  await expect(page.getByRole("button", { name: "Place", exact: true })).toBeHidden();
  await page.getByRole("button", { name: /^Undo/ }).tap();
  await expect.poll(async () => (await savedParts(page, "lens")).length).toBe(1);
});

test("two parts picked in a row don't share a spot", async ({ page }) => {
  await openEmptyTable(page);
  await pickPart(page, /^Lens/);
  await pickPart(page, /^Lens/);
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
  await expect.poll(async () => (await footOf(page, "L1")).y).toBeGreaterThan(lens.y + 50);
  await expect(inspector).toBeHidden();
  expect(await savedPositions(page)).toEqual(before);
  await expect(page.getByRole("button", { name: /^Undo/ })).toBeDisabled();

  // with the laser selected, a swipe on the lens still pans, and the laser stays selected
  await page.waitForTimeout(600);
  await tapAt(cdp, await footOf(page, "Laser"));
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();
  await swipe(await footOf(page, "L1"), 0, -60);
  await expect(inspector.getByRole("heading", { name: "Laser source", exact: true })).toBeVisible();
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
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  const cdp = await context.newCDPSession(page);
  const route = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).connections[0].routeOffsetMm, SCENE_KEY);
  const label = page.locator(".builderLabel").filter({ hasText: /^Fibre$/ });
  await expect(label).toBeVisible();
  // the name stands `lift` px above the cable
  const onCable = async () => {
    const box = (await label.boundingBox())!;
    const lift = await label.evaluate((element) => -Number(new DOMMatrix(getComputedStyle(element).transform).m42));
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 + lift };
  };
  const handle = page.locator('[data-connection-route-handle="f"]');

  const from = await onCable();
  await touch(cdp, "touchStart", [from]);
  for (let step = 1; step <= 8; step++) await touch(cdp, "touchMove", [{ x: from.x, y: from.y + 8 * step }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(async () => (await onCable()).y).toBeGreaterThan(from.y + 40);
  await expect(handle).toHaveCount(0);
  expect(await route()).toBeUndefined();

  await page.waitForTimeout(600);
  await tapAt(cdp, await onCable());
  await expect(handle).toBeVisible();
  expect(await route()).toBeUndefined();
});

test.describe("on a tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("a tap on the folded head's Delete deletes the part", async ({ page, context }) => {
    await openPhoneTable(page);
    const cdp = await context.newCDPSession(page);
    await tapAt(cdp, await footOf(page, "L1"));
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    const remove = (await inspector.getByRole("button", { name: "Delete (Delete)" }).boundingBox())!;
    const close = (await inspector.getByRole("button", { name: "Deselect (Esc)" }).boundingBox())!;
    expect(close.y + close.height, "the close button is clear above Delete").toBeLessThanOrEqual(remove.y);
    await tapAt(cdp, { x: remove.x + remove.width / 2, y: remove.y + remove.height / 2 });
    await expect.poll(async () => (await savedPositions(page)).length).toBe(1);
  });

  test("Help opens over the inspector", async ({ page, context }) => {
    await openPhoneTable(page);
    await tapAt(await context.newCDPSession(page), await footOf(page, "L1"));
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
    await page.getByRole("button", { name: "Help", exact: true }).tap();
    await page.getByRole("menuitem", { name: /^Guide/ }).tap();
    await expect(page.getByRole("heading", { name: "Quick guide" })).toBeVisible();
  });

  test("no key is named until a keyboard is used", async ({ page }) => {
    await openPhoneTable(page);
    const keysMenu = page.getByRole("button", { name: /^Keys:/ });
    await expect(keysMenu).toHaveCount(0);
    await expect(page.locator(".builderSearchField__key")).toHaveCount(0);

    // typing in a text field may be the on-screen keyboard
    await page.getByRole("button", { name: "Search", exact: true }).tap();
    await page.getByRole("combobox").pressSequentially("lens");
    // the first Esc clears the field, the second closes the search
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Search" })).toBeHidden();
    await expect(keysMenu).toHaveCount(0);

    await page.keyboard.press("Shift");
    await expect(keysMenu).toBeVisible();
  });
});

test("a frame drawn by touch names taps, and a tap on its first corner finishes it", async ({ page, context }) => {
  await openPhoneTable(page);
  const cdp = await context.newCDPSession(page);
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  await page.getByRole("menuitem", { name: /^Frame/ }).tap();
  const badge = page.locator(".builderModeBadge");
  await expect(badge).toContainText("Tap corner");
  await expect(badge).not.toContainText(/Esc|Enter|Click/);
  const corners = [{ x: 120, y: 400 }, { x: 260, y: 400 }, { x: 260, y: 460 }, { x: 120, y: 460 }];
  for (const corner of corners) await tapAt(cdp, corner);
  await expect(badge).toContainText("First corner done");
  await tapAt(cdp, corners[0]);
  await expect(badge).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Frame" })).toBeVisible();
});
