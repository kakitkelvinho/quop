import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { hashToScene, hasWork, sceneToHash } from "./share-link.ts";
import { alongSides, editedSlide, keptCorner, outerBox, pictureRect, pictureSpot, slideMarginPx, slideUnitPx, snapBox, textRect, textSpot, turnOf } from "./slide-layout.ts";
import { beside, fromTheOtherSide, halfAround, halfAt, halfRegion, holdFrom, holdInHalf, offSlide, pictureInHalf, secondRegion, setupRegion, stackInHalf, startedAt, textInHalf, textUnder } from "./slide-halves.ts";
import { depthMm, depthRange, flightMs, flightPose, openingView, poseOn, samePose, SLIDE_FOV_DEG, type Box, type Pose } from "./slide-view.ts";
import { insertSlide, moveSlide, newSlide, newText, parseSlides, pick, PICTURE_WIDTH_RANGE, pictureNames, removeItem, SLIDE_LIMIT, steppedSize, TEXT_SIZE_RANGE, updateSlide, updateText, withSlides } from "./slides.ts";
import { DEFAULT_SCENE, EMPTY_SCENE, parseScene, serializeScene, type Slide, type SlideView, type Vec3 } from "./types.ts";

const VIEW: SlideView = { positionMm: [620, 620, 1250], targetMm: [30, 45, 0], aspect: 16 / 9 };
const PARTS: Box[] = [
  { min: [-340, 0, -190], max: [-260, 130, -110] },
  { min: [-170, 0, 80], max: [-130, 130, 120] },
  { min: [250, 0, -220], max: [390, 150, -80] },
];
const PHONE = 390 / 780;

/** A point on screen, from the middle, in half-widths and half-heights. */
function project(point: Vec3, { positionMm, targetMm }: Pose, aspect: number): [number, number] {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
  const forward = unit(sub(targetMm, positionMm));
  const right = unit(cross(forward, [0, 1, 0]));
  const from = sub(point, positionMm);
  const half = dot(from, forward) * Math.tan((SLIDE_FOV_DEG * Math.PI) / 360);
  return [dot(from, right) / half / aspect, dot(from, cross(right, forward)) / half];
}

const middle = ({ min, max }: Box): Vec3 => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
const near = (a: Vec3, b: Vec3, tolerance = 1e-6) => a.every((value, index) => Math.abs(value - b[index]) < tolerance);

const slides: Slide[] = [
  { id: "a", layout: "words", view: VIEW, texts: [{ id: "t", text: "One laser,\ntwo paths", x: 0, y: 0, size: 58 }], pictures: [] },
  { id: "b", layout: "setup", view: { ...VIEW, aspect: PHONE }, texts: [{ id: "u", text: "λ/2 → ½", x: 1, y: 0.25, size: 28, width: 330, depth: 0.4, turn: -8 }], pictures: [{ id: "p", picture: "0123456789abcdef0123456789abcdef", x: 0.5, y: 1, width: 560, ratio: 1.5, depth: 1, turn: 90 }] },
  { id: "c", layout: "row", setupHalf: 1, view: { ...VIEW, aspect: 8 / 9 }, texts: [], pictures: [] },
  { id: "d", layout: "column", view: VIEW, texts: [], pictures: [] },
];

describe("a Setup's Slides", () => {
  it("come back unchanged from a file and from a share link", () => {
    const setup = parseScene({ ...DEFAULT_SCENE, slides })!;
    assert.deepEqual(setup.slides, slides);
    assert.deepEqual(parseScene(JSON.parse(serializeScene(setup)))?.slides, slides);
    assert.deepEqual(hashToScene(sceneToHash(setup))?.slides, slides);
  });

  it("are absent from a Setup without any, and from a file older than version 33", () => {
    assert.ok(!("slides" in parseScene({ ...DEFAULT_SCENE, slides: [] })!));
    assert.ok(!("slides" in parseScene({ ...DEFAULT_SCENE, version: 32, slides })!));
    assert.ok(!("slides" in withSlides({ ...DEFAULT_SCENE, slides }, [])));
  });

  it("count as work that opening a shared Setup would lose", () => {
    assert.equal(hasWork({ ...EMPTY_SCENE, slides }), true);
    assert.equal(hasWork({ ...parseScene(DEFAULT_SCENE)!, slides }), true);
  });

  it("drop what can't be shown and hold numbers to their ranges", () => {
    const parsed = parseSlides([
      null, { id: "no view" }, { id: "nowhere", view: { ...VIEW, positionMm: VIEW.targetMm } },
      { id: "a", view: VIEW, texts: [{ id: "blank", text: " " }, { id: "far", text: "x", x: 9, y: -1, size: 9999, width: 1 }, 4], pictures: [{ id: "elsewhere", picture: "https://example.com/a.png", width: 100, ratio: 1 }, { ...slides[1].pictures[0], x: 7, width: 1 }] },
      { id: "a", view: VIEW },
    ]);
    assert.deepEqual(parsed, [{ id: "a", layout: "setup", view: VIEW, texts: [{ id: "far", text: "x", x: 1, y: 0, size: TEXT_SIZE_RANGE[1], width: 60 }], pictures: [{ ...slides[1].pictures[0], x: 1, width: PICTURE_WIDTH_RANGE[0] }] }]);
    assert.equal(parseSlides(Array.from({ length: 150 }, (_, id) => ({ id: `${id}`, view: VIEW }))).length, SLIDE_LIMIT);
  });

  it("keep a half for the setup only when they are split", () => {
    const [row, whole, odd] = parseSlides([{ id: "a", layout: "row", setupHalf: 0, view: VIEW }, { id: "b", layout: "setup", setupHalf: 0, view: VIEW }, { id: "c", layout: "row", setupHalf: 2, view: VIEW }]);
    assert.equal(row.setupHalf, 0);
    assert.ok(!("setupHalf" in whole) && !("setupHalf" in odd));
    assert.deepEqual([row, whole, odd].map(setupRegion), [halfRegion("row", 0), { x: 0, y: 0, width: 1, height: 1 }, null]);
  });

  it("keep a second view only beside the setup, and tell the two either way round", () => {
    const secondView = { ...VIEW, positionMm: [-900, 500, 700] as Vec3 };
    const [both, whole, neither] = parseSlides([{ id: "a", layout: "column", setupHalf: 1, view: VIEW, secondView }, { id: "b", layout: "setup", view: VIEW, secondView }, { id: "c", layout: "row", view: VIEW, secondView }]);
    assert.deepEqual([both, whole, neither].map(secondRegion), [halfRegion("column", 0), null, null]);
    assert.ok(!("secondView" in whole) && !("secondView" in neither));
    const turned = fromTheOtherSide(both);
    assert.deepEqual([turned.setupHalf, turned.view, turned.secondView], [0, secondView, VIEW]);
    assert.deepEqual(fromTheOtherSide(turned), both);
    assert.equal(fromTheOtherSide(whole), whole);
  });

  it("move, take their place in the list, and change one at a time", () => {
    const list = ["a", "b", "c"].map((id) => ({ ...newSlide(VIEW), id }));
    const order = (moved: Slide[]) => moved.map(({ id }) => id).join("");
    assert.equal(order(moveSlide(list, 0, 2)), "bca");
    assert.equal(order(moveSlide(list, 2, 0)), "cab");
    assert.equal(moveSlide(list, 1, 3), list);
    assert.equal(order(insertSlide(list, { ...newSlide(VIEW), id: "d" }, 1)), "adbc");
    const changed = updateSlide(slides, "a", (slide) => updateText(slide, "t", { text: "New" }));
    assert.equal(changed[0].texts[0].text, "New");
    assert.equal(changed[1], slides[1]);
  });

  it("start with a title at the top left, and give the next text a free spot", () => {
    const empty = newSlide(VIEW);
    const title = newText(empty)!;
    assert.deepEqual([title.x, title.y], [0, 0]);
    const second = newText({ ...empty, texts: [title] })!;
    assert.ok(second.size < title.size);
    assert.notDeepEqual([second.x, second.y], [0, 0]);
    assert.equal(newText({ ...empty, texts: Array.from({ length: 20 }, () => title) }), null);
    assert.equal(steppedSize(TEXT_SIZE_RANGE[1], 1), TEXT_SIZE_RANGE[1]);
  });
});

describe("a slide's pictures", () => {
  const size = fc.record({ width: fc.integer({ min: 200, max: 2560 }), height: fc.integer({ min: 200, max: 1600 }) });
  const fraction = fc.double({ min: 0, max: 1, noNaN: true });
  const picture = fc.record({ x: fraction, y: fraction, width: fc.integer({ min: 30, max: 4000 }), ratio: fc.double({ min: 0.05, max: 20, noNaN: true }) });

  it("stay whole on every screen, in their own shape", () => {
    fc.assert(fc.property(size, picture, (slide, placed) => {
      const { left, top, width, height } = pictureRect(placed, slide);
      return left >= -1e-6 && top >= -1e-6 && left + width <= slide.width + 1e-6 && top + height <= slide.height + 1e-6 && Math.abs(width / height / placed.ratio - 1) < 1e-6;
    }));
  });

  it("are read back from where they were put", () => {
    const slide = { width: 1280, height: 720 };
    const spot = pictureSpot(pictureRect({ x: 0.3, y: 0.8, width: 400, ratio: 2 }, slide), slide);
    assert.ok(Math.abs(spot.x - 0.3) < 1e-9 && Math.abs(spot.y - 0.8) < 1e-9);
  });

  it("are named once each, and leave a slide without its texts", () => {
    const twice = [slides[1], { ...slides[1], id: "c" }];
    assert.deepEqual(pictureNames({ ...EMPTY_SCENE, slides: twice }), [slides[1].pictures[0].picture]);
    const without = removeItem(slides[1], "p");
    assert.deepEqual([without.pictures.length, without.texts.length], [0, 1]);
  });
});

describe("a slide in two halves", () => {
  const size = fc.record({ width: fc.integer({ min: 300, max: 2560 }), height: fc.integer({ min: 300, max: 1600 }) });
  const split = fc.constantFrom("row" as const, "column" as const);
  const half = fc.constantFrom(0 as const, 1 as const);
  const within = (box: { left: number; top: number; width: number; height: number }, layout: "row" | "column", side: 0 | 1, slide: { width: number; height: number }) => {
    const room = halfRegion(layout, side);
    return box.left >= room.x * slide.width - 1e-6 && box.top >= room.y * slide.height - 1e-6
      && box.left + box.width <= (room.x + room.width) * slide.width + 1e-6 && box.top + box.height <= (room.y + room.height) * slide.height + 1e-6;
  };

  it("keeps a picture whole inside its half", () => {
    fc.assert(fc.property(size, split, half, fc.double({ min: 0.05, max: 20, noNaN: true }), (slide, layout, side, ratio) =>
      within(pictureRect(pictureInHalf({ id: "p", picture: "", x: 0, y: 0, width: 100, ratio }, layout, side, slide), slide), layout, side, slide)));
  });

  it("keeps a line of words inside its half, and finds them there again", () => {
    fc.assert(fc.property(size, split, half, (slide, layout, side) => {
      const text = textInHalf({ id: "t", text: "Words", x: 0, y: 0, size: 28 }, layout, side, slide);
      const box = textRect(text, { width: text.width! * slideUnitPx(slide), height: 28 * 1.15 * slideUnitPx(slide) }, slide);
      return within(box, layout, side, slide) && halfAt(layout, (box.left + box.width / 2) / slide.width, (box.top + box.height / 2) / slide.height) === side;
    }));
  });

  it("keeps growing words inside their half for as long as they fit, and lets them wrap there", () => {
    const at = fc.double({ min: 0, max: 1, noNaN: true });
    fc.assert(fc.property(size, split, half, at, at, at, at, (slide, layout, side, x, y, wide, tall) => {
      const hold = holdInHalf(layout, side, slide);
      const own = { width: wide * 0.9 * hold.widthPx, height: tall * (layout === "row" ? slide.height : slide.height / 2) * 0.5 };
      const held = hold.place({ id: "t", text: "Words", x, y, size: 28 }, own);
      const full = hold.place({ id: "t", text: "Words", x, y, size: 28 }, { ...own, width: hold.widthPx });
      return within(textRect(held, own, slide), layout, side, slide) && held.width === undefined && Math.abs(full.width! * slideUnitPx(slide) - hold.widthPx) < 1e-6;
    }));
  });

  it("starts words where the slide is pressed, and keeps them in that half as they grow", () => {
    const slide = { width: 1280, height: 720 };
    fc.assert(fc.property(fc.constantFrom(null, "row" as const, "column" as const), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0.05, max: 1, noNaN: true }), (layout, x, y, grown) => {
      const start = { left: x * slide.width, top: y * slide.height };
      const hold = holdFrom(start, layout, slide);
      const text = startedAt(newText(newSlide(VIEW))!, start, slide);
      const own = { width: hold.widthPx * grown, height: text.size * slideUnitPx(slide) * 1.15 };
      const box = textRect(hold.place(text, own), own, slide);
      const room = layout ? halfRegion(layout, halfAt(layout, x, y)) : { x: 0, y: 0, width: 1, height: 1 };
      assert.ok(box.left >= room.x * slide.width - 0.01 && box.left + box.width <= (room.x + room.width) * slide.width + 0.01);
      assert.ok(box.top >= room.y * slide.height - 0.01 && box.top + box.height <= (room.y + room.height) * slide.height + 0.01);
    }));
    const start = { left: slide.width * 0.3, top: slide.height * 0.4 };
    const text = startedAt(newText(newSlide(VIEW))!, start, slide);
    const own = { width: 90, height: text.size * slideUnitPx(slide) * 1.15 };
    const box = textRect(holdFrom(start, null, slide).place(text, own), own, slide);
    assert.ok(Math.abs(box.left - start.left) < 0.01 && Math.abs(box.top + box.height / 2 - start.top) < 0.01);
  });

  it("leaves the first view what the second doesn't take, also while that comes in", () => {
    for (const layout of ["row", "column"] as const) {
      for (const half of [0, 1] as const) {
        const region = halfRegion(layout, half);
        assert.deepEqual(beside(region), halfRegion(layout, half ? 0 : 1));
        assert.deepEqual(beside(offSlide(region)), { x: 0, y: 0, width: 1, height: 1 });
      }
    }
  });

  it("puts a second text under the first, and tells when a box reaches across", () => {
    const slide = { width: 1280, height: 720 };
    const text = { id: "t", text: "Words", x: 0, y: 0, size: 28 };
    const first = { left: 100, top: 300, width: 200, height: 60 };
    const box = textRect(textUnder(text, [first], "row", 0, slide), { width: 500, height: 32 }, slide);
    assert.ok(box.top > 360);
    const stacked = stackInHalf([{ text, heightPx: 90 }, { text: { ...text, id: "u" }, heightPx: 40 }], "column", 1, slide);
    const [one, two] = stacked.map((item, place) => textRect(item, { width: item.width! * slideUnitPx(slide), height: [90, 40][place] }, slide));
    assert.ok(one.top > 360 && one.top + one.height < two.top && two.top + two.height < 720);
    assert.equal(halfAround(first, "row", slide), 0);
    assert.equal(halfAround({ ...first, width: 700 }, "row", slide), null);
    assert.equal(halfAround({ ...first, top: 400 }, "column", slide), 1);
  });
});

describe("a turned box", () => {
  const box = fc.record({ left: fc.integer({ min: -500, max: 500 }), top: fc.integer({ min: -500, max: 500 }), width: fc.integer({ min: 1, max: 900 }), height: fc.integer({ min: 1, max: 900 }) });
  const deg = fc.integer({ min: -180, max: 180 });
  /** where its top left corner is on the screen */
  const corner = ({ left, top, width, height }: { left: number; top: number; width: number; height: number }, turn: number) => {
    const [x, y] = alongSides(-width / 2, -height / 2, -turn);
    return [left + width / 2 + x, top + height / 2 + y];
  };

  it("looks the same after whole turns, and is upright without an angle", () => {
    assert.deepEqual([0, 360, 335, -190, 180, 24.4].map(turnOf), [undefined, undefined, -25, 170, 180, 24]);
    fc.assert(fc.property(fc.integer({ min: -2000, max: 2000 }), (any) => { const turn = turnOf(any) ?? 0; return turn > -181 && turn <= 180 && (((turn - any) % 360) + 360) % 360 === 0; }));
  });

  it("keeps its corner where it was when it is resized", () => {
    fc.assert(fc.property(box, box, deg, (was, now, turn) => {
      const [before, after] = [corner(was, turn), corner(keptCorner(was, now, turn), turn)];
      return Math.hypot(before[0] - after[0], before[1] - after[1]) < 1e-6;
    }));
  });

  it("stays inside the upright box round it", () => {
    fc.assert(fc.property(box, deg, (own, turn) => {
      const outer = outerBox(own, turn);
      const [x, y] = corner(own, turn);
      return x >= outer.left - 1e-6 && y >= outer.top - 1e-6 && x <= outer.left + outer.width + 1e-6 && y <= outer.top + outer.height + 1e-6;
    }));
  });
});

describe("a text's depth", () => {
  it("goes from before the first part to behind the last, also on an empty table", () => {
    const range = depthRange(VIEW, PARTS);
    assert.ok(depthMm(range, 0) < range[0] && depthMm(range, 1) > range[1]);
    assert.ok(Number.isFinite(depthMm(depthRange(VIEW, []), 0.5)));
  });
});

describe("a change of slide", () => {
  it("leaves what looks the same on both, whatever its id", () => {
    const title = { id: "a", text: "Title", x: 0, y: 0, size: 58 };
    const before = [title, { ...title, id: "b", text: "Before" }];
    const after = [{ ...title, id: "c" }, { ...title, id: "d", text: "After" }];
    assert.deepEqual(pick(after, before, true).map(({ id }) => id), ["c"]);
    assert.deepEqual(pick(after, before, false).map(({ id }) => id), ["d"]);
  });
});

describe("a slide's camera", () => {
  it("is the author's own on the author's shape of screen", () => {
    for (const boxes of [PARTS, []]) {
      const pose = poseOn(VIEW, boxes, VIEW.aspect);
      assert.ok(near(pose.positionMm, VIEW.positionMm) && near(pose.targetMm, VIEW.targetMm));
    }
  });

  it("keeps the parts on screen whatever its shape, from any side", () => {
    fc.assert(fc.property(
      fc.double({ min: 0.4, max: 2.6, noNaN: true }), fc.double({ min: 0.4, max: 2.6, noNaN: true }),
      fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), fc.double({ min: 0.1, max: 1.4, noNaN: true }),
      (made, shown, azimuth, elevation) => {
        // far enough away that every part is on the author's screen
        const distance = 4200 / Math.min(1, made);
        const view: SlideView = {
          targetMm: [20, 40, -40], aspect: made,
          positionMm: [20 + distance * Math.cos(elevation) * Math.sin(azimuth), 40 + distance * Math.sin(elevation), -40 + distance * Math.cos(elevation) * Math.cos(azimuth)],
        };
        const pose = poseOn(view, PARTS, shown);
        return PARTS.every((part) => project(middle(part), pose, shown).every((at) => Math.abs(at) <= 1));
      },
    ));
  });

  it("steps back for an upright phone, looking the same way", () => {
    const pose = poseOn(VIEW, PARTS, PHONE);
    const direction = ({ positionMm: p, targetMm: t }: Pose) => { const d = Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]); return { d, way: [(p[0] - t[0]) / d, (p[1] - t[1]) / d, (p[2] - t[2]) / d] as Vec3 }; };
    assert.ok(direction(pose).d > direction(VIEW).d * 1.5);
    assert.ok(near(direction(pose).way, direction(VIEW).way));
  });

  it("starts, on a setup without slides, with every part on screen and filling it", () => {
    for (const aspect of [PHONE, 16 / 9]) {
      const view = openingView(PARTS, aspect);
      const at = PARTS.flatMap((part) => [part.min, part.max, middle(part)].flatMap((point) => project(point, view, aspect)));
      assert.ok(at.every((value) => Math.abs(value) < 0.95));
      assert.ok(at.some((value) => Math.abs(value) > 0.5));
      assert.ok(samePose(view, poseOn(view, PARTS, aspect)));
    }
  });

  const distance = ({ positionMm: p, targetMm: t }: Pose) => Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]);

  it("flies from one view to the next halfway between the straight line and the shorter way round", () => {
    const from: Pose = { positionMm: [-300, 100, -400], targetMm: [0, 0, 0] };
    const to: Pose = { positionMm: [300, 100, -400], targetMm: [0, 0, 0] };
    assert.equal(flightPose(from, to, 0), from);
    assert.equal(flightPose(from, to, 1), to);
    assert.ok(near(flightPose(from, to, 0.5).positionMm, [0, 100, -(400 + 500) / 2]));
  });

  it("flies without backing off past either view, or closer than halfway to the setup", () => {
    const place = fc.tuple(fc.integer({ min: -900, max: 900 }), fc.integer({ min: 200, max: 900 }), fc.integer({ min: -900, max: 900 })) as fc.Arbitrary<Vec3>;
    fc.assert(fc.property(place, place, fc.double({ min: 0, max: 1, noNaN: true }), (a, b, t) => {
      const from: Pose = { positionMm: a, targetMm: [0, 0, 0] };
      const to: Pose = { positionMm: b, targetMm: [100, 0, 50] };
      const now = distance(flightPose(from, to, t));
      return now > Math.min(distance(from), distance(to)) / 2 - 1e-6 && now < Math.max(distance(from), distance(to)) + 1e-6;
    }), { numRuns: 2000 });
  });

  it("takes longer over a bigger turn", () => {
    const at = (x: number, z: number): Pose => ({ positionMm: [x, 100, z], targetMm: [0, 0, 0] });
    assert.equal(flightMs(at(0, 500), at(0, 900)), 1500);
    assert.ok(Math.abs(flightMs(at(0, 500), at(-500, 0)) - 1950) < 1e-6);
    assert.ok(Math.abs(flightMs(at(0, 500), at(0, -500)) - 2400) < 1e-6);
  });
});

describe("a slide's texts", () => {
  const size = fc.record({ width: fc.integer({ min: 200, max: 2560 }), height: fc.integer({ min: 200, max: 1600 }) });

  it("stay inside the margins on every screen", () => {
    fc.assert(fc.property(size, fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (slide, x, y) => {
      const margin = slideMarginPx(slide);
      const box = textRect({ x, y }, { width: 60, height: 40 }, slide);
      return box.left >= margin - 1e-6 && box.left + 60 <= slide.width - margin + 1e-6 && box.top >= margin - 1e-6 && box.top + 40 <= slide.height - margin + 1e-6;
    }));
  });

  it("are read back from where they were put", () => {
    const slide = { width: 1280, height: 720 };
    const spot = textSpot(textRect({ x: 0.3, y: 0.8 }, { width: 200, height: 60 }, slide), slide);
    assert.ok(Math.abs(spot.x - 0.3) < 1e-9 && Math.abs(spot.y - 0.8) < 1e-9);
  });

  it("line up with the margin and with another text, and only when close", () => {
    const slide = { width: 1280, height: 720 };
    const other = { left: 400, top: 100, width: 300, height: 50 };
    const near = snapBox({ left: 404, top: 330, width: 200, height: 40 }, [other], slide);
    assert.equal(near.box.left, 400);
    assert.deepEqual(near.guides.filter(({ axis }) => axis === "x"), [{ axis: "x", atPx: 400 }]);
    const margin = slideMarginPx(slide);
    assert.equal(snapBox({ left: margin - 5, top: 250, width: 200, height: 40 }, [], slide).box.left, margin);
    assert.deepEqual(snapBox({ left: 230, top: 230, width: 100, height: 40 }, [other], slide).guides, []);
  });

  it("are edited on a slide of the screen's own shape, clear of the buttons", () => {
    const slide = editedSlide({ width: 390, height: 780 }, 62, 110, 8);
    assert.ok(Math.abs(slide.width / slide.height - 0.5) < 0.01);
    assert.ok(slide.top >= 62 && slide.top + slide.height <= 670);
  });
});
