import assert from "node:assert/strict";
import test from "node:test";

import fc from "fast-check";

import {
  addParts, dropSingle, NOTHING, removePart, selectedId, selectedPartIds, selectParts, selectPartsOrFrame,
  type Selection, type SingleKind, togglePart, toggleSingle,
} from "./selection.ts";

const id = fc.constantFrom("a", "b", "c", "d");
const kind = fc.constantFrom<SingleKind>("beam", "frame", "connection");
const selection: fc.Arbitrary<Selection> = fc.oneof(
  fc.constant(NOTHING),
  fc.uniqueArray(id).map(selectParts),
  fc.record({ kind, id }),
);

test("selecting all parts after a connection leaves only the parts selected", () => {
  const all = selectParts(["a", "b"]);
  assert.equal(selectedId(all, "connection"), null);
  assert.deepEqual(selectedPartIds(all), ["a", "b"]);
});

test("no parts is the same as nothing selected", () => {
  assert.equal(selectParts([]), NOTHING);
  assert.equal(removePart(selectParts(["a"]), "a"), NOTHING);
});

test("adding a part replaces a beam, frame or connection, and never repeats a part", () => {
  fc.assert(fc.property(selection, fc.array(id, { minLength: 1 }), (before, ids) => {
    const after = selectedPartIds(addParts(before, ids));
    assert.equal(new Set(after).size, after.length);
    assert.deepEqual(new Set(after), new Set([...selectedPartIds(before), ...ids]));
  }));
});

test("toggling a part twice gives the same parts back", () => {
  fc.assert(fc.property(fc.uniqueArray(id), id, (ids, toggled) => {
    const back = togglePart(togglePart(selectParts(ids), toggled), toggled);
    assert.deepEqual(new Set(selectedPartIds(back)), new Set(ids));
  }));
});

test("dropping a beam, frame or connection leaves any other selection alone", () => {
  fc.assert(fc.property(selection, kind, id, (before, dropped, droppedId) => {
    const after = dropSingle(before, dropped, droppedId);
    if (selectedId(before, dropped) === droppedId) assert.equal(after, NOTHING);
    else assert.equal(after, before);
  }));
});

test("a row pressed twice selects, then lets go", () => {
  const once = toggleSingle(selectParts(["a"]), "frame", "f");
  assert.deepEqual(once, { kind: "frame", id: "f" });
  assert.equal(toggleSingle(once, "frame", "f"), NOTHING);
});

test("a group or paste with no parts selects its first frame", () => {
  assert.deepEqual(selectPartsOrFrame([], "f"), { kind: "frame", id: "f" });
  assert.deepEqual(selectPartsOrFrame(["a"], "f"), selectParts(["a"]));
  assert.equal(selectPartsOrFrame([], undefined), NOTHING);
});
