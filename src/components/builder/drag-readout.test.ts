import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatMm, readoutPlacement, readoutText } from "./drag-readout.ts";

// #482: the badge above a finger dragging a part.

describe("readoutText", () => {
  it("shows X and Z with a true minus sign", () => {
    assert.equal(readoutText(125, -40), "X 125 mm · Z −40 mm");
  });

  it("keeps a fine-grid decimal, and never shows minus zero", () => {
    assert.equal(formatMm(2.5), "2.5");
    assert.equal(formatMm(-0.04), "0");
    assert.equal(formatMm(-7.5), "−7.5");
  });
});

describe("readoutPlacement", () => {
  const viewport = { width: 390, height: 664 };
  const badge = { width: 120, height: 30 };

  it("centres the badge on the finger, its foot 64 px above", () => {
    assert.deepEqual(readoutPlacement({ clientX: 200, clientY: 400 }, badge, viewport), { left: 140, top: 306 });
  });

  it("stays 8 px inside every edge", () => {
    assert.deepEqual(readoutPlacement({ clientX: 5, clientY: 20 }, badge, viewport), { left: 8, top: 8 });
    assert.deepEqual(readoutPlacement({ clientX: 385, clientY: 660 }, badge, viewport), { left: 262, top: 566 });
  });
});
