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

test("callouts clear clustered components and one another", () => {
  const anchors = [anchor("a", 200, 200), anchor("b", 260, 210), anchor("c", 210, 250), anchor("d", 270, 260)];
  const placed = layoutLabels(anchors, { width: 800, height: 600 });
  assert.equal(placed.length, anchors.length);
  for (const label of placed) {
    for (const component of anchors) assert.equal(intersects(label, component.obstacle), false);
    for (const other of placed) if (other.id !== label.id) assert.equal(intersects(label, other), false);
  }
});

test("callouts prefer the right and switch left at the edge", () => {
  assert.ok(layoutLabels([anchor("a", 200, 200)], { width: 800, height: 600 })[0].x > 200);
  const left = layoutLabels([anchor("a", 770, 200)], { width: 800, height: 600 })[0];
  assert.ok(left.x + left.width < 770);
});

test("selected components get the nearest space before unselected neighbours", () => {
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

test("callouts stay within the view and leaders end on a label edge", () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 })), { maxLength: 12 }), (points) => {
    const placed = layoutLabels(points.map(([x, y], i) => anchor(String(i), x, y)), { width: 800, height: 600 });
    for (const label of placed) {
      assert.ok(label.x >= 4 && label.x + label.width <= 796);
      assert.ok(label.y >= 4 && label.y + label.height <= 596);
      assert.ok(label.lineX === label.x || label.lineX === label.x + label.width || label.lineY === label.y || label.lineY === label.y + label.height);
    }
  }));
});

test("callouts avoid reserved panels", () => {
  const component = anchor("a", 200, 200);
  const panel = { x: 225, y: 100, width: 220, height: 300 };
  const label = layoutLabels([component], { width: 800, height: 600 }, [panel])[0];
  assert.equal(intersects(label, panel), false);
  assert.ok(label.x + label.width < component.x);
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

test("a clear previous side stays stable, but a new obstruction can switch it", () => {
  const a = anchor("a", 200, 200);
  const sides = new Map([["a", "left" as const]]);
  assert.equal(layoutLabels([a], { width: 800, height: 600 }, [], sides)[0].side, "left");
  const panel = { x: 40, y: 140, width: 135, height: 130 };
  assert.equal(layoutLabels([a], { width: 800, height: 600 }, [panel], sides)[0].side, "right");
  assert.equal(sides.get("a"), "left");
});
