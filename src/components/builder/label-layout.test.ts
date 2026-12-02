import { strict as assert } from "node:assert";
import { test } from "node:test";
import fc from "fast-check";
import { layoutLabels, type LabelAnchor, type LabelRect } from "./label-layout.ts";

const anchor = (id: string, x: number, y: number): LabelAnchor => ({
  id, x, y, width: 90, height: 20, priority: false,
  obstacle: { x: x - 15, y: y - 30, width: 30, height: 60 },
});
const intersects = (a: LabelRect, b: LabelRect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

test("a neighbouring component moves a competing label down without changing sides", () => {
  const a = anchor("a", 200, 200);
  const b = { ...anchor("b", 250, 195), obstacle: { x: 235, y: 180, width: 30, height: 30 } };
  const placed = layoutLabels([a, b], { width: 800, height: 600 });
  const label = placed.find((label) => label.id === "a")!;
  assert.equal(label.slot, "below");
  assert.ok(label.x > a.x);
  assert.equal(intersects(label, b.obstacle), false);
});

test("right-edge labels shorten instead of switching to the left", () => {
  const a = anchor("a", 730, 200);
  const label = layoutLabels([a], { width: 800, height: 600 })[0];
  assert.ok(label.x > a.x);
  assert.ok(label.width < a.width);
  assert.ok(label.x + label.width <= 796);
});

test("selected components choose a row before unselected neighbours", () => {
  const a = anchor("a", 200, 200);
  const b = { ...anchor("b", 200, 200), priority: true };
  const placed = layoutLabels([a, b], { width: 800, height: 600 });
  assert.equal(placed[0].id, "b");
  assert.ok(placed[0].x > b.x);
});

test("layout is independent of input order and leaves its inputs intact", () => {
  fc.assert(fc.property(fc.uniqueArray(fc.record({ id: fc.uuid(), x: fc.integer({ min: 30, max: 770 }), y: fc.integer({ min: 30, max: 570 }) }), { selector: (a) => a.id, maxLength: 12 }), (points) => {
    const anchors = points.map((p) => anchor(p.id, p.x, p.y));
    const original = structuredClone(anchors);
    assert.deepEqual(layoutLabels(anchors, { width: 800, height: 600 }), layoutLabels([...anchors].reverse(), { width: 800, height: 600 }));
    assert.deepEqual(anchors, original);
  }));
});

test("visible callouts fit the view and leaders end on their left edge", () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 })), { maxLength: 12 }), (points) => {
    const placed = layoutLabels(points.map(([x, y], i) => anchor(String(i), x, y)), { width: 800, height: 600 });
    for (const label of placed.filter((label) => label.width >= 20)) {
      assert.ok(label.x >= 4 && label.x + label.width <= 796);
      assert.ok(label.y >= 4 && label.y + label.height <= 596);
      assert.equal(label.lineX, label.x);
    }
  }));
});

test("a shallow panel uses the lower row on the right", () => {
  const component = anchor("a", 200, 200);
  const panel = { x: 225, y: 180, width: 220, height: 32 };
  const label = layoutLabels([component], { width: 800, height: 600 }, [panel])[0];
  assert.equal(intersects(label, panel), false);
  assert.ok(label.x > component.x);
});

test("callouts use only the baseline or one row below", () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 })), { maxLength: 30 }), (points) => {
    const anchors = points.map(([x, y], i) => anchor(String(i), x, y));
    for (const label of layoutLabels(anchors, { width: 800, height: 600 })) {
      const source = anchors.find((a) => a.id === label.id)!;
      const expectedY = source.y - source.height / 2 + (label.slot === "below" ? source.height + 6 : 0);
      assert.equal(label.y, Math.max(4, Math.min(600 - source.height - 4, expectedY)));
    }
  }));
});

test("a blocked baseline uses one lower row instead of a distant position", () => {
  const label = layoutLabels([anchor("a", 200, 200)], { width: 800, height: 600 }, [{ x: 50, y: 180, width: 600, height: 32 }])[0];
  assert.equal(label.slot, "below");
  assert.equal(label.y, 216);
});

test("crowding never changes the side", () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 })), { maxLength: 30 }), (points) => {
    const anchors = points.map(([x, y], i) => anchor(String(i), x, y));
    const panel = { x: 300, y: 100, width: 300, height: 400 };
    for (const label of layoutLabels(anchors, { width: 800, height: 600 }, [panel])) {
      const source = anchors.find((a) => a.id === label.id)!;
      assert.ok(label.x >= source.obstacle.x + source.obstacle.width);
    }
  }));
});

test("equally crowded rows prefer the lower position beside a neighbour", () => {
  const a = anchor("a", 200, 200);
  const b = { ...anchor("b", 250, 200), obstacle: { x: 235, y: 160, width: 30, height: 100 } };
  const label = layoutLabels([a, b], { width: 800, height: 600 }).find((label) => label.id === "a")!;
  assert.equal(label.slot, "below");
  assert.ok(label.x > a.x);
});
