import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import fc from "fast-check";
import { CylinderGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3, Quaternion } from "three";
import { traceScene } from "./trace-scene.ts";
import { DRAWN_RADIUS_RANGE_MM, HALO_MARGIN_MM } from "./beam-drawing.ts";
import type { BuilderSceneData } from "./types.ts";
import { mirrorSupport } from "./mirror-support.ts";
import { fromYawDeg, fromYawPitchRollDeg, toYawPitchRollDeg, type Vec3 } from "./quaternion.ts";

const setup: BuilderSceneData = JSON.parse(readFileSync(new URL("../../../tests/ui/fixtures/pitched-periscope.json", import.meta.url), "utf8"));

it("keeps both stacked Mirror posts clear of the incoming laser", () => {
  for (const component of setup.components.filter((part) => part.type === "mirror-mount")) {
    const layout = mirrorSupport(component.orientation, component.position[1]);
    const yaw = fromYawDeg(toYawPitchRollDeg(component.orientation).yawDeg);
    const post = new Mesh(new CylinderGeometry(9, 9, layout.topMm[1] - 6), new MeshBasicMaterial());
    post.position.set(layout.topMm[0], (layout.topMm[1] + 6) / 2, layout.topMm[2]);
    post.position.applyQuaternion(new Quaternion(...yaw));
    post.position.add(new Vector3(component.position[0], 0, component.position[2]));
    post.updateWorldMatrix(true, true);
    const laser = new Raycaster(new Vector3(-220, 100, 0), new Vector3(1, 0, 0), 0, 220);
    assert.equal(laser.intersectObject(post).length, 0, `${component.id} post crosses the laser`);
    post.geometry.dispose();
    (post.material as MeshBasicMaterial).dispose();
  }
});

it("provides an attached support joint for each pitched Mirror", () => {
  for (const component of setup.components.filter((part) => part.type === "mirror-mount")) {
    const layout = mirrorSupport(component.orientation, component.position[1]);
    assert.equal(layout.joint, true, `${component.id} mount is floating above the post`);
    assert.equal(layout.topMm[1], layout.mountContactMm[1]);
  }
});

it("keeps the post, pedestal and bracket clear of every traced periscope leg, including the drawn Beam width", () => {
  const beamRadiusMm = DRAWN_RADIUS_RANGE_MM[1] + HALO_MARGIN_MM;
  const segments = traceScene(setup).trees[0].segments;
  for (const component of setup.components.filter((part) => part.type === "mirror-mount")) {
    const layout = mirrorSupport(component.orientation, component.position[1]);
    const yaw = new Quaternion(...fromYawDeg(toYawPitchRollDeg(component.orientation).yawDeg));
    const world = (point: Vec3) => new Vector3(...point).applyQuaternion(yaw).add(new Vector3(component.position[0], 0, component.position[2]));
    const material = new MeshBasicMaterial();
    const post = new Mesh(new CylinderGeometry(9 + beamRadiusMm, 9 + beamRadiusMm, layout.topMm[1] - 6), material);
    post.position.copy(world([layout.topMm[0], (layout.topMm[1] + 6) / 2, layout.topMm[2]]));
    const base = new Mesh(new CylinderGeometry(14.5 + beamRadiusMm, 14.5 + beamRadiusMm, 6), material);
    base.position.copy(world([layout.topMm[0], 3, layout.topMm[2]]));
    const armStart = world(layout.topMm);
    const armEnd = world(layout.mountContactMm);
    const armVector = armEnd.clone().sub(armStart);
    const arm = new Mesh(new CylinderGeometry(3 + beamRadiusMm, 3 + beamRadiusMm, armVector.length()), material);
    arm.position.copy(armStart.clone().addScaledVector(armVector, 0.5));
    arm.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), armVector.normalize());
    for (const mesh of [post, base, arm]) {
      mesh.updateWorldMatrix(true, true);
      for (const segment of segments) {
        const start = new Vector3(...segment.fromMm);
        const direction = new Vector3(...segment.toMm).sub(start);
        const ray = new Raycaster(start, direction.clone().normalize(), 0, direction.length());
        assert.equal(ray.intersectObject(mesh).length, 0, `${component.id} support crosses ${segment.fromId} → ${segment.toId}`);
      }
      mesh.geometry.dispose();
    }
    material.dispose();
  }
});

it("places the swivel on the rotated mount's back-frame corner, with no gap", () => {
  for (const component of setup.components.filter((part) => part.type === "mirror-mount")) {
    const layout = mirrorSupport(component.orientation, component.position[1]);
    const contact = new Vector3(...layout.mountContactMm);
    contact.y -= component.position[1];
    contact.applyQuaternion(new Quaternion(...fromYawDeg(toYawPitchRollDeg(component.orientation).yawDeg)));
    contact.applyQuaternion(new Quaternion(...component.orientation).invert());
    assert.ok(Math.abs(contact.x + 16) < 1e-8);
    assert.ok(Math.abs(Math.abs(contact.y) - 16) < 1e-8);
    assert.ok(Math.abs(Math.abs(contact.z) - 16) < 1e-8);
  }
});

it("keeps level Mirrors on their existing pedestal", () => {
  for (const yawDeg of [0, 30, 90, 180, 270]) {
    const support = mirrorSupport(fromYawDeg(yawDeg), 100);
    assert.deepEqual(support.topMm, [0, 75.6, 0]);
    assert.equal(support.joint, false);
  }
});

it("attaches rolled and pitched Mirrors on the same side of the light as their post", () => {
  fc.assert(fc.property(
    fc.record({ yawDeg: fc.double({ min: 0, max: 360, noNaN: true }), pitchDeg: fc.double({ min: -89, max: 89, noNaN: true }), rollDeg: fc.double({ min: -180, max: 180, noNaN: true }) }),
    (angles) => {
      const orientation = fromYawPitchRollDeg(angles);
      const support = mirrorSupport(orientation, 100);
      if (!support.joint) return;
      assert.equal(support.topMm[1], support.mountContactMm[1]);
      assert.equal(support.topMm[0], support.mountContactMm[0]);
      assert.ok(Math.abs(support.mountContactMm[2]) >= 16 - 1e-8);
      assert.ok(support.topMm[2] * support.mountContactMm[2] > 0);
      assert.ok(support.topMm[1] > 6);
      const local = new Vector3(...support.mountContactMm);
      local.y -= 100;
      local.applyQuaternion(new Quaternion(...fromYawDeg(toYawPitchRollDeg(orientation).yawDeg)));
      local.applyQuaternion(new Quaternion(...orientation).invert());
      assert.ok(Math.abs(local.x + 16) < 1e-8);
      assert.ok(Math.abs(Math.abs(local.y) - 16) < 1e-8);
      assert.ok(Math.abs(Math.abs(local.z) - 16) < 1e-8);
    },
  ));
});
