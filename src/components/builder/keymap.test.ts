import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { COUNT_MAX, createMatcher, SEQUENCE_TIMEOUT_MS, VIM_BINDINGS, type Action, type Match } from "./keymap.ts";

const key = (name: string, mods: { ctrl?: boolean; atMs?: number } = {}) => ({
  key: name,
  ctrlKey: !!mods.ctrl,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  timeStamp: mods.atMs ?? 0,
});
const action = (a: Action, count = 1): Match => ({ kind: "action", action: a, count });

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
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("d"));
    assert.deepEqual(m.press(key("d", { atMs: SEQUENCE_TIMEOUT_MS + 1 })), { kind: "pending" }); // a fresh first d, not dd
  });

  it("holding Shift or Ctrl between the keys of a sequence doesn't break it", () => {
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("y"));
    assert.deepEqual(m.press(key("Shift")), { kind: "pending" });
    assert.deepEqual(m.press(key("y")), action("copy"));
    assert.deepEqual(m.press(key("Control")), { kind: "none" });
  });

  it("hjkl nudge a step, and a capital a fine step", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("h")), action("nudge-left"));
    assert.deepEqual(m.press(key("J")), action("fine-down"));
    assert.deepEqual(m.press(key("k")), action("nudge-up"));
    assert.deepEqual(m.press(key("L")), action("fine-right"));
  });

  it("V selects all and gg fits the view", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("V")), action("select-all"));
    assert.deepEqual(m.press(key("g")), { kind: "pending" });
    assert.deepEqual(m.press(key("g")), action("fit"));
  });

  it("a number before a key is its count, and is spent by it", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("3")), { kind: "pending" });
    assert.deepEqual(m.press(key("j")), action("nudge-down", 3));
    assert.deepEqual(m.press(key("j")), action("nudge-down", 1));
    m.press(key("1"));
    m.press(key("2"));
    assert.deepEqual(m.press(key("l")), action("nudge-right", 12));
  });

  it("a 0 alone isn't a count, and a count is capped", () => {
    const m = createMatcher(VIM_BINDINGS);
    assert.deepEqual(m.press(key("0")), { kind: "none" });
    for (const digit of "999") m.press(key(digit));
    assert.deepEqual(m.press(key("h")), action("nudge-left", COUNT_MAX));
  });

  it("a count on a key outside the scheme is dropped, not kept for the next", () => {
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("5"));
    assert.deepEqual(m.press(key("q")), { kind: "none" });
    assert.deepEqual(m.press(key("j")), action("nudge-down"));
  });

  it("reset drops a half-typed sequence", () => {
    const m = createMatcher(VIM_BINDINGS);
    m.press(key("y"));
    m.reset();
    assert.deepEqual(m.press(key("y")), { kind: "pending" });
  });
});
