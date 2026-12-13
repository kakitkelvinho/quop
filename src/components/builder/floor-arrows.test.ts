import assert from "node:assert/strict";
import { it } from "node:test";

import fc from "fast-check";

import {
  ARROW_HEAD_WIDTH_MM,
  ARROW_LEAD_MM,
  ARROW_LENGTH_MM,
  ARROW_MIN_FLOOR_LEG_MM,
  ARROW_PAIR_OFFSET_MM,
  ARROW_SHAFT_WIDTH_MM,
  floorArrow,
  floorArrowOutline,
  markerInk,
  placeFloorArrows,
  type FloorArrow,
  type FloorPoint,
} from "./floor-arrows.ts";
import type { Vec3 } from "./quaternion.ts";

const close = (actual: readonly number[], expected: readonly number[], tolerance = 1e-9) =>
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < tolerance, `${actual} vs ${expected}`));

const coordinate = fc.integer({ min: -2000, max: 2000 });
const heightMm = fc.integer({ min: 0, max: 400 });
const leg = fc
  .record({ from: fc.tuple(coordinate, heightMm, coordinate), to: fc.tuple(coordinate, heightMm, coordinate) })
  .map(({ from, to }) => ({ fromMm: from as Vec3, toMm: to as Vec3 }));

const floorLength = ({ fromMm, toMm }: { fromMm: Vec3; toMm: Vec3 }) => Math.hypot(toMm[0] - fromMm[0], toMm[2] - fromMm[2]);
/** Where p falls along the leg's floor projection, mm from its start, and how far to one side. */
function onProjection({ fromMm, toMm }: { fromMm: Vec3; toMm: Vec3 }, p: FloorPoint) {
  const lengthMm = floorLength({ fromMm, toMm });
  const [ux, uz] = [(toMm[0] - fromMm[0]) / lengthMm, (toMm[2] - fromMm[2]) / lengthMm];
  const [dx, dz] = [p[0] - fromMm[0], p[1] - fromMm[2]];
  return { alongMm: dx * ux + dz * uz, asideMm: dx * uz - dz * ux };
}

it("gives no arrow when the leg's floor projection is under the minimum", () => {
  assert.equal(floorArrow({ fromMm: [0, 100, 0], toMm: [ARROW_MIN_FLOOR_LEG_MM - 0.1, 100, 0] }), null);
  assert.notEqual(floorArrow({ fromMm: [0, 100, 0], toMm: [ARROW_MIN_FLOOR_LEG_MM, 100, 0] }), null);
  // a sloped leg is judged by its shadow on the table, not its 3D length
  assert.equal(floorArrow({ fromMm: [0, 0, 0], toMm: [ARROW_MIN_FLOOR_LEG_MM - 10, 200, 0] }), null);
});

it("gives a vertical periscope leg no arrow", () => {
  fc.assert(fc.property(coordinate, coordinate, heightMm, heightMm, (x, z, low, high) => {
    assert.equal(floorArrow({ fromMm: [x, low, z], toMm: [x, high, z] }), null);
  }));
});

it("puts the tail the lead from the leg's start when the leg is long enough", () => {
  const arrow = floorArrow({ fromMm: [100, 100, 50], toMm: [100, 100, 450] })!;
  close(arrow.tailMm, [100, 50 + ARROW_LEAD_MM]);
  close(arrow.tipMm, [100, 50 + ARROW_LEAD_MM + ARROW_LENGTH_MM]);
});

it("centres the arrow on a leg too short for the lead", () => {
  const legMm = ARROW_MIN_FLOOR_LEG_MM;
  const arrow = floorArrow({ fromMm: [0, 100, 0], toMm: [legMm, 100, 0] })!;
  close(arrow.tailMm, [(legMm - ARROW_LENGTH_MM) / 2, 0]);
  close(arrow.tipMm, [(legMm + ARROW_LENGTH_MM) / 2, 0]);
});

it("lies inside the leg's floor projection, a fixed length, pointing along the light", () => {
  fc.assert(fc.property(leg, (sample) => {
    const arrow = floorArrow(sample);
    if (floorLength(sample) < ARROW_MIN_FLOOR_LEG_MM) return assert.equal(arrow, null);
    assert.ok(arrow);
    const tail = onProjection(sample, arrow.tailMm);
    const tip = onProjection(sample, arrow.tipMm);
    for (const end of [tail, tip]) {
      assert.ok(end.alongMm >= -1e-9 && end.alongMm <= floorLength(sample) + 1e-9);
      assert.ok(Math.abs(end.asideMm) < 1e-9);
    }
    // the tip is further along the light than the tail, by exactly the arrow's length
    assert.ok(Math.abs(tip.alongMm - tail.alongMm - ARROW_LENGTH_MM) < 1e-9);
    if (floorLength(sample) >= ARROW_LEAD_MM + ARROW_LENGTH_MM) assert.ok(Math.abs(tail.alongMm - ARROW_LEAD_MM) < 1e-9);
  }));
});

it("draws a shaft and a head that ends at the tip and spans the head's width", () => {
  const arrow: FloorArrow = { tailMm: [0, 0], tipMm: [ARROW_LENGTH_MM, 0] };
  const outline = floorArrowOutline(arrow);
  close(outline[3], arrow.tipMm);
  const widthMm = Math.max(...outline.map(([, z]) => z)) - Math.min(...outline.map(([, z]) => z));
  close([widthMm], [ARROW_HEAD_WIDTH_MM]);
  close([Math.min(...outline.map(([x]) => x))], [0]);
});

it("rounds the shaft's tail like a marker stroke's end, within the shaft's width", () => {
  const outline = floorArrowOutline({ tailMm: [0, 0], tipMm: [ARROW_LENGTH_MM, 0] });
  const behindShaft = outline.filter(([x]) => x < ARROW_SHAFT_WIDTH_MM / 2 - 1e-9);
  assert.ok(behindShaft.length >= 3);
  for (const [x, z] of behindShaft) close([Math.hypot(x - ARROW_SHAFT_WIDTH_MM / 2, z)], [ARROW_SHAFT_WIDTH_MM / 2]);
});

it("places arrows for light both ways along a long line at opposite ends, both on the line", () => {
  const out = { fromMm: [0, 100, 0] as Vec3, toMm: [300, 100, 0] as Vec3 };
  const back = { fromMm: out.toMm, toMm: out.fromMm };
  const [first, second] = placeFloorArrows([out, back]);
  close(first.arrow.tailMm, [ARROW_LEAD_MM, 0]);
  close(second.arrow.tailMm, [300 - ARROW_LEAD_MM, 0]);
});

it("steps the second of two overlapping opposite arrows on one line sideways", () => {
  const out = { fromMm: [0, 100, 0] as Vec3, toMm: [ARROW_LEAD_MM + ARROW_LENGTH_MM + 40, 100, 0] as Vec3 };
  const back = { fromMm: out.toMm, toMm: out.fromMm };
  const [first, second] = placeFloorArrows([out, back]);
  close(first.arrow.tailMm, [ARROW_LEAD_MM, 0]);
  close([second.arrow.tailMm[0]], [out.toMm[0] - ARROW_LEAD_MM]);
  assert.ok(Math.abs(Math.abs(second.arrow.tailMm[1]) - ARROW_PAIR_OFFSET_MM) < 1e-9);
  // still parallel to the line, pointing back
  close([second.arrow.tipMm[1]], [second.arrow.tailMm[1]]);
  assert.ok(second.arrow.tipMm[0] < second.arrow.tailMm[0]);
});

it("steps aside exactly when an opposite pair on one line would overlap", () => {
  fc.assert(fc.property(leg, (sample) => {
    const back = { fromMm: sample.toMm, toMm: sample.fromMm };
    const placed = placeFloorArrows([sample, back]);
    if (floorLength(sample) < ARROW_MIN_FLOOR_LEG_MM) return assert.equal(placed.length, 0);
    const [first, second] = placed;
    const aside = Math.abs(onProjection(sample, second.arrow.tailMm).asideMm);
    const overlaps = floorLength(sample) < 2 * (ARROW_LEAD_MM + ARROW_LENGTH_MM);
    assert.ok(Math.abs(aside - (overlaps ? ARROW_PAIR_OFFSET_MM : 0)) < 1e-6);
    assert.deepEqual(first.arrow, floorArrow(sample));
  }));
});

it("draws an arrow on a shared leg once, with the fade of the tube drawn last", () => {
  const trunk = { fromMm: [0, 100, 0] as Vec3, toMm: [200, 100, 0] as Vec3, fade: 0.3 };
  const placed = placeFloorArrows([trunk, { ...trunk, fade: 1 }]);
  assert.equal(placed.length, 1);
  assert.equal(placed[0].leg.fade, 1);
});

it("keeps two stepped-aside opposite arrows' heads apart", () => {
  assert.ok(ARROW_PAIR_OFFSET_MM > ARROW_HEAD_WIDTH_MM);
});

it("draws each laser's arrows in its own marker, pulled toward the theme's plain marker", () => {
  assert.equal(markerInk("#ff9d5c", "#1e2024"), "#a56b46");
  assert.equal(markerInk("#ffffff", "#000000"), "#999999");
  assert.equal(markerInk("teal", "#1e2024"), "#1e2024");
  const channels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  fc.assert(fc.property(
    fc.tuple(fc.integer({ min: 0, max: 0xffffff }), fc.integer({ min: 0, max: 0xffffff })),
    ([light, marker]) => {
      const hex = (value: number) => `#${value.toString(16).padStart(6, "0")}`;
      const ink = channels(markerInk(hex(light), hex(marker)));
      const [l, m] = [channels(hex(light)), channels(hex(marker))];
      ink.forEach((channel, index) => {
        assert.ok(channel >= Math.min(l[index], m[index]) && channel <= Math.max(l[index], m[index]));
      });
    },
  ));
});
