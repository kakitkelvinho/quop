import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { groupModeHints, selectMoreHints } from "./group-mode.ts";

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

describe("groupModeHints", () => {
  it("names no key on a touch screen, but the slot that groups", () => {
    assert.deepEqual(groupModeHints(1, false).at(-1), ["Groups", "stop"]);
    assert.deepEqual(groupModeHints(3, false).at(-1), ["Groups", "group 3"]);
    for (const [key] of groupModeHints(3, false)) assert.doesNotMatch(key, /Enter|Esc|Click/);
  });
});
