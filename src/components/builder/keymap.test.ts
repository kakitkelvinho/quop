import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createMatcher, SEQUENCE_TIMEOUT_MS, VIM_BINDINGS, type Match } from "./keymap.ts";

const key = (name: string, mods: { ctrl?: boolean } = {}) => ({
  key: name,
  ctrlKey: !!mods.ctrl,
  metaKey: false,
  altKey: false,
  shiftKey: false,
});
const action = (a: Match extends infer M ? (M extends { action: infer A } ? A : never) : never): Match => ({ kind: "action", action: a });

describe("keymap matcher (vim scheme)", () => {
  it("a single key finishes its binding", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("p")), action("paste"));
    assert.deepEqual(m.press(key("u")), action("undo"));
  });

  it("a modified key is its own key: ctrl+r is redo, plain r is not in the scheme", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("r", { ctrl: true })), action("redo"));
    assert.deepEqual(m.press(key("r")), { kind: "none" });
  });

  it("a sequence is pending until it finishes", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("y")), { kind: "pending" });
    assert.deepEqual(m.press(key("y")), action("copy"));
    assert.deepEqual(m.press(key("d")), { kind: "pending" });
    assert.deepEqual(m.press(key("d")), action("cut"));
  });

  it("a key that breaks a sequence is tried again on its own", () => {
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("y"));
    assert.deepEqual(m.press(key("p")), action("paste"));
    m.press(key("d"));
    assert.deepEqual(m.press(key("y")), { kind: "pending" }); // the y starts yy; the d is dropped
    assert.deepEqual(m.press(key("y")), action("copy"));
  });

  it("a half-typed sequence is forgotten after the timeout", () => {
    let t = 0;
    const m = createMatcher(VIM_BINDINGS, () => t);
    m.press(key("d"));
    t += SEQUENCE_TIMEOUT_MS + 1;
    assert.deepEqual(m.press(key("d")), { kind: "pending" }); // a fresh first d, not dd
  });

  it("holding Shift or Ctrl between the keys of a sequence doesn't break it", () => {
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("y"));
    assert.deepEqual(m.press(key("Shift")), { kind: "pending" });
    assert.deepEqual(m.press(key("y")), action("copy"));
    assert.deepEqual(m.press(key("Control")), { kind: "none" });
  });

  it("reset drops a half-typed sequence", () => {
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("y"));
    m.reset();
    assert.deepEqual(m.press(key("y")), { kind: "pending" });
  });
});
