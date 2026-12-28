import assert from "node:assert/strict";
import { describe, it } from "node:test";

import fc from "fast-check";

import { normalise, score, search, spotlightEntries, type SpotlightState } from "./spotlight.ts";
import { DEFAULT_SCENE } from "./types.ts";

const state = (over: Partial<SpotlightState> = {}): SpotlightState => ({
  components: DEFAULT_SCENE.components,
  beams: [],
  frames: [{ id: "f1", label: "Pump arm", corners: [[0, 0], [100, 0], [100, 100], [0, 100]] } as SpotlightState["frames"][number]],
  groups: [{ id: "g1", name: "Reference arm", color: "#000", members: [] } as unknown as SpotlightState["groups"][number]],
  show: { grid: true, labels: true, posts: true, monitors: true, distances: false, shadows: true, "light-graphics": false },
  canUndo: true,
  canRedo: false,
  keyHints: true,
  layout: "computer",
  ...over,
});
const entries = spotlightEntries(state());
const first = (q: string) => search(entries, q)[0]?.id;

describe("spotlight", () => {
  it("finds a part on the table before the kind of part to add", () => {
    assert.equal(first("mirror"), "part:mirror-ref");
    assert.equal(first("spectrometer"), "part:spectrometer-1");
    assert.ok(search(entries, "mirror").some((e) => e.id === "add:mirror-mount"));
  });

  it("finds a kind of part by its alias or a near miss", () => {
    assert.ok(search(entries, "beam splitter").some((e) => e.id === "add:beam-splitter"));
    assert.ok(search(entries, "objectve").some((e) => e.id === "add:objective"));
    assert.equal(first("mixer"), "add:block:mixer");
  });

  it("finds frames and groups by name", () => {
    assert.equal(first("pump arm"), "frame:f1");
    assert.equal(first("reference"), "group:g1");
  });

  it("finds commands and view toggles by synonym", () => {
    assert.equal(first("screenshot"), "command:png");
    assert.equal(first("dark mode"), "command:day-night");
    assert.equal(first("shortcuts"), "command:keys");
    assert.equal(first("ruler"), "show:distances");
    assert.equal(search(entries, "grid holes")[0].title, "Hide grid holes");
  });

  it("offers the cheat sheet only where keys are named", () => {
    const touch = spotlightEntries(state({ keyHints: false }));
    assert.equal(touch.some((e) => e.id === "command:keys"), false);
    assert.equal(entries.some((e) => e.id === "command:keys"), true);
  });

  it("greys out what cannot run now, and says why", () => {
    const empty = spotlightEntries(state({ components: [], frames: [], groups: [] }));
    const beam = empty.find((e) => e.id === "command:draw-beam")!;
    assert.equal(beam.disabled, true);
    assert.equal(beam.where, "Needs two parts");
    assert.equal(entries.find((e) => e.id === "command:redo")!.disabled, true);
    assert.equal(entries.find((e) => e.id === "command:undo")!.disabled, undefined);
  });

  it("lists nothing for an empty query, and nothing for nonsense", () => {
    assert.deepEqual(search(entries, ""), []);
    assert.deepEqual(search(entries, "   "), []);
    assert.deepEqual(search(entries, "zzzqqq"), []);
  });

  it("every entry has a unique id", () => {
    assert.equal(new Set(entries.map((e) => e.id)).size, entries.length);
  });

  it("normalise drops accents, case and punctuation", () => {
    assert.equal(normalise("  Fibre-Collimátor  "), "fibre collimator");
    assert.equal(normalise("λ/2"), "lambda/2");
  });

  it("results are sorted best first and never more than the limit", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 8 }), fc.integer({ min: 1, max: 20 }), (q, limit) => {
        const found = search(entries, q, limit);
        assert.ok(found.length <= limit);
        const scores = found.map((e) => score(e, q));
        assert.ok(scores.every((s) => s > 0));
        assert.ok(scores.every((s, i) => i === 0 || scores[i - 1] >= s));
      }),
    );
  });
});
