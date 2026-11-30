import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { copySelection, pasteSetup } from "./clipboard-setup.ts";
import { fromYawDeg } from "./quaternion.ts";
import { EMPTY_SCENE, GRID_SIZE_MM, type BuilderComponent, type BuilderSceneData, type ComponentType } from "./types.ts";

const part = (id: string, type: ComponentType, x: number, z: number, extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id,
  type,
  position: [x, 100, z],
  orientation: fromYawDeg(0),
  ...extra,
});

const table: BuilderSceneData = {
  ...EMPTY_SCENE,
  components: [part("laser-1", "laser-source", 0, 0), part("mirror-1", "mirror-mount", 100, 0), part("lens-1", "lens", 200, 0)],
  beams: [
    { id: "beam-1", path: ["laser-1", "mirror-1"], color: "#e33" },
    { id: "beam-2", path: ["mirror-1", "lens-1"], color: "#33e" },
  ],
  groups: [{ id: "g1", name: "Arm", color: "#7c3aed", members: ["laser-1", "mirror-1"] }],
};

describe("copy and paste of parts", () => {
  it("copies nothing when nothing is picked", () => {
    assert.equal(copySelection(table, []), null);
  });

  it("copies the picked parts and the beams wholly between them, without groups", () => {
    const copied = copySelection(table, ["laser-1", "mirror-1"])!;
    assert.equal(copied.parts, 2);
    const json = JSON.parse(copied.text);
    assert.deepEqual(json.components.map((c: BuilderComponent) => c.id), ["laser-1", "mirror-1"]);
    assert.deepEqual(json.beams.map((b: { id: string }) => b.id), ["beam-1"]);
    assert.deepEqual(json.groups ?? [], []);
  });

  it("pastes loose copies, one grid step over, with fresh ids, and says which are new", () => {
    const { text } = copySelection(table, ["laser-1", "mirror-1"])!;
    const pasted = pasteSetup(table, text, 1);
    assert.ok(pasted.ok);
    assert.equal(pasted.scene.components.length, 5);
    assert.equal(pasted.ids.length, 2);
    assert.ok(pasted.ids.every((id) => !table.components.some((c) => c.id === id)));
    const copy = pasted.scene.components.find((c) => c.id === pasted.ids[0])!;
    assert.deepEqual([copy.position[0], copy.position[2]], [GRID_SIZE_MM, GRID_SIZE_MM]);
    assert.equal(pasted.scene.beams.length, 3);
    // the new beam runs between the new parts
    assert.deepEqual(pasted.scene.beams[2].path.slice().sort(), pasted.ids.slice().sort());
    assert.equal(pasted.scene.groups.length, 1);
    assert.match(pasted.summary, /^Pasted 2 parts, 1 beam\./);
  });

  it("a second paste goes further over, so it doesn't hide the first", () => {
    const { text } = copySelection(table, ["lens-1"])!;
    const one = pasteSetup(table, text, 1);
    const two = pasteSetup(one.ok ? one.scene : table, text, 2);
    assert.ok(one.ok && two.ok);
    const at = (r: typeof one) => r.ok && r.scene.components.find((c) => c.id === r.ids[0])!.position[0];
    assert.equal(at(one), 200 + GRID_SIZE_MM);
    assert.equal(at(two), 200 + 2 * GRID_SIZE_MM);
  });

  it("refuses text that isn't a setup, leaving the table alone", () => {
    for (const text of ["", "hello", "[1,2]", '{"x":1}']) assert.equal(pasteSetup(table, text, 1).ok, false);
  });

  it("a part copied without its host is pasted loose", () => {
    const withHost: BuilderSceneData = {
      ...EMPTY_SCENE,
      components: [part("stage-1", "translation-stage", 0, 0), part("mirror-9", "mirror-mount", 0, 0, { mountStage: "stage-1" })],
    };
    const copied = copySelection(withHost, ["mirror-9"])!;
    assert.equal(JSON.parse(copied.text).components[0].mountStage, undefined);
    // control: with its stage picked too, the mount is kept
    const both = copySelection(withHost, ["stage-1", "mirror-9"])!;
    assert.equal(JSON.parse(both.text).components.find((c: BuilderComponent) => c.id === "mirror-9").mountStage, "stage-1");
  });
});
