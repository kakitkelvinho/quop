import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { selectMoreHints } from "./group-mode.ts";

// #486: the badge Select mode shows on a touch screen.

describe("selectMoreHints", () => {
  it("names tapping, the hold-and-drag box, and Done", () => {
    assert.deepEqual(selectMoreHints(), [
      ["Tap", "pick"],
      ["Hold, drag", "box"],
      ["Done", "finish"],
    ]);
  });

  it("never calls the selection a group", () => {
    for (const [key, action] of selectMoreHints()) assert.doesNotMatch(`${key} ${action}`, /group/i);
  });
});
