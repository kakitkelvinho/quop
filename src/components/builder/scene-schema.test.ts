import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { CURRENT_SCHEMA_VERSION, migrateSceneSchema } from "./scene-schema.ts";
import { checkSceneText } from "./scene-text.ts";
import { parseScene, serializeScene } from "./types.ts";

const legacyText = readFileSync(new URL("./setup-fixtures/setup-v25.json", import.meta.url), "utf8");

describe("setup schema versions", () => {
  it("exports version 1 and reimports the whole setup unchanged", () => {
    const original = parseScene(JSON.parse(legacyText));
    assert.ok(original);
    for (const minified of [false, true]) {
      const text = serializeScene(original, { minified });
      assert.equal(JSON.parse(text).schemaVersion, CURRENT_SCHEMA_VERSION);
      const opened = checkSceneText(text);
      assert.ok(opened.ok);
      assert.deepEqual(opened.scene, original);
      assert.equal(opened.skipped, 0);
      assert.equal(serializeScene(opened.scene, { minified }), text);
    }
  });

  it("imports a pre-change file as schema version 1", () => {
    const legacy = JSON.parse(legacyText);
    assert.equal(legacy.schemaVersion, undefined);
    const opened = checkSceneText(legacyText);
    const versioned = checkSceneText(JSON.stringify({ ...legacy, schemaVersion: 1 }));
    assert.ok(opened.ok);
    assert.ok(versioned.ok);
    assert.equal(opened.skipped, 0);
    assert.deepEqual(opened.scene, versioned.scene);
    assert.deepEqual(migrateSceneSchema(legacy), { ok: true, scene: { ...legacy, schemaVersion: 1 } });
    assert.equal(legacy.schemaVersion, undefined);
  });

  it("rejects a newer schema with a clear error and no setup to load", () => {
    const newer = { ...JSON.parse(legacyText), schemaVersion: CURRENT_SCHEMA_VERSION + 1 };
    const opened = checkSceneText(JSON.stringify(newer));
    assert.equal(opened.ok, false);
    if (!opened.ok) assert.match(opened.error, /made with a newer version of quop/);
    assert.equal(parseScene(newer), null);
  });

  it("rejects invalid explicit schema versions", () => {
    for (const schemaVersion of [null, "1", 0, -1, 1.5]) {
      const opened = checkSceneText(JSON.stringify({ ...JSON.parse(legacyText), schemaVersion }));
      assert.equal(opened.ok, false);
      if (!opened.ok) assert.match(opened.error, /invalid "schemaVersion"/);
    }
  });
});
