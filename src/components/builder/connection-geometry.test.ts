import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { connectionCurve, connectionRouteHandle, connectionRouteOffset } from "./connection-geometry.ts";
import { fromYawDeg } from "./quaternion.ts";
import { CONNECTION_KINDS, type BuilderComponent, type ConnectionKind } from "./types.ts";

const component = (id: string, x: number, z: number, yaw = 0): BuilderComponent => ({
  id, type: "fiber-collimator", position: [x, 100, z], orientation: fromYawDeg(yaw),
});
const a = component("a", -300, 0);
const b = component("b", 300, 0);
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

describe("moving a connection route", () => {
  for (const kind of ["fiber", "cable"] as ConnectionKind[]) {
    it(`${kind} keeps both ends attached and stays on the table`, () => {
      const automatic = connectionCurve(a, b, kind);
      const moved = connectionCurve(a, b, kind, [40, 220]);
      near(moved.getPoint(0).distanceTo(automatic.getPoint(0)), 0);
      near(moved.getPoint(1).distanceTo(automatic.getPoint(1)), 0);
      for (const point of moved.getPoints(500)) {
        assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z));
        assert.ok(point.y >= CONNECTION_KINDS[kind].radius + 0.19);
      }
      const before = connectionRouteHandle(a, b, kind);
      const after = connectionRouteHandle(a, b, kind, [40, 220]);
      near(after.x - before.x, 40);
      near(after.z - before.z, 220);
    });
  }

  it("keeps the route offset through a rigid move or rotation of its endpoints", () => {
    const initial = connectionRouteHandle(a, b, "fiber", [40, 220]);
    const shifted = connectionRouteHandle(component("a", -200, 70), component("b", 400, 70), "fiber", [40, 220]);
    near(shifted.x, initial.x + 100);
    near(shifted.z, initial.z + 70);
    const rotated = connectionRouteHandle(component("a", 0, 300, 90), component("b", 0, -300, 90), "fiber", [40, 220]);
    near(rotated.x, initial.z);
    near(rotated.z, -initial.x);
    assert.deepEqual(connectionRouteOffset(a, b, 40, 220), [40, 220]);
    const offset = connectionRouteOffset(component("a", 0, 300), component("b", 0, -300), 220, -40);
    near(offset[0], 40);
    near(offset[1], 220);
  });

  for (const [name, from, to, offset] of [
    ["aligned endpoints", a, b, [40, 220]],
    ["diagonal endpoints", component("a", -600, -400), component("b", 700, 500), [80, 240]],
    ["a handle beyond an endpoint", component("a", -600, -400), component("b", 700, 500), [1400, -120]],
  ] as const) {
    it(`uses straight x/z runs with rounded corners for ${name}`, () => {
      const routeOffsetMm: [number, number] = [...offset];
      const points = connectionCurve(from, to, "fiber", routeOffsetMm).getSpacedPoints(1600);
      const restMm = CONNECTION_KINDS.fiber.radius + 0.2;
      let tableLengthMm = 0;
      let alignedLengthMm = 0;
      for (let index = 1; index < points.length; index += 1) {
        const previous = points[index - 1];
        const point = points[index];
        if (previous.y > restMm + 0.01 || point.y > restMm + 0.01) continue;
        const dxMm = Math.abs(point.x - previous.x);
        const dzMm = Math.abs(point.z - previous.z);
        const lengthMm = point.distanceTo(previous);
        tableLengthMm += lengthMm;
        if (Math.min(dxMm, dzMm) < Math.max(dxMm, dzMm) * 0.02) alignedLengthMm += lengthMm;
      }
      assert.ok(alignedLengthMm / tableLengthMm > 0.8, "most of the table route must follow the table axes");
      const handle = connectionRouteHandle(from, to, "fiber", routeOffsetMm);
      assert.ok(Math.min(...points.map((point) => point.distanceTo(handle))) < 2, "the handle must remain on the tube");
    });
  }

  it("stays finite when the two endpoints share the same table position", () => {
    const coincident = component("b", -300, 0, 180);
    const offset = connectionRouteOffset(a, coincident, 10, 80);
    assert.ok(offset.every(Number.isFinite));
    for (const point of connectionCurve(a, coincident, "fiber", offset).getPoints(100)) {
      assert.ok([point.x, point.y, point.z].every(Number.isFinite));
    }
    assert.ok(connectionRouteHandle(a, coincident, "fiber", offset).toArray().every(Number.isFinite));
  });
});
