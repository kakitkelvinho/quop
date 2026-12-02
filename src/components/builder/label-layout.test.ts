import { strict as assert } from "node:assert";
import { test } from "node:test";
import fc from "fast-check";
import { labelCircle, labelShape, layoutLabels, type LabelAnchor, type LabelFoot } from "./label-layout.ts";

const foot = { xMm: 0, zMm: 0, radiusMm: 14.5 };
const anchor = (id: string, neighbours: LabelFoot[] = []): LabelAnchor => ({
  id, foot: { x: 200, y: 200 }, width: 80, height: 20, arrowPx: 8, priority: false,
  obstacles: [{ x: 185, y: 185, width: 30, height: 30 }],
  candidates: labelCircle(foot, neighbours).map((point) => ({ x: 200 + point.xMm, y: 200 + point.zMm, clearanceMm: point.clearanceMm })),
});

test("every corner candidate sits 20 mm beyond the measured foot radius", () => {
  fc.assert(fc.property(fc.record({ xMm: fc.integer({ min: -10000, max: 10000 }), zMm: fc.integer({ min: -10000, max: 10000 }), radiusMm: fc.integer({ min: 0, max: 300 }) }), (foot) => {
    for (const point of labelCircle(foot, [])) {
      assert.ok(Math.abs(Math.hypot(point.xMm - foot.xMm, point.zMm - foot.zMm) - foot.radiusMm - 20) < 1e-6);
    }
  }));
});

test("a single neighbour places the label directly away from it", () => {
  const label = layoutLabels([anchor("a", [{ xMm: 100, zMm: 0, radiusMm: 14.5 }])], { width: 800, height: 600 })[0];
  assert.ok(Math.abs(label.x + label.width - 165.5) < 1e-6);
  assert.equal(label.corner, "right");
  assert.ok(Math.abs(label.clearanceMm - 120) < 1e-6);
});

test("many distant components cannot pull a label towards its closest neighbour", () => {
  const neighbours = [{ xMm: 100, zMm: 0, radiusMm: 14.5 }, ...Array.from({ length: 20 }, (_, index) => ({ xMm: -1000, zMm: index * 10, radiusMm: 14.5 }))];
  const label = layoutLabels([anchor("a", neighbours)], { width: 800, height: 600 })[0];
  assert.ok(label.x + label.width < 200);
});

test("a blocking component chooses the most isolated remaining clear circle point", () => {
  const a = anchor("a", [{ xMm: 100, zMm: 0, radiusMm: 14.5 }]);
  const panel = { x: 60, y: 185, width: 120, height: 70 };
  const label = layoutLabels([a], { width: 800, height: 600 }, [panel])[0];
  assert.ok(label.y + label.height <= panel.y || label.x >= panel.x + panel.width);
  const cornerX = label.corner === "left" ? label.x : label.x + label.width;
  assert.ok(Math.abs(Math.hypot(cornerX - a.foot.x, label.y - a.foot.y) - 34.5) < 1e-6);
});

test("the arrow is merged into the closest top corner and points towards the foot", () => {
  for (const neighbours of [[], [{ xMm: 100, zMm: 0, radiusMm: 14.5 }]]) {
    const a = anchor("a", neighbours);
    const label = layoutLabels([a], { width: 800, height: 600 })[0];
    const cornerX = label.corner === "left" ? 0 : label.width;
    const otherX = label.width - cornerX;
    const dx = a.foot.x - label.x - cornerX;
    const dy = a.foot.y - label.y;
    assert.ok(Math.hypot(dx, dy) <= Math.hypot(a.foot.x - label.x - otherX, dy));
    assert.ok(Math.abs((label.tip.x - cornerX) * dy - label.tip.y * dx) < 1e-6);
    assert.ok((label.tip.x - cornerX) * dx + label.tip.y * dy > 0);
    assert.equal((label.path.match(/M/g) ?? []).length, 1);
    assert.ok(label.path.endsWith(" Z"));
  }
});

test("the arrow scales with the label and stops before crossing the foot", () => {
  fc.assert(fc.property(fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 }), (x, y) => {
    fc.pre(x !== 0 || y !== 0);
    for (const corner of ["left", "right"] as const) {
      const shape = labelShape(100, 30, corner, { x, y }, 12);
      assert.ok(Math.abs(Math.hypot(shape.tip.x - (corner === "left" ? 0 : 100), shape.tip.y) - Math.min(12, Math.hypot(x, y) * 0.7)) < 1e-6);
    }
  }));
});

test("layout is independent of component order and leaves its inputs intact", () => {
  const a = anchor("a");
  const b = { ...anchor("b"), foot: { x: 400, y: 200 }, candidates: anchor("b").candidates.map((p) => ({ ...p, x: p.x + 200 })), obstacles: [{ x: 385, y: 185, width: 30, height: 30 }] };
  const original = structuredClone([a, b]);
  assert.deepEqual(layoutLabels([a, b], { width: 800, height: 600 }), layoutLabels([b, a], { width: 800, height: 600 }));
  assert.deepEqual([a, b], original);
});

test("selected components get first choice of the free space", () => {
  const placed = layoutLabels([anchor("a"), { ...anchor("b"), priority: true }], { width: 800, height: 600 });
  assert.equal(placed[0].id, "b");
});

test("the merged outline never crosses itself for outward-pointing arrows", () => {
  const cross = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  fc.assert(fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: -100, max: 100 }), (x, y) => {
    for (const corner of ["left", "right"] as const) {
      const shape = labelShape(100, 30, corner, { x: corner === "left" ? -x : x, y }, 12);
      const points = [...shape.path.matchAll(/[ML]([^,]+),([^ ]+)/g)].map((match) => [Number(match[1]), Number(match[2])]);
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 2; j < points.length; j++) {
          if (i === 0 && j === points.length - 1) continue;
          const a = points[i], b = points[(i + 1) % points.length], c = points[j], d = points[(j + 1) % points.length];
          assert.equal(cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0, false);
        }
      }
    }
  }));
});

test("a downward arrow remains visible instead of collapsing into the plate edge", () => {
  const a = { ...anchor("a", [{ xMm: 0, zMm: 100, radiusMm: 14.5 }]), obstacles: [{ x: 190, y: 190, width: 20, height: 20 }] };
  const label = layoutLabels([a], { width: 800, height: 600 })[0];
  assert.ok(label.tip.y > 0);
  assert.ok(Math.abs(label.tip.x - (label.corner === "left" ? 0 : label.width)) >= 1);
  const cornerX = label.corner === "left" ? label.x : label.x + label.width;
  assert.ok(Math.abs(Math.hypot(cornerX - a.foot.x, label.y - a.foot.y) - 34.5) < 1e-6);
});
