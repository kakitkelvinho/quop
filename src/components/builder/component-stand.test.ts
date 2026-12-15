import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Group, Matrix4, Quaternion, Vector3, Mesh, CylinderGeometry, MeshBasicMaterial, Raycaster } from "three";
import fc from "fast-check";
import { componentStandMatrix } from "./component-stand.ts";
import { fromYawDeg, fromYawPitchRollDeg, toYawPitchRollDeg, type Quat } from "./quaternion.ts";
import { LABEL_FOOT_NAME, measureLabelFoot } from "./label-foot.ts";

function model(orientation: Quat, heightMm: number, referenceXMm: number) {
  const root = new Group();
  root.position.set(70, heightMm, -30);
  root.quaternion.fromArray(fromYawDeg(toYawPitchRollDeg(orientation).yawDeg));
  const coordinates = new Group();
  coordinates.position.set(-referenceXMm, -heightMm, 0);
  root.add(coordinates);
  const standMatrix = componentStandMatrix(orientation, heightMm, referenceXMm);
  const head = new Group();
  head.matrixAutoUpdate = false;
  head.matrix.copy(standMatrix).invert();
  coordinates.add(head);
  const stand = new Group();
  stand.matrixAutoUpdate = false;
  stand.matrix.copy(standMatrix);
  head.add(stand);
  root.updateWorldMatrix(true, true);
  return { root, coordinates, head, stand };
}

const close = (a: Vector3, b: Vector3) => assert.ok(a.distanceTo(b) < 1e-8, `${a.toArray()} != ${b.toArray()}`);

describe("component head and stand", () => {
  it("keeps a 45 degree Mirror's stand upright, base on the table, and head tilted at its optical centre", () => {
    const q = fromYawPitchRollDeg({ yawDeg: 30, pitchDeg: 45, rollDeg: 20 });
    const { head, stand } = model(q, 100, 0);
    close(new Vector3(0, 1, 0).transformDirection(stand.matrixWorld), new Vector3(0, 1, 0));
    close(new Vector3(0, 0, 0).applyMatrix4(stand.matrixWorld), new Vector3(70, 0, -30));
    close(new Vector3(0, 100, 0).applyMatrix4(head.matrixWorld), new Vector3(70, 100, -30));
    close(new Vector3(1, 0, 0).transformDirection(head.matrixWorld), new Vector3(1, 0, 0).applyQuaternion(new Quaternion(...q)));
  });

  it("keeps stages and offset posts level at every orientation, height and reference point", () => {
    fc.assert(fc.property(
      fc.record({ yawDeg: fc.double({ min: 0, max: 360, noNaN: true }), pitchDeg: fc.double({ min: -90, max: 90, noNaN: true }), rollDeg: fc.double({ min: -180, max: 180, noNaN: true }) }),
      fc.double({ min: 30, max: 500, noNaN: true }),
      fc.double({ min: -100, max: 100, noNaN: true }),
      (angles, heightMm, referenceXMm) => {
        const q = fromYawPitchRollDeg(angles);
        const { head, stand } = model(q, heightMm, referenceXMm);
        close(new Vector3(0, 1, 0).transformDirection(stand.matrixWorld), new Vector3(0, 1, 0));
        const yaw = new Quaternion(...fromYawDeg(toYawPitchRollDeg(q).yawDeg));
        const base = new Vector3(-26 - referenceXMm, 0, 12).applyQuaternion(yaw).add(new Vector3(70, 0, -30));
        close(new Vector3(-26, 0, 12).applyMatrix4(stand.matrixWorld), base);
        const opticalCentre = new Vector3(referenceXMm, heightMm, 0);
        close(opticalCentre.clone().applyMatrix4(head.matrixWorld), new Vector3(70, heightMm, -30));
        const expectedHead = new Matrix4().compose(new Vector3(70, heightMm, -30), new Quaternion(...q), new Vector3(1, 1, 1))
          .multiply(new Matrix4().makeTranslation(-referenceXMm, -heightMm, 0));
        head.matrixWorld.elements.forEach((value, i) => assert.ok(Math.abs(value - expectedHead.elements[i]) < 1e-8));
      },
    ));
  });

  it("leaves yaw-only models unchanged", () => {
    for (const yawDeg of [0, 45, 90, 180, 270]) {
      const matrix = componentStandMatrix(fromYawDeg(yawDeg), 100, -56);
      matrix.elements.forEach((value, i) => assert.ok(Math.abs(value - new Matrix4().elements[i]) < 1e-10));
    }
  });

  it("measures labels at the upright pedestal and raycasts the stand through the component hierarchy", () => {
    const { root, coordinates, stand } = model(fromYawPitchRollDeg({ yawDeg: 0, pitchDeg: 45, rollDeg: 30 }), 200, 0);
    const foot = new Mesh(new CylinderGeometry(13, 14.5, 6, 32), new MeshBasicMaterial());
    foot.name = LABEL_FOOT_NAME;
    foot.position.y = 3;
    stand.add(foot);
    const measured = measureLabelFoot(coordinates);
    close(new Vector3(measured.xMm, measured.yMm, measured.zMm).applyMatrix4(coordinates.matrixWorld), new Vector3(70, 0, -30));
    const ray = new Raycaster(new Vector3(70, 50, -30), new Vector3(0, -1, 0));
    assert.equal(ray.intersectObject(root, true)[0]?.object, foot);
    assert.equal(foot.parent?.parent?.parent?.parent, root);
    foot.geometry.dispose();
    (foot.material as MeshBasicMaterial).dispose();
  });
});
