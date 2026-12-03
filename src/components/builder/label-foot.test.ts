import { strict as assert } from "node:assert";
import { test } from "node:test";
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, RingGeometry, TubeGeometry, Vector3 } from "three";
import { LABEL_FOOT_NAME, measureLabelFoot } from "./label-foot.ts";

const cylinder = (radiusMm: number) => {
  const root = new Group();
  const foot = new Mesh(new CylinderGeometry(radiusMm, radiusMm, 6, 36));
  foot.position.y = 3;
  root.add(foot);
  const post = new Mesh(new CylinderGeometry(5, 5, 94, 32));
  post.position.y = 53;
  root.add(post);
  return root;
};

test("round foot measurements use the drawn diameter", () => {
  for (const radiusMm of [11, 14.5]) {
    const measured = measureLabelFoot(cylinder(radiusMm));
    assert.ok(Math.abs(measured.radiusMm - radiusMm) < 1e-4);
    assert.equal(measured.yMm, 0);
  }
});

test("a rectangular foot uses a circle enclosing its corners", () => {
  const root = new Group();
  const foot = new Mesh(new BoxGeometry(92, 6, 58));
  foot.position.y = 3;
  root.add(foot);
  assert.equal(measureLabelFoot(root).radiusMm, Math.hypot(46, 29));
});

test("selection rings do not enlarge the measured pedestal", () => {
  const root = cylinder(14.5);
  root.add(new Mesh(new RingGeometry(100, 110)));
  assert.ok(Math.abs(measureLabelFoot(root).radiusMm - 14.5) < 1e-4);
});

test("mounted feet retain their height and size through component transforms", () => {
  const root = cylinder(11);
  root.children.forEach((child) => { child.position.y += 25; });
  root.position.set(100, 100, 100);
  root.rotation.set(0.1, 0.7, 0.2);
  const measured = measureLabelFoot(root);
  assert.ok(Math.abs(measured.radiusMm - 11) < 1e-4);
  assert.ok(Math.abs(measured.yMm - 25) < 1e-6);
});

test("a cable stub does not become the measured foot", () => {
  const root = cylinder(14.5);
  const curve = new CatmullRomCurve3([new Vector3(0, 20, 0), new Vector3(50, 0, 0), new Vector3(100, -5, 0)]);
  root.add(new Mesh(new TubeGeometry(curve, 16, 1.6, 8)));
  const measured = measureLabelFoot(root);
  assert.equal(measured.yMm, 0);
  assert.ok(Math.abs(measured.radiusMm - 14.5) < 1e-4);
  assert.equal(measured.meshes.length, 3);
});

test("an offset pedestal retains its actual centre and radius", () => {
  const root = cylinder(11);
  root.children.forEach((child) => { child.position.x += 30; child.position.z -= 10; });
  const measured = measureLabelFoot(root);
  assert.ok(Math.abs(measured.xMm - 30) < 1e-6);
  assert.ok(Math.abs(measured.zMm + 10) < 1e-6);
  assert.ok(Math.abs(measured.radiusMm - 11) < 1e-4);
});

test("a low optic cannot replace a declared pedestal foot", () => {
  const root = cylinder(11);
  root.children[0].name = LABEL_FOOT_NAME;
  const optic = new Mesh(new BoxGeometry(40, 50, 40));
  optic.position.y = 20;
  root.add(optic);
  const measured = measureLabelFoot(root);
  assert.equal(measured.yMm, 0);
  assert.ok(Math.abs(measured.radiusMm - 11) < 1e-4);
  assert.equal(measured.meshes.length, 3);
});

test("a declared annular foot is measured as hardware rather than a selection trace", () => {
  const root = new Group();
  const foot = new Mesh(new RingGeometry(9.5, 11, 36));
  foot.name = LABEL_FOOT_NAME;
  foot.rotation.x = -Math.PI / 2;
  root.add(foot);
  assert.ok(Math.abs(measureLabelFoot(root).radiusMm - 11) < 1e-4);
});
