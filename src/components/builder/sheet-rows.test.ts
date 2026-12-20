import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { wholeRowsHeightPx, type SheetRow } from "./sheet-rows.ts";

const rows: SheetRow[] = [
  { topPx: 0, bottomPx: 44 },
  { topPx: 92, bottomPx: 145 },
  { topPx: 199, bottomPx: 251 },
  { topPx: 260, bottomPx: 312 },
  { topPx: 327, bottomPx: 360 },
];

describe("wholeRowsHeightPx", () => {
  it("leaves a sheet alone when every row fits", () => {
    assert.equal(wholeRowsHeightPx(rows, 400, 12), null);
  });

  it("ends a sheet that would cut a row just under the row above it", () => {
    // a cap of 299 would cut the row at 260–312
    assert.equal(wholeRowsHeightPx(rows, 299, 12), 260);
  });

  it("keeps the room below a row when the next starts further down", () => {
    assert.equal(wholeRowsHeightPx(rows, 190, 12), 157);
  });

  it("skips a foot beside a taller neighbour", () => {
    const sideBySide: SheetRow[] = [{ topPx: 0, bottomPx: 30 }, { topPx: 0, bottomPx: 60 }, { topPx: 70, bottomPx: 120 }];
    assert.equal(wholeRowsHeightPx(sideBySide, 100, 8), 68);
  });

  it("gives up when not even the first row fits", () => {
    assert.equal(wholeRowsHeightPx(rows, 40, 12), null);
  });

  it("never exceeds the cap nor ends inside a row", () => {
    const row = fc.tuple(fc.nat(600), fc.integer({ min: 1, max: 80 })).map(([topPx, heightPx]) => ({ topPx, bottomPx: topPx + heightPx }));
    fc.assert(fc.property(fc.array(row, { minLength: 1, maxLength: 12 }), fc.integer({ min: 1, max: 700 }), fc.nat(20), (list, capPx, padEndPx) => {
      const heightPx = wholeRowsHeightPx(list, capPx, padEndPx);
      if (heightPx === null) return true;
      return heightPx <= capPx && list.every((r) => !(r.topPx < heightPx && r.bottomPx > heightPx));
    }));
  });
});
