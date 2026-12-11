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

test("circle search stays small in a large Setup while retaining exact neighbour directions", () => {
  const neighbours = Array.from({ length: 50 }, (_, i) => ({ xMm: 100 + i, zMm: 3 * i, radiusMm: 14.5 }));
  const candidates = labelCircle(foot, neighbours);
  assert.ok(candidates.length <= 32 + neighbours.length);
  for (const neighbour of neighbours) {
    const distance = Math.hypot(neighbour.xMm, neighbour.zMm);
    assert.ok(candidates.some((point) => Math.abs(point.xMm + neighbour.xMm / distance * 34.5) < 1e-6 &&
      Math.abs(point.zMm + neighbour.zMm / distance * 34.5) < 1e-6));
  }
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

test("clearance ordering chooses the best clear candidate even when a more isolated point is blocked", () => {
  const a = { ...anchor("a"), style: "station" as const, obstacles: [], candidates: [
    { x: 100, y: 100, clearanceMm: 1 },
    { x: 300, y: 100, clearanceMm: 100 },
    { x: 100, y: 200, clearanceMm: 10 },
  ] };
  const label = layoutLabels([a], { width: 800, height: 600 }, [{ x: 300, y: 100, width: 80, height: 20 }])[0];
  assert.equal(label.clearanceMm, 10);
  assert.equal(label.y, 200);
});

test("a clear body cannot win when its pointer would extend outside the viewport", () => {
  const a = { ...anchor("a"), foot: { x: 0, y: 50 }, obstacles: [], candidates: [
    { x: 5, y: 30, clearanceMm: 100 },
    { x: 20, y: 30, clearanceMm: 1 },
  ] };
  const label = layoutLabels([a], { width: 800, height: 600 })[0];
  assert.equal(label.x, 20);
  assert.ok(label.x + label.tip.x >= 4);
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

test("Station arrows stay inside the near-end square and point at the foot", () => {
  fc.assert(fc.property(fc.integer({ min: 40, max: 300 }), fc.integer({ min: 12, max: 36 }), fc.integer({ min: 1, max: 100 }), fc.integer({ min: -100, max: 100 }), (width, height, x, y) => {
    for (const corner of ["left", "right"] as const) {
      const toward = { x: corner === "left" ? -x : x, y };
      const shape = labelShape(width, height, corner, toward, 12, "station");
      const inset = height * 0.15;
      const side = height * 0.7;
      const squareX = corner === "left" ? inset : width - inset - side;
      const cx = squareX + side / 2, cy = height / 2;
      const dx = (corner === "left" ? 0 : width) + toward.x - cx, dy = y - cy;
      assert.ok(Math.abs((shape.tip.x - cx) * dy - (shape.tip.y - cy) * dx) < 1e-6);
      assert.ok((shape.tip.x - cx) * dx + (shape.tip.y - cy) * dy > 0);
      for (const match of shape.arrowPath!.matchAll(/[ML]([^,]+),([^ ]+)/g)) {
        assert.ok(Number(match[1]) > squareX && Number(match[1]) < squareX + side);
        assert.ok(Number(match[2]) > inset && Number(match[2]) < height - inset);
      }
    }
  }));
});

test("Blueprint underlines continue from their near end and stop short of the foot", () => {
  for (const corner of ["left", "right"] as const) for (const y of [-50, 0, 80]) {
    const toward = { x: corner === "left" ? -50 : 50, y };
    const shape = labelShape(100, 24, corner, toward, 12, "blueprint");
    const cornerX = corner === "left" ? 0 : 100;
    assert.ok(shape.path.startsWith(`M${100 - cornerX},24 H${cornerX} L`));
    assert.ok(!shape.path.endsWith("Z"));
    assert.ok(Math.abs(Math.hypot(cornerX + toward.x - shape.tip.x, y - shape.tip.y) - 5) < 1e-6);
    assert.ok(Math.abs((shape.tip.x - cornerX) * (y - 24) - (shape.tip.y - 24) * toward.x) < 1e-6);
  }
});

test("all Themes retain the physical clearance and avoid a reserved Panel", () => {
  for (const style of ["space", "station", "blueprint"] as const) {
    const a = { ...anchor("a", [{ xMm: 100, zMm: 0, radiusMm: 14.5 }]), style };
    const panel = { x: 60, y: 185, width: 120, height: 70 };
    const label = layoutLabels([a], { width: 800, height: 600 }, [panel])[0];
    assert.ok(label.y + label.height <= panel.y || label.x >= panel.x + panel.width);
    const cornerX = label.corner === "left" ? label.x : label.x + label.width;
    assert.ok(Math.abs(Math.hypot(cornerX - a.foot.x, label.y - a.foot.y) - 34.5) < 1e-6);
  }
});

test("manually moved labels keep their position while automatic labels avoid them", () => {
  for (const style of ["station", "blueprint", "space"] as const) {
    const manual = { ...anchor("z"), style, manual: { x: 120, y: 200 } };
    const automatic = { ...anchor("a"), priority: true };
    const placed = layoutLabels([automatic, manual], { width: 800, height: 600 });
    assert.equal(placed[0].id, "z");
    assert.equal(placed[0].x, 120);
    assert.equal(placed[0].y, 200);
    const [a, b] = placed;
    assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
  }
});

test("manually moved Space pointers attach to the nearest edge without crossing the plate", () => {
  fc.assert(fc.property(fc.integer({ min: -200, max: 200 }), fc.integer({ min: -100, max: 100 }), (dx, dy) => {
    const manual = { ...anchor("a"), style: "space" as const, manual: { x: 300, y: 250 }, foot: { x: 300 + dx, y: 250 + dy } };
    const placed = layoutLabels([manual], { width: 800, height: 600 })[0];
    const baseX = Math.max(0, Math.min(placed.width, dx));
    const baseY = Math.max(0, Math.min(placed.height, dy));
    const distance = Math.hypot(dx - baseX, dy - baseY);
    assert.ok(Math.abs(Math.hypot(placed.tip.x - baseX, placed.tip.y - baseY) - Math.min(manual.arrowPx, distance * 0.7)) < 1e-6);
    if (distance) assert.ok(placed.tip.x < 0 || placed.tip.x > placed.width || placed.tip.y < 0 || placed.tip.y > placed.height);
    assert.equal((placed.path.match(/M/g) ?? []).length, 1);
    assert.ok(placed.path.endsWith(" Z"));
  }));
});

test("manual labels stay inside the viewport even when dragged beyond its edge", () => {
  for (const x of [-100, 900]) for (const y of [-100, 700]) {
    const a = { ...anchor("a"), manual: { x, y } };
    const placed = layoutLabels([a], { width: 800, height: 600 })[0];
    assert.ok(placed.x >= 4 && placed.y >= 4 && placed.x + placed.width <= 796 && placed.y + placed.height <= 596);
  }
});

test("a Blueprint label below its Component routes the leader around its own text", () => {
  for (const dx of [10, 70]) {
    const a = { ...anchor("a"), style: "blueprint" as const, manual: { x: 300, y: 250 }, foot: { x: 300 + dx, y: 210 } };
    const placed = layoutLabels([a], { width: 800, height: 600 })[0];
    const sideX = placed.corner === "left" ? -5 : placed.width + 5;
    assert.ok(placed.path.includes(`H${sideX} V-40`));
    assert.equal(placed.tip.y, -40);
    assert.ok(Math.abs(placed.tip.x - dx) === 5);
    assert.equal((placed.path.match(/M/g) ?? []).length, 1);
    assert.ok(!placed.path.endsWith("Z"));
  }
});
