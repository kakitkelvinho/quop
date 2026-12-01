import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { BEAM_COLOURS } from "./beam-colours.ts";

// the spectrum's curves take their colours from CSS, so the page's custom properties must match the scene's
test("thinfilm.css gives the spectrum the beams' colours", () => {
  const css = readFileSync(new URL("../../../app/builder/thinfilm/thinfilm.css", import.meta.url), "utf8");
  for (const [name, colour] of Object.entries(BEAM_COLOURS)) {
    assert.match(css, new RegExp(`--tf-${name}:\\s*${colour};`, "i"), `--tf-${name} should be ${colour}`);
  }
});
