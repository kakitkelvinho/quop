import { strict as assert } from "node:assert";
import { test } from "node:test";
import fc from "fast-check";
import { LABEL_RINGS_MM, LABEL_WEIGHTS, labelRings, labelShape, layoutLabels, placedLeader, segmentInRect, spotOf, type CirclePoint, type LabelAnchor, type LabelFoot, type LabelRect, type LabelSegment } from "./label-layout.ts";

const foot = { xMm: 0, zMm: 0, radiusMm: 14.5 };
const anchor = (id: string, neighbours: LabelFoot[] = []): LabelAnchor => ({
  id, foot: { x: 200, y: 200 }, width: 80, height: 20, arrowPx: 8, priority: false,
  obstacles: [{ x: 185, y: 185, width: 30, height: 30 }],
  candidates: labelRings(foot, neighbours, [20]).map((point) => ({ x: 200 + point.xMm, y: 200 + point.zMm, clearanceMm: point.clearanceMm, ringMm: point.ringMm })),
});

test("circle search stays small in a large Setup while retaining exact neighbour directions", () => {
  const neighbours = Array.from({ length: 50 }, (_, i) => ({ xMm: 100 + i, zMm: 3 * i, radiusMm: 14.5 }));
  const candidates = labelRings(foot, neighbours, [20]);
  assert.ok(candidates.length <= 32 + neighbours.length);
  for (const neighbour of neighbours) {
    const distance = Math.hypot(neighbour.xMm, neighbour.zMm);
    assert.ok(candidates.some((point) => Math.abs(point.xMm + neighbour.xMm / distance * 34.5) < 1e-6 &&
      Math.abs(point.zMm + neighbour.zMm / distance * 34.5) < 1e-6));
  }
});

test("every corner candidate sits on one of the rings beyond the measured foot radius", () => {
  fc.assert(fc.property(fc.record({ xMm: fc.integer({ min: -10000, max: 10000 }), zMm: fc.integer({ min: -10000, max: 10000 }), radiusMm: fc.integer({ min: 0, max: 300 }) }), (foot) => {
    const points = labelRings(foot, []);
    assert.deepEqual([...new Set(points.map((point) => point.ringMm))], [...LABEL_RINGS_MM]);
    for (const point of points) {
      assert.ok(Math.abs(Math.hypot(point.xMm - foot.xMm, point.zMm - foot.zMm) - foot.radiusMm - point.ringMm) < 1e-6);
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
    { x: 100, y: 100, clearanceMm: 1, ringMm: 20 },
    { x: 300, y: 100, clearanceMm: 100, ringMm: 20 },
    { x: 100, y: 200, clearanceMm: 10, ringMm: 20 },
  ] };
  const label = layoutLabels([a], { width: 800, height: 600 }, [{ x: 300, y: 100, width: 80, height: 20 }])[0];
  assert.equal(label.clearanceMm, 10);
  assert.equal(label.y, 200);
});

test("a clear body cannot win when its pointer would extend outside the viewport", () => {
  const a = { ...anchor("a"), foot: { x: 0, y: 50 }, obstacles: [], candidates: [
    { x: 5, y: 30, clearanceMm: 100, ringMm: 20 },
    { x: 20, y: 30, clearanceMm: 1, ringMm: 20 },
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
      const [squareX, inset, side] = shape.markerPath!.match(/^M([^,]+),(\S+) h(\S+)/)!.slice(1).map(Number);
      assert.ok(squareX + side <= width && inset >= 0 && inset + side <= height);
      // as wide as Station's padding at most, 2.3 em with arrowPx at 0.85 em, whatever the sign's height
      assert.ok((corner === "left" ? squareX + side : width - squareX) <= 2.3 / 0.85 * 12 + 1e-9);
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
  for (const style of ["space", "station", "blueprint", "callout"] as const) {
    const a = { ...anchor("a", [{ xMm: 100, zMm: 0, radiusMm: 14.5 }]), style };
    const panel = { x: 60, y: 185, width: 120, height: 70 };
    const label = layoutLabels([a], { width: 800, height: 600 }, [panel])[0];
    assert.ok(label.y + label.height <= panel.y || label.x >= panel.x + panel.width);
    const cornerX = label.corner === "left" ? label.x : label.x + label.width;
    assert.ok(Math.abs(Math.hypot(cornerX - a.foot.x, label.y - a.foot.y) - 34.5) < 1e-6);
  }
});

test("manually moved labels keep their position while automatic labels avoid them", () => {
  for (const style of ["station", "blueprint", "space", "callout"] as const) {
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

test("a callout is a level underline whose near end runs on to the foot, stopping short of it", () => {
  fc.assert(fc.property(fc.integer({ min: 20, max: 780 }), fc.integer({ min: 20, max: 580 }), (x, y) => {
    const a = { ...anchor("a"), style: "callout" as const, manual: { x: 300, y: 250 }, foot: { x, y } };
    const placed = layoutLabels([a], { width: 800, height: 600 })[0];
    const nearX = placed.corner === "left" ? 0 : placed.width;
    assert.equal(placed.path, `M${placed.width - nearX},${placed.height} H${nearX}`);
    if (!placed.leaderPath) return;
    assert.ok(placed.leaderPath.startsWith(`M${nearX},${placed.height} `));
    const foot = { x: x - placed.x, y: y - placed.y };
    if (!placed.leaderPath.includes("L")) return assert.ok(foot.y < 0 && foot.x >= 0 && foot.x <= placed.width, "only a foot above the words is reached round their side");
    const [endX, endY] = placed.leaderPath.split("L")[1].split(",").map(Number);
    assert.ok(Math.abs(Math.hypot(foot.x - endX, foot.y - endY) - 4) < 1e-6);
  }));
});

test("only a callout far from its part has a long leader", () => {
  const at = (x: number) => layoutLabels([{ ...anchor("a"), style: "callout", manual: { x: 300, y: 250 }, foot: { x, y: 290 } }], { width: 800, height: 600 })[0];
  assert.equal(at(270).longLeader, false);
  assert.equal(at(100).longLeader, true);
});

// Screen space equals table millimetres here: one px per mm, foot at (200, 200).
const ringAnchor = (id: string, footPx: { x: number; y: number }, neighbours: LabelFoot[] = [], extra: Partial<LabelAnchor> = {}): LabelAnchor => ({
  id, foot: footPx, width: 80, height: 20, arrowPx: 8, priority: false, style: "station", obstacles: [],
  candidates: labelRings({ xMm: footPx.x, zMm: footPx.y, radiusMm: 10 }, neighbours)
    .map((point) => ({ x: point.xMm, y: point.zMm, clearanceMm: point.clearanceMm, ringMm: point.ringMm })),
  ...extra,
});
const rectOverlap = (a: LabelRect, b: LabelRect) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
const ringOf = (label: LabelRect & { corner: "left" | "right" }, anchor: LabelAnchor) =>
  Math.hypot((label.corner === "left" ? label.x : label.x + label.width) - anchor.foot.x, label.y - anchor.foot.y) - 10;

test("a segment counts only where it crosses the rectangle, not across its bounding box", () => {
  const rect = { x: 100, y: 100, width: 50, height: 20 };
  assert.ok(Math.abs(segmentInRect({ from: { x: 0, y: 110 }, to: { x: 300, y: 110 } }, rect) - 50) < 1e-9);
  assert.ok(Math.abs(segmentInRect({ from: { x: 125, y: 0 }, to: { x: 125, y: 115 } }, rect) - 15) < 1e-9);
  // a diagonal whose bounding box covers the rectangle but which passes beside it
  assert.equal(segmentInRect({ from: { x: 0, y: 300 }, to: { x: 300, y: 0 } }, { x: 200, y: 200, width: 50, height: 20 }), 0);
  assert.equal(segmentInRect({ from: { x: 0, y: 0 }, to: { x: 90, y: 90 } }, rect), 0);
  fc.assert(fc.property(fc.integer({ min: -50, max: 250 }), fc.integer({ min: -50, max: 250 }), fc.integer({ min: -50, max: 250 }), fc.integer({ min: -50, max: 250 }), (x0, y0, x1, y1) => {
    const segment = { from: { x: x0, y: y0 }, to: { x: x1, y: y1 } };
    const inside = segmentInRect(segment, rect);
    assert.ok(inside >= 0 && inside <= Math.hypot(x1 - x0, y1 - y0) + 1e-9);
    assert.ok(Math.abs(inside - segmentInRect({ from: segment.to, to: segment.from }, rect)) < 1e-9);
  }));
});

test("when the 20 mm ring is blocked and a farther ring is clear, the label moves out with no overlap", () => {
  const a = ringAnchor("a", { x: 400, y: 300 });
  // hardware filling the 20 mm ring's reach but not the 45 mm ring's
  const block = { x: 400 - 30 - 80, y: 300 - 30, width: 2 * (30 + 80), height: 60 + 20 };
  const label = layoutLabels([{ ...a, obstacles: [block] }], { width: 800, height: 600 })[0];
  assert.equal(rectOverlap(label, block), 0);
  assert.ok(Math.abs(ringOf(label, a) - 45) < 1e-6);
});

test("when parts cover every ring spot, the label goes out to free space beyond them with a leader in to its foot", () => {
  for (const style of ["space", "station", "blueprint", "callout"] as const) {
    const a = ringAnchor("a", { x: 500, y: 350 }, [], { style });
    const outerReachPx = 10 + Math.max(...LABEL_RINGS_MM) + a.width;
    const parts = { x: 500 - outerReachPx, y: 350 - outerReachPx, width: 2 * outerReachPx, height: 2 * outerReachPx };
    assert.ok(a.candidates.every((point) => {
      const rect = { x: point.x >= a.foot.x ? point.x : point.x - a.width, y: point.y, width: a.width, height: a.height };
      return rectOverlap(rect, parts) > 0;
    }), "the parts cover every ring spot");
    const label = layoutLabels([{ ...a, obstacles: [parts] }], { width: 1200, height: 900 })[0];
    assert.equal(rectOverlap(label, parts), 0, style);
    if (style === "blueprint") assert.ok(label.path.includes("L"));
    else assert.ok(label.leaderPath, `${style} draws a leader to the foot`);
    assert.ok(label.longLeader, `${style} marks the leader as long`);
  }
});

test("parts weigh as much as other names, Panels more and Beams less", () => {
  assert.ok(LABEL_WEIGHTS.panel > LABEL_WEIGHTS.part);
  assert.equal(LABEL_WEIGHTS.part, LABEL_WEIGHTS.label);
  assert.ok(LABEL_WEIGHTS.label > LABEL_WEIGHTS.beam);
});

test("a label keeps to the nearest ring that is clear", () => {
  const a = ringAnchor("a", { x: 400, y: 300 });
  const label = layoutLabels([a], { width: 800, height: 600 })[0];
  assert.ok(Math.abs(ringOf(label, a) - 20) < 1e-6);
});

test("a label never crosses a Beam segment when an uncrossed candidate exists", () => {
  fc.assert(fc.property(fc.integer({ min: 200, max: 600 }), fc.integer({ min: 150, max: 450 }), fc.double({ min: 0, max: Math.PI, noNaN: true }), fc.integer({ min: -40, max: 40 }), (x, y, angle, offset) => {
    const a = ringAnchor("a", { x, y });
    // a long beam passing near the foot in any direction
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    const beam: LabelSegment = {
      from: { x: x + nx * offset - Math.cos(angle) * 1000, y: y + ny * offset - Math.sin(angle) * 1000 },
      to: { x: x + nx * offset + Math.cos(angle) * 1000, y: y + ny * offset + Math.sin(angle) * 1000 },
    };
    const label = layoutLabels([a], { width: 800, height: 600 }, [], [beam])[0];
    assert.equal(segmentInRect(beam, label), 0);
  }));
});

// far enough from the edges that every candidate and its pointer fit, so the viewport rules out none
const crowdedViewport = { width: 1300, height: 1100 };
type Foot = { x: number; y: number };
// layoutLabels counts a leader struck through a name as a collision, so a ring spot is free only when it covers nothing,
// its Station leader (from the corner, half-way down) crosses no earlier name and no earlier leader crosses it.
function checkCrowdedLayout(feet: Foot[], beamEnds: [Foot, Foot][], widths: number[]) {
  const footRects = feet.map((point) => ({ x: point.x - 10, y: point.y - 10, width: 20, height: 20 }));
  const anchors = feet.map((point, index) => ringAnchor(`p${index}`, point,
    feet.filter((other) => other !== point).map((other) => ({ xMm: other.x, zMm: other.y, radiusMm: 10 })),
    { width: widths[index], obstacles: [footRects[index]] }));
  const beams = beamEnds.map(([from, to]) => ({ from, to }));
  const placed = layoutLabels(anchors, crowdedViewport, [], beams);
  const byId = new Map(anchors.map((anchor) => [anchor.id, anchor]));
  const leaders = placed.map((label) => placedLeader(byId.get(label.id)!, label));
  const covered = (rect: LabelRect, before: LabelRect[]) =>
    footRects.reduce((sum, obstacle) => sum + rectOverlap(rect, obstacle), 0) +
    before.reduce((sum, label) => sum + rectOverlap(rect, label), 0) +
    beams.reduce((sum, beam) => sum + segmentInRect(beam, rect), 0);
  placed.forEach((label, index) => {
    const before = placed.slice(0, index);
    if (covered(label, before) === 0) return;
    const anchor = byId.get(label.id)!;
    const free = anchor.candidates.some((point: CirclePoint) => {
      const rect = { x: point.x >= anchor.foot.x ? point.x : point.x - anchor.width, y: point.y, width: anchor.width, height: anchor.height };
      const leader = { from: { x: point.x, y: point.y + anchor.height / 2 }, to: anchor.foot };
      return covered(rect, before) === 0 && before.every((other) => segmentInRect(leader, other) === 0) &&
        leaders.slice(0, index).every((other) => segmentInRect(other, rect) === 0);
    });
    assert.equal(free, false, `${label.id} covers something although a free ring spot exists`);
  });
}

test("on random crowded layouts, no label covers a part, another label or a Beam when a ring spot is free", () => {
  const margin = 350;
  const foot = fc.record({ x: fc.integer({ min: margin, max: crowdedViewport.width - margin }), y: fc.integer({ min: margin, max: crowdedViewport.height - margin }) });
  fc.assert(fc.property(
    fc.uniqueArray(foot, { minLength: 2, maxLength: 14, selector: (point) => `${point.x},${point.y}` }),
    fc.array(fc.tuple(foot, foot), { maxLength: 4 }),
    fc.array(fc.integer({ min: 40, max: 200 }), { minLength: 14, maxLength: 14 }),
    checkCrowdedLayout,
  ), { numRuns: 200 });
});

test("a label takes a sliver of a part rather than strike its leader through a name (fast-check seed 1618282078)", () => {
  // Every spot of p9 that covers nothing draws its leader through p6's name.
  checkCrowdedLayout([{ x: 724, y: 623 }, { x: 350, y: 351 }, { x: 748, y: 387 }, { x: 350, y: 350 }, { x: 510, y: 671 }, { x: 350, y: 352 },
    { x: 540, y: 585 }, { x: 507, y: 548 }, { x: 350, y: 445 }, { x: 650, y: 598 }, { x: 400, y: 652 }, { x: 540, y: 590 }, { x: 698, y: 651 }],
  [], [88, 40, 40, 40, 170, 40, 192, 40, 40, 109, 40, 40, 173, 40]);
});

test("60 labels on a crowded bench with Beams lay out well within a frame", () => {
  // A rough guard on the layout, which holds up the frame it runs in. Test files run in parallel on
  // shared CI machines, so a mean picks up other work; the fastest batch measures the layout itself.
  let seed = 1;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const feet = Array.from({ length: 60 }, () => ({ x: 100 + random() * 1100, y: 100 + random() * 600 }));
  const anchors = feet.map((point, index) => ringAnchor(`p${index}`, point,
    feet.filter((other) => other !== point).map((other) => ({ xMm: other.x, zMm: other.y, radiusMm: 10 })),
    { width: 60 + Math.floor(random() * 160), obstacles: [{ x: point.x - 20, y: point.y - 40, width: 40, height: 50 }] }));
  const beams = Array.from({ length: 30 }, () => ({ from: { x: 100 + random() * 1100, y: 100 + random() * 600 }, to: { x: 100 + random() * 1100, y: 100 + random() * 600 } }));
  const viewport = { width: 1400, height: 900 };
  layoutLabels(anchors, viewport, [], beams);
  const batchRuns = 4;
  const batchMeansMs = Array.from({ length: 5 }, () => {
    const start = performance.now();
    for (let run = 0; run < batchRuns; run += 1) layoutLabels(anchors, viewport, [], beams);
    return (performance.now() - start) / batchRuns;
  });
  const perLayoutMs = Math.min(...batchMeansMs);
  assert.ok(perLayoutMs < 25, `${perLayoutMs.toFixed(1)} ms per layout`);
});

test("a part off the screen leaves its name unplaced, rather than pinned to the edge", () => {
  const inView = anchor("shown");
  const offRight = { ...anchor("off-right"), foot: { x: 1500, y: 200 } };
  const offTop = { ...anchor("off-top"), foot: { x: 200, y: -40 }, manual: { x: 210, y: 210 } };
  const placements = layoutLabels([inView, offRight, offTop], { width: 1000, height: 800 });
  assert.deepEqual(placements.map((placement) => placement.id), ["shown"]);
});

test("a label with a free spot keeps it, though another ranks first", () => {
  const a = anchor("a", [{ xMm: 100, zMm: 0, radiusMm: 14.5 }]);
  const viewport = { width: 800, height: 600 };
  const fresh = layoutLabels([a], viewport)[0];
  const held = { xPx: 0, yPx: 34.5, corner: "left", outside: false } as const;
  const label = layoutLabels([{ ...a, held }], viewport)[0];
  assert.notDeepEqual([fresh.x, fresh.y], [label.x, label.y]);
  assert.deepEqual([label.x, label.y], [200, 234.5]);
});

test("a held label leaves a spot that covers a part, or that is far from its foot, when a free one is near", () => {
  const a = anchor("a");
  const viewport = { width: 800, height: 600 };
  const fresh = layoutLabels([a], viewport)[0];
  for (const held of [
    { xPx: 0, yPx: -10, corner: "left", outside: false }, { xPx: 300, yPx: 200, corner: "left", outside: true },
    { xPx: 700, yPx: 0, corner: "left", outside: true },
  ] as const) {
    const label = layoutLabels([{ ...a, held }], viewport)[0];
    assert.deepEqual([label.x, label.y], [fresh.x, fresh.y]);
  }
});

test("labels that cover nothing stay put when laid out again", () => {
  const coordinate = fc.integer({ min: 200, max: 900 });
  let checked = 0;
  fc.assert(fc.property(
    fc.uniqueArray(fc.record({ x: coordinate, y: coordinate }), { minLength: 1, maxLength: 8, selector: (point) => `${point.x},${point.y}` }),
    (feet) => {
      const anchors = feet.map((point, index) => ringAnchor(`p${index}`, point,
        feet.filter((other) => other !== point).map((other) => ({ xMm: other.x, zMm: other.y, radiusMm: 10 })),
        { width: 90, obstacles: [{ x: point.x - 10, y: point.y - 10, width: 20, height: 20 }] }));
      const placed = layoutLabels(anchors, crowdedViewport);
      const byId = new Map(anchors.map((anchor) => [anchor.id, anchor]));
      const leaders = placed.map((label) => placedLeader(byId.get(label.id)!, label));
      const clear = placed.every((label, index) => anchors.every((anchor) => rectOverlap(label, anchor.obstacles[0]) === 0) &&
        placed.every((other, at) => at === index || (rectOverlap(label, other) === 0 && segmentInRect(leaders[at], label) === 0)));
      // a crowded layout may still improve as its labels are placed in another order
      fc.pre(clear && placed.every((label) => !label.outside));
      checked += 1;
      const again = layoutLabels(anchors.map((anchor) => ({ ...anchor, held: spotOf(placed.find((label) => label.id === anchor.id)!, anchor.foot) })), crowdedViewport);
      for (const label of again) {
        const before = placed.find((other) => other.id === label.id)!;
        assert.ok(Math.hypot(label.x - before.x, label.y - before.y) < 1e-6, label.id);
      }
    },
  ), { numRuns: 200 });
  assert.ok(checked >= 200);
});
