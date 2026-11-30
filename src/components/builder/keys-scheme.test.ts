import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveKeyScheme } from "./keys-scheme.ts";

describe("key scheme", () => {
  it("is the default keys unless asked", () => {
    assert.equal(resolveKeyScheme(""), "default");
    assert.equal(resolveKeyScheme("?keys=emacs"), "default");
  });
  it("?keys=vim turns Vim on, and a stored choice keeps it on", () => {
    assert.equal(resolveKeyScheme("?keys=vim"), "vim");
    assert.equal(resolveKeyScheme("", "vim"), "vim");
  });
  it("?keys=default beats a stored Vim", () => {
    assert.equal(resolveKeyScheme("?keys=default", "vim"), "default");
  });
});
