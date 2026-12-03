import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BoxGeometry, CylinderGeometry, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from "three";

import { blueprintSeeThrough, featureEdges, isBlueprintMaterial } from "./blueprint-geometry.ts";
import { CAMERA_FRONT_X, CAMERA_MOUNT_RING, LASER_BODY_MM, SPECTROMETER_BODY_MM, SPECTROMETER_PORT, exposedBarrel, laserLayout } from "./model-dimensions.ts";

describe("Blueprint optics and hardware", () => {
  it("sees through transmission glass even when Three does not mark it transparent", () => {
    const glass = new MeshPhysicalMaterial({ transmission: 0.96 });
    assert.equal(glass.transparent, false);
    assert.equal(blueprintSeeThrough(glass), true);
    assert.equal(blueprintSeeThrough(new MeshPhysicalMaterial()), false);
  });

  it("sees through waveplates and faded hardware, while opaque samples keep their fill", () => {
    for (const opacity of [0.18, 0.55, 0.94]) {
      assert.equal(blueprintSeeThrough(new MeshStandardMaterial({ transparent: true, opacity })), true);
    }
    assert.equal(blueprintSeeThrough(new MeshPhysicalMaterial({ opacity: 1 })), false);
  });

  it("converts marked hardware details without converting light or invisible hit targets", () => {
    const detail = new MeshBasicMaterial();
    detail.userData.blueprintDetail = true;
    assert.equal(isBlueprintMaterial(detail), true);
    assert.equal(isBlueprintMaterial(new MeshStandardMaterial()), true);
    assert.equal(isBlueprintMaterial(new MeshBasicMaterial({ transparent: true, opacity: 0.28 })), false);
    assert.equal(isBlueprintMaterial(new MeshBasicMaterial({ colorWrite: false, opacity: 0 })), false);
    assert.equal(isBlueprintMaterial([detail]), false);
  });

  it("keeps every box edge for the see-through Beam cube and crystal bodies", () => {
    const box = new BoxGeometry(25.4, 25.4, 25.4);
    const edges = featureEdges(box);
    assert.equal(edges.getAttribute("position").count, 24);
    edges.dispose();
    box.dispose();
  });
});

describe("Blueprint attachment rims", () => {
  const layout = laserLayout(LASER_BODY_MM);
  const cases = [
    { name: "laser emitter", bodyX: layout.frontX, portX: layout.faceX, bodyRadius: 7, portRadius: 7 },
    { name: "camera barrel", bodyX: CAMERA_FRONT_X, portX: CAMERA_MOUNT_RING.x, bodyRadius: 14.3, portRadius: 13 },
    { name: "spectrometer port", bodyX: -SPECTROMETER_BODY_MM / 2, portX: SPECTROMETER_PORT.x - SPECTROMETER_PORT.length / 2, bodyRadius: 7, portRadius: 7 },
  ];
  for (const { name, bodyX, portX, bodyRadius, portRadius } of cases) {
    it(`${name} has a complete attachment ring on the body face and preserves the port`, () => {
      const barrel = exposedBarrel(bodyX, portX, bodyRadius, portRadius);
      const geometry = new CylinderGeometry(barrel.radiusAtNegativeX, barrel.radiusAtPositiveX, barrel.lengthMm, 32)
        .rotateZ(Math.PI / 2).translate(barrel.xMm, 0, 0);
      const edges = featureEdges(geometry);
      const positions = edges.getAttribute("position");
      const point = new Vector3();
      for (const [x, radius] of [[bodyX, bodyRadius], [portX, portRadius]]) {
        let vertices = 0;
        for (let index = 0; index < positions.count; index++) {
          point.fromBufferAttribute(positions, index);
          if (Math.abs(point.x - x) > 1e-5) continue;
          assert.ok(Math.abs(Math.hypot(point.y, point.z) - radius) < 1e-5);
          vertices++;
        }
        assert.equal(vertices, 64);
      }
      edges.dispose();
      geometry.dispose();
    });
  }
});
