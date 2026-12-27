import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PART_GROUPS, partMatches } from "./part-groups.ts";
import { BLOCK_SYMBOLS, COMPONENT_LIBRARY } from "./types.ts";

describe("PART_GROUPS", () => {
  const entries = PART_GROUPS.flatMap((group) => group.entries);

  it("offers every kind of part and every block symbol once", () => {
    assert.deepEqual(entries.filter((entry) => !entry.symbol).map((entry) => entry.type).sort(), COMPONENT_LIBRARY.map((part) => part.type).sort());
    assert.deepEqual(entries.flatMap((entry) => entry.symbol ?? []), [...BLOCK_SYMBOLS]);
  });

  it("finds a part by its name and a symbol by its own", () => {
    const found = (query: string) => entries.filter((entry) => partMatches(entry, query));
    assert.ok(found("lens").some((entry) => entry.type === "lens"));
    assert.ok(found("mixer").some((entry) => entry.symbol === "mixer"));
    assert.deepEqual(found("no such part"), []);
  });
});
