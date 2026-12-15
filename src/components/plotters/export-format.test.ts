import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EXPORT_FORMATS, exportOptions } from "./export-format.ts";

describe("export formats", () => {
  it("offers high quality only for PNG", () => {
    assert.deepEqual(EXPORT_FORMATS.filter((format) => exportOptions(format).highQuality), ["png"]);
  });

  it("offers a white background for every format", () => {
    for (const format of EXPORT_FORMATS) assert.equal(exportOptions(format).whiteBackground, true);
  });
});
