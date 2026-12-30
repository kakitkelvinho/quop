import assert from "node:assert/strict";
import { measureBeam } from "./beam-measurement.ts";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { visibility } from "./groups.ts";
import { traceScene } from "./trace-scene.ts";
import { effectiveBeams } from "./beam-branches.ts";
import { fromYawPitchRollDeg, fromYawDeg, toYawPitchRollDeg } from "./quaternion.ts";
import { DEFAULT_OBJECTIVE_LENGTH_MM, SCENE_VERSION, fieldValue, parseScene, serializeScene, withYaw, type Beam, type BuilderComponent } from "./types.ts";

const lengthMm = (components: BuilderComponent[], beam: Beam) => measureBeam(components, beam).lengthMm;

// ADR 0001: a setup file saved by a release keeps opening, with nothing
// dropped, in every later release. Each fixture is a setup file in the shape
// one schema version saved; see setup-fixtures/README.md before touching them.

const FIXTURES = [
  "setup-v1.json",
  "setup-v2.json",
  "setup-v3.json",
  "setup-v4.json",
  "setup-v5.json",
  "setup-v6.json",
  "setup-v7.json",
  "setup-v8.json",
  "setup-v9.json",
  "setup-v10.json",
  "setup-v11.json",
  "setup-v12.json",
  "setup-v13.json",
  "setup-v14.json",
  "setup-v15.json",
  "setup-v16.json",
  "setup-v17.json",
  "setup-v18.json",
  "setup-v19.json",
  "setup-v20.json",
  "setup-v21.json",
  "setup-v22.json",
  "setup-v23.json",
  "setup-v24.json",
  "setup-v25.json",
  "setup-v26.json",
  "setup-v27.json",
  "setup-v28.json",
  "setup-v29.json",
  "setup-v30.json",
  "setup-v31.json",
  "setup-v32.json",
  "setup-v33.json",
];

/** Older files name beam cubes these ways; they open as beam cubes. */
const LEGACY_NAMES: Record<string, string> = {
  beamsplitter: "beam-splitter",
  "pbs-cube": "beam-splitter",
};

type SavedSetup = {
  components: { id: string; type: string }[];
  beams: { id: string; path: string[] }[];
  connections?: object[];
  frames?: object[];
};

function readSaved(name: string): SavedSetup {
  return JSON.parse(readFileSync(new URL(`./setup-fixtures/${name}`, import.meta.url), "utf8"));
}

describe("setup-v17.json, the first version with quaternion orientation", () => {
  it("keeps a pitched component and saves stable canonical bytes", () => {
    const setup = open("setup-v17.json");
    const pitched = setup.components.find(({ id }) => id === "rf");
    assert.ok(pitched);
    assert.notEqual(pitched.orientation[0], 0);
    const first = serializeScene(setup);
    const reopened = parseScene(JSON.parse(first));
    assert.ok(reopened);
    assert.equal(serializeScene(reopened), first);
    assert.ok(reopened.components.every(({ orientation }) => orientation[3] >= 0));
  });

  it("reads old rotation and plain yaw as the same vertical turn", () => {
    const base = { id: "box", type: "block", position: [0, 15, 0] };
    const previous = parseScene({ version: 16, components: [{ ...base, rotation: 90 }] });
    const current = parseScene({ version: 17, components: [{ ...base, yaw: 90 }] });
    assert.deepEqual(previous?.components[0].orientation, fromYawDeg(90));
    assert.deepEqual(current?.components[0].orientation, fromYawDeg(90));
    assert.ok(!serializeScene(previous!).includes('"rotation"'));
  });

  it("turns yaw without losing a component's pitch and roll", () => {
    const component = open("setup-v17.json").components.find(({ id }) => id === "rf")!;
    const saved = toYawPitchRollDeg(component.orientation);
    assert.ok(Math.abs(saved.pitchDeg) > 1 && Math.abs(saved.rollDeg) > 1);
    const turned = withYaw(component, 120);
    const angles = toYawPitchRollDeg(turned.orientation);
    assert.ok(Math.abs(angles.yawDeg - 120) < 1e-9);
    assert.ok(Math.abs(angles.pitchDeg - saved.pitchDeg) < 1e-9);
    assert.ok(Math.abs(angles.rollDeg - saved.rollDeg) < 1e-9);
    const inverted = { ...turned, orientation: fromYawPitchRollDeg({ yawDeg: 120, pitchDeg: 20, rollDeg: 10 }).map((v) => -v) as BuilderComponent["orientation"] };
    assert.ok(JSON.parse(serializeScene({ ...open("setup-v17.json"), components: [inverted] })).components[0].orientation[3] >= 0);
  });
});

describe("setup-v26.json, the first version with a laser's Gaussian beam", () => {
  it("keeps the beam's waist, wavelength, M² and waist position", () => {
    const laser = open("setup-v26.json").components.find(({ type }) => type === "laser-source");
    assert.deepEqual(
      [laser?.beamWaistMm, laser?.beamWavelengthNm, laser?.beamM2, laser?.beamWaistOffsetMm],
      [1.2, 1030, 1.3, -80],
    );
  });

  it("gives every older laser a 0.5 mm waist at its output face, at 780 nm and M² 1", () => {
    for (let version = 1; version <= 25; version++) {
      const laser = open(`setup-v${version}.json`).components.find(({ type }) => type === "laser-source");
      assert.ok(laser, `v${version} has a laser`);
      assert.deepEqual(
        [fieldValue(laser, "beamWaistMm"), fieldValue(laser, "beamWavelengthNm"), fieldValue(laser, "beamM2"), fieldValue(laser, "beamWaistOffsetMm")],
        [0.5, 780, 1, 0],
        `v${version}`,
      );
    }
  });
});

describe("setup-v27.json, the first version with the one-part Periscope", () => {
  it("keeps the Periscope as one part with its rise, turn and aim", () => {
    const periscope = open("setup-v27.json").components.find(({ id }) => id === "periscope");
    assert.deepEqual(
      [periscope?.type, periscope?.riseMm, periscope?.turnDeg, periscope?.aim, periscope?.label],
      ["periscope", 100, 90, "pd-high", "RS99"],
    );
  });

  it("is not touched by the version-18 migration that turned the old periscope into Mirrors", () => {
    const saved = readSaved("setup-v27.json");
    const opened = open("setup-v27.json");
    const kinds = (components: { type: string }[], type: string) => components.filter((part) => part.type === type).length;
    assert.equal(kinds(opened.components, "periscope"), 1);
    assert.equal(kinds(opened.components, "mirror-mount"), kinds(saved.components, "mirror-mount"));
  });

  it("drops a `periscope` from a version-19 to 26 file, as those versions did", () => {
    const saved = readSaved("setup-v27.json");
    for (const version of [19, 26]) {
      const setup = parseScene({ ...saved, version });
      assert.ok(setup, `v${version} opens`);
      assert.equal(setup.components.some(({ type }) => type === "periscope"), false, `v${version}`);
      assert.equal(setup.components.length, saved.components.length - 1, `v${version}`);
    }
  });
});

describe("setup-v28.json, the first version with the Monitor", () => {
  it("keeps every Monitor with its place and label", () => {
    const monitors = open("setup-v28.json").components.filter(({ type }) => type === "monitor");
    assert.deepEqual(monitors.map(({ id, position, label }) => [id, position, label]), [
      ["monitor-level", [50, 100, 0], "Monitor 1"],
      ["monitor-rising", [100, 150, 0], undefined],
      ["monitor-dark", [400, 100, 800], undefined],
    ]);
  });

  it("drops a `monitor` from a file before version 28, which never held one", () => {
    const saved = readSaved("setup-v28.json");
    const setup = parseScene({ ...saved, version: 27 });
    assert.ok(setup);
    assert.equal(setup.components.some(({ type }) => type === "monitor"), false);
    assert.equal(setup.components.length, saved.components.length - 3);
  });
});

describe("setup-v29.json, the first version with a laser's on/off and power", () => {
  it("keeps one laser's power and the other laser off", () => {
    const lasers = open("setup-v29.json").components.filter(({ type }) => type === "laser-source");
    assert.deepEqual(lasers.map(({ id, on, powerMw }) => [id, on, powerMw]), [
      ["laser", undefined, 35],
      ["laser-high", false, undefined],
    ]);
  });

  it("opens every laser on, with no power, from a file before version 29", () => {
    const setup = parseScene({ ...readSaved("setup-v29.json"), version: 28 });
    assert.ok(setup);
    const lasers = setup.components.filter(({ type }) => type === "laser-source");
    assert.deepEqual(lasers.map(({ on, powerMw }) => [on, powerMw]), [[undefined, undefined], [undefined, undefined]]);
  });

  it("saves an off laser as `on: false`, and an on laser with no `on`", () => {
    const saved = JSON.parse(serializeScene(open("setup-v29.json"))) as { components: Record<string, unknown>[] };
    const [on, off] = saved.components.filter(({ type }) => type === "laser-source");
    assert.equal("on" in on, false);
    assert.equal(off.on, false);
  });
});

describe("setup-v30.json, the first version with a Beam size", () => {
  it("keeps the Setup's Beam size", () => {
    assert.equal(open("setup-v30.json").beamSize, 8);
  });

  it("ignores a Beam size in a file before version 30, and holds one to its range", () => {
    const saved = readSaved("setup-v30.json");
    assert.equal(parseScene({ ...saved, version: 29 })?.beamSize, undefined);
    assert.equal(parseScene({ ...saved, beamSize: 400 })?.beamSize, 20);
    assert.equal(parseScene({ ...saved, beamSize: 4 })?.beamSize, undefined);
  });
});

describe("setup-v31.json, the first version with the D mirror", () => {
  it("keeps the D mirror's aim, fold and straight edge, and light goes to both detectors", () => {
    const setup = open("setup-v31.json");
    const mirror = setup.components.find(({ id }) => id === "pickoff");
    assert.deepEqual([mirror?.type, mirror?.aim, mirror?.fold, mirror?.edgeSide], ["d-mirror", "pd-pick", -1, -1]);
    const ends = traceScene(setup).trees.map(({ laserId, segments }) => [laserId, segments.at(-1)?.toId]);
    assert.deepEqual(ends.filter(([id]) => id === "laser-pick" || id === "laser-by"), [["laser-pick", "pd-pick"], ["laser-by", "pd-by"]]);
  });

  it("drops a `d-mirror` from a file before version 31, which never held one", () => {
    const saved = readSaved("setup-v31.json");
    const setup = parseScene({ ...saved, version: 30 });
    assert.ok(setup);
    assert.equal(setup.components.length, saved.components.length - 1);
  });
});

describe("setup-v32.json, the first version with the quarter-wave plate, dichroic mirror and nonlinear crystal", () => {
  it("keeps their settings, and each wavelength reaches its own detector", () => {
    const setup = open("setup-v32.json");
    const byId = new Map(setup.components.map((component) => [component.id, component]));
    assert.deepEqual([byId.get("doubler")?.doublingEfficiency, byId.get("doubler")?.doubledColor], [0.3, "#22c55e"]);
    assert.deepEqual([byId.get("parter")?.dichroicCutoffNm, byId.get("parter")?.dichroicPasses, byId.get("parter")?.aim], [800, "longer", "pd-green"]);
    assert.deepEqual(setup.beams.find(({ id }) => id === "green")?.harmonic, 2);
    const trace = traceScene(setup);
    const ends = trace.trees.find(({ laserId }) => laserId === "laser-ir")!.segments.filter(({ toId }) => toId?.startsWith("pd-"));
    assert.deepEqual(ends.map(({ toId, harmonic }) => [toId, harmonic]).sort(), [["pd-green", 2], ["pd-ir", undefined]]);
    assert.ok(trace.matchedDrawnBeamIds.includes("green") && trace.matchedDrawnBeamIds.includes("infrared"));
  });

  it("drops all three from a file before version 32, and a Beam's `harmonic`", () => {
    const saved = readSaved("setup-v32.json");
    const setup = parseScene({ ...saved, version: 31 });
    assert.ok(setup);
    assert.equal(setup.components.length, saved.components.length - 3);
    assert.ok(setup.beams.every((beam) => beam.harmonic === undefined));
  });
});

function open(name: string) {
  const setup = parseScene(readSaved(name));
  assert.ok(setup, `${name} should open`);
  return setup;
}

for (const name of FIXTURES) {
  describe(name, () => {
    const saved = readSaved(name);

    it("opens with every component it was saved with", () => {
      assert.deepEqual(
        open(name).components.map(({ id, type }) => ({ id, type })),
        saved.components.map(({ id, type }) => ({ id, type: LEGACY_NAMES[type] ?? type })),
      );
    });

    it("opens with every beam and its full path", () => {
      assert.deepEqual(
        open(name).beams.map(({ id, path }) => ({ id, path })),
        saved.beams.map(({ id, path }) => ({ id, path })),
      );
    });

    it("keeps each former Beam's colour on its branch", () => {
      assert.deepEqual(
        effectiveBeams(open(name).beams).map(({ color }) => color),
        (saved.beams as Array<SavedSetup["beams"][number] & { color: string }>).map(({ color }) => color),
      );
    });

    it("opens with every connection it was saved with, or none before v3", () => {
      assert.deepEqual(open(name).connections, saved.connections ?? []);
    });

    it("keeps a trapped particle in its trap", () => {
      if (saved.components.some(({ id }) => id === "ion")) {
        assert.equal(open(name).components.find(({ id }) => id === "ion")?.host, "trap");
      }
    });

    it("gives the same setup when saved and opened again", () => {
      const setup = open(name);
      assert.deepEqual(parseScene(JSON.parse(serializeScene(setup))), setup);
    });
  });
}

describe("setup-v2.json, the first version with heights", () => {
  it("keeps each component at the height it was saved at", () => {
    assert.equal(open("setup-v2.json").components.find(({ id }) => id === "cam")?.position[1], 125);
  });
});

describe("setup-v15.json, the first version with a standalone translation stage", () => {
  it("keeps the mounted optic and its stage through a save", () => {
    const setup = open("setup-v15.json");
    const stage = setup.components.find(({ id }) => id === "stage-pickoff");
    const lens = setup.components.find(({ id }) => id === "pickoff");
    assert.ok(stage);
    assert.ok(lens);
    assert.equal(stage.type, "translation-stage");
    assert.equal(stage.position[1], 0);
    assert.equal(lens.mountStage, stage.id);
    assert.deepEqual([lens.position[0], lens.position[2]], [stage.position[0], stage.position[2]]);
    assert.deepEqual(parseScene(JSON.parse(serializeScene(setup))), setup);
  });
});

describe("setup-v16.json, the first version with selectable stage axes", () => {
  it("keeps the chosen axes and mount through a save", () => {
    const setup = open("setup-v16.json");
    const stage = setup.components.find(({ id }) => id === "stage-pickoff");
    assert.equal(stage?.stageAxes, "xyz");
    assert.equal(setup.components.find(({ id }) => id === "pickoff")?.mountStage, stage?.id);
    assert.deepEqual(parseScene(JSON.parse(serializeScene(setup))), setup);
    assert.equal(open("setup-v15.json").components.find(({ id }) => id === "stage-pickoff")?.stageAxes, undefined);
  });
});

describe("setup-v3.json, the first version with connections", () => {
  it("opens each fibre and cable with its ends, length and index, and older setups with none", () => {
    assert.deepEqual(
      open("setup-v3.json").connections.map(({ id, kind, from, to, lengthM }) => [id, kind, from, to, lengthM]),
      [
        ["fib-a", "fiber", "fiber", "pd", 2],
        ["coax-a", "cable", "pd", "tagger", undefined],
        ["coax-cam", "cable", "cam", "tagger", 1.5],
        ["fib-spare", "fiber", "fiber", "spec", undefined],
      ],
    );
    assert.equal(open("setup-v3.json").connections[0].refractiveIndex, 1.47);
    assert.equal(open("setup-v3.json").connections[2].velocityFactor, 0.7);
    assert.deepEqual(open("setup-v1.json").connections, []);
    assert.deepEqual(open("setup-v2.json").connections, []);
  });
});

describe("setup-v3.json, a laser with a built-in path", () => {
  it("opens with the path and counts it in its beam: 4000 mm inside plus 394 mm on the table from its opening", () => {
    const setup = open("setup-v3.json");
    assert.equal(setup.components.find(({ id }) => id === "laser-folded")?.internalPathMm, 4000);
    assert.equal(lengthMm(setup.components, setup.beams.find(({ id }) => id === "folded")!), 4394);
  });

  it("is on no laser in older setups", () => {
    for (const name of ["setup-v1.json", "setup-v2.json"]) {
      const lasers = open(name).components.filter(({ type }) => type === "laser-source");
      assert.ok(lasers.length > 0);
      assert.deepEqual(lasers.map(({ internalPathMm }) => internalPathMm), lasers.map(() => undefined));
    }
  });
});

describe("setup-v4.json, the first version with hidden beams", () => {
  it("opens the reference arm hidden and every other beam shown", () => {
    assert.deepEqual(
      open("setup-v4.json").beams.map(({ id, hidden }) => [id, hidden]),
      [
        ["probe", undefined],
        ["imaging", undefined],
        ["lock", undefined],
        ["leak", undefined],
        ["folded", undefined],
        ["reference", true],
      ],
    );
  });

  it("keeps the arm hidden after being saved and opened again", () => {
    const again = parseScene(JSON.parse(serializeScene(open("setup-v4.json"))));
    assert.equal(again?.beams.find(({ id }) => id === "reference")?.hidden, true);
    assert.equal(again?.beams.filter(({ hidden }) => hidden).length, 1);
  });

  it("opens every older setup with every beam shown", () => {
    for (const name of ["setup-v1.json", "setup-v2.json", "setup-v3.json"]) {
      assert.deepEqual(
        open(name).beams.filter((beam) => "hidden" in beam),
        [],
        name,
      );
    }
  });
});

// v5's and v6's frames were saved as a centre and a size; they open as these corners
const BREADBOARD = [
  [-450, -300],
  [450, -300],
  [450, 300],
  [-450, 300],
];
const ENCLOSURE = [
  [-850, 375],
  [-550, 375],
  [-550, 625],
  [-850, 625],
];
const LOCK_AREA = [
  [-450, -587.5],
  [100, -587.5],
  [100, -212.5],
  [-450, -212.5],
];

describe("setup-v5.json, the first version with frames", () => {
  it("opens both frames with their size, colour, label and place, the second hidden", () => {
    assert.deepEqual(open("setup-v5.json").frames, [
      { id: "breadboard", corners: BREADBOARD, color: "#0891b2", label: "Main breadboard" },
      { id: "enclosure", corners: ENCLOSURE, color: "#ea580c", label: "Laser enclosure", hidden: true },
    ]);
  });

  it("keeps both frames, and the hidden one hidden, after being saved and opened again", () => {
    const again = parseScene(JSON.parse(serializeScene(open("setup-v5.json"))));
    assert.deepEqual(again?.frames, open("setup-v5.json").frames);
  });

  it("is v4's setup in every other way: its parts, and the reference arm still hidden", () => {
    assert.deepEqual(open("setup-v5.json").components, open("setup-v4.json").components);
    assert.equal(open("setup-v5.json").beams.find(({ id }) => id === "reference")?.hidden, true);
  });

  it("opens every older setup with no frames", () => {
    for (const name of ["setup-v1.json", "setup-v2.json", "setup-v3.json", "setup-v4.json"]) {
      assert.deepEqual(open(name).frames, [], name);
    }
  });
});

describe("setup-v6.json, the first version with unfilled frames", () => {
  it("opens the lock-optics frame as its outline alone, and the other two filled", () => {
    assert.deepEqual(
      open("setup-v6.json").frames.map(({ id, fill }) => [id, fill]),
      [
        ["breadboard", undefined],
        ["enclosure", undefined],
        ["lock-area", false],
      ],
    );
  });

  it("keeps it unfilled after being saved and opened again", () => {
    const again = parseScene(JSON.parse(serializeScene(open("setup-v6.json"))));
    assert.deepEqual(again?.frames, open("setup-v6.json").frames);
  });

  it("is v5's setup in every other way: its parts, beams, connections and first two frames", () => {
    const [v5, v6] = [open("setup-v5.json"), open("setup-v6.json")];
    assert.deepEqual([v6.components, v6.beams, v6.connections], [v5.components, v5.beams, v5.connections]);
    assert.deepEqual(v6.frames.slice(0, 2), v5.frames);
  });

  it("opens every older setup with every frame filled", () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v6.json"))) {
      assert.deepEqual(
        open(name).frames.filter((frame) => "fill" in frame),
        [],
        name,
      );
    }
  });
});

describe("setup-v7.json, the first version with frames saved as corners", () => {
  it("opens v6's three frames as the same rectangles, and the L with its six corners", () => {
    assert.deepEqual(
      open("setup-v7.json").frames.map(({ id, corners }) => [id, corners]),
      [
        ["breadboard", BREADBOARD],
        ["enclosure", ENCLOSURE],
        ["lock-area", LOCK_AREA],
        [
          "imaging-area",
          [
            [-200, 100],
            [0, 100],
            [0, 650],
            [600, 650],
            [600, 800],
            [-200, 800],
          ],
        ],
      ],
    );
  });

  it("is v6's setup in every other way: its parts, beams, connections and first three frames", () => {
    const [v6, v7] = [open("setup-v6.json"), open("setup-v7.json")];
    assert.deepEqual([v7.components, v7.beams, v7.connections], [v6.components, v6.beams, v6.connections]);
    assert.deepEqual(v7.frames.slice(0, 3), v6.frames);
  });

  it("is saved exactly as it was written", () => {
    assert.deepEqual(JSON.parse(serializeScene(open("setup-v7.json"))).frames, readSaved("setup-v7.json").frames);
  });

  it("opens every older setup's frames as rectangles of four corners, with no centre or size left", () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v7.json"))) {
      for (const frame of open(name).frames) {
        assert.equal(frame.corners.length, 4, `${name} ${frame.id}`);
        assert.deepEqual(Object.keys(frame).filter((key) => ["position", "width", "depth"].includes(key)), []);
      }
    }
  });
});

describe("setup-v8.json, the first version with an objective length", () => {
  const objective = (name: string) => open(name).components.find(({ id }) => id === "obj");

  it("opens the objective 80 mm long", () => {
    assert.equal(objective("setup-v8.json")?.objectiveLength, 80);
  });

  it("keeps the length after being saved and opened again", () => {
    const setup = open("setup-v8.json");
    assert.equal(
      parseScene(JSON.parse(serializeScene(setup)))?.components.find(({ id }) => id === "obj")?.objectiveLength,
      80,
    );
  });

  it("is v7's setup in every other way", () => {
    const [v7, v8] = [open("setup-v7.json"), open("setup-v8.json")];
    const v7WithLength = v7.components.map((c) => (c.id === "obj" ? { ...c, objectiveLength: 80 } : c));
    assert.deepEqual([v8.components, v8.beams, v8.connections, v8.frames], [v7WithLength, v7.beams, v7.connections, v7.frames]);
  });

  it(`opens every older setup's objective at the default ${DEFAULT_OBJECTIVE_LENGTH_MM} mm`, () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v8.json"))) {
      const obj = objective(name);
      if (obj) assert.equal(obj.objectiveLength, undefined, name);
    }
  });
});

describe("setup-v9.json, the first version with a frame's fill opacity", () => {
  const solid = (name: string) => open(name).frames.find(({ id }) => id === "frame-solid");

  it("opens the solid frame fully opaque, and keeps it through a save", () => {
    assert.equal(solid("setup-v9.json")?.fillOpacity, 1);
    const again = parseScene(JSON.parse(serializeScene(open("setup-v9.json"))));
    assert.equal(again?.frames.find(({ id }) => id === "frame-solid")?.fillOpacity, 1);
  });

  it("is v8's setup plus that frame", () => {
    const [v8, v9] = [open("setup-v8.json"), open("setup-v9.json")];
    assert.deepEqual([v9.components, v9.beams, v9.connections], [v8.components, v8.beams, v8.connections]);
    assert.deepEqual(v9.frames.slice(0, -1), v8.frames);
  });

  it("opens every older setup's frames at the faint default", () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v9.json"))) {
      for (const frame of open(name).frames) assert.equal(frame.fillOpacity, undefined, `${name} ${frame.id}`);
    }
  });
});

describe("setup-v10.json, the first version to place a part by its port", () => {
  it("opens exactly as v9's setup does, which was saved by centres", () => {
    assert.deepEqual(open("setup-v10.json"), open("setup-v9.json"));
  });

  it("saves the laser at its opening, ahead of where v9 saved its centre", () => {
    const laserAt = (name: string) =>
      (readSaved(name).components.find(({ type }) => type === "laser-source") as { position?: number[] } | undefined)?.position;
    const [before, after] = [laserAt("setup-v9.json"), laserAt("setup-v10.json")];
    assert.notDeepEqual(after, before);
  });
});

describe("setup-v11.json, the first version with labelScale", () => {
  it("opens with its labels at 150 %, and keeps that through a save", () => {
    assert.equal(open("setup-v11.json").labelScale, 1.5);
    assert.equal(parseScene(JSON.parse(serializeScene(open("setup-v11.json"))))?.labelScale, 1.5);
  });

  it("is v10's setup plus that label size", () => {
    const { labelScale, ...rest } = open("setup-v11.json");
    assert.equal(labelScale, 1.5);
    assert.deepEqual(rest, open("setup-v10.json"));
  });

  it("opens every older setup at the standard size", () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v11.json"))) {
      assert.equal(open(name).labelScale, undefined, name);
    }
  });

  it("holds a label size to 50–200 %, and saves the standard size as nothing", () => {
    const at = (labelScale: unknown) => parseScene({ ...readSaved("setup-v11.json"), labelScale })?.labelScale;
    assert.equal(at(5), 2);
    assert.equal(at(0.1), 0.5);
    assert.equal(at("big"), undefined);
    assert.equal(at(1), undefined);
    assert.ok(!serializeScene(parseScene({ ...readSaved("setup-v11.json"), labelScale: 1 })!).includes("labelScale"));
  });
});

describe("setup-v12.json, the first version with groups", () => {
  it("migrates every component to quaternion orientation", () => {
    const saved = JSON.parse(serializeScene(open("setup-v12.json")));
    assert.equal(saved.version, SCENE_VERSION);
    assert.ok(saved.components.every((component: Record<string, unknown>) => Array.isArray(component.orientation) && !("rotation" in component)));
  });

  it("is v11's setup plus two groups sharing a mirror and a hidden one", () => {
    const { groups, ...rest } = open("setup-v12.json");
    assert.deepEqual({ ...rest, groups: [] }, open("setup-v11.json"));
    assert.deepEqual(groups.map(({ id, hidden }) => ({ id, hidden })), [
      { id: "probe-exp", hidden: undefined },
      { id: "imaging-exp", hidden: undefined },
      { id: "lock-exp", hidden: true },
    ]);
    assert.ok(groups[0].members.includes("m1") && groups[1].members.includes("m1"));
  });

  it("hides the hidden group's members and keeps every path length", () => {
    const setup = open("setup-v12.json");
    const shown = visibility(setup).components;
    assert.ok(!shown.has("cavity") && !shown.has("spec"));
    assert.ok(shown.has("m1") && shown.has("laser"));
    const all = open("setup-v11.json");
    for (const [index, beam] of setup.beams.entries()) {
      assert.equal(lengthMm(setup.components, beam), lengthMm(all.components, all.beams[index]));
    }
  });

  it("opens every older setup with no groups", () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v12.json"))) {
      assert.deepEqual(open(name).groups, [], name);
    }
  });
});

describe("setup-v13.json, the first version with a sample's stage style", () => {
  const sampleOf = (setup: ReturnType<typeof open> | null) => setup?.components.find(({ id }) => id === "sample");
  const withSample = (fields: Record<string, unknown>, version = 13) => {
    const saved = readSaved("setup-v13.json") as unknown as { components: Record<string, unknown>[] };
    const components = saved.components.map((component) => {
      if (component.id !== "sample") return component;
      const rest = { ...component };
      delete rest.sampleStage;
      delete rest.sampleStageLeft;
      return { ...rest, ...fields };
    });
    return parseScene({ ...saved, version, components });
  };

  it("keeps the stage style through migration and save", () => {
    const reopened = parseScene(JSON.parse(serializeScene(open("setup-v13.json"))));
    assert.equal(sampleOf(reopened)?.sampleStage, "side");
    assert.equal(sampleOf(reopened)?.sampleStageLeft, true);
  });

  it("is v12's setup with the sample on a side stage, on its left, and the objective's stage coloured", () => {
    const setup = open("setup-v13.json");
    const sample = sampleOf(setup);
    assert.equal(sample?.sampleStage, "side");
    assert.equal(sample?.sampleStageLeft, true);
    assert.equal(sample?.stageColor, undefined);
    assert.equal(setup.components.find(({ id }) => id === "obj")?.stageColor, "#8a6d3b");
    const components = setup.components.map((component) => {
      const rest = { ...component };
      delete rest.sampleStage;
      delete rest.sampleStageLeft;
      delete rest.stageColor;
      return rest;
    });
    assert.deepEqual({ ...setup, components }, open("setup-v12.json"));
  });

  it("keeps a stage colour through a save, only on a part with a stage, and saves none when unset", () => {
    const coloured = withSample({ sampleStage: "side", stageColor: "#336699" });
    assert.equal(sampleOf(coloured)?.stageColor, "#336699");
    assert.equal(sampleOf(parseScene(JSON.parse(serializeScene(coloured!))))?.stageColor, "#336699");
    assert.equal(sampleOf(withSample({ stageColor: "not a colour" }))?.stageColor, undefined);
    assert.equal(sampleOf(withSample({ stageColor: "#336699" }, 12))?.stageColor, undefined);
    const saved = readSaved("setup-v13.json") as unknown as { components: Record<string, unknown>[] };
    const onMirror = parseScene({
      ...saved,
      components: saved.components.map((component) =>
        component.id === "m1" ? { ...component, stageColor: "#336699" } : component,
      ),
    });
    assert.equal(onMirror?.components.find(({ id }) => id === "m1")?.stageColor, undefined);
    assert.ok(!serializeScene(withSample({})!).includes('"stageColor": "#336699"'));
    assert.equal(
      (serializeScene(withSample({})!).match(/"stageColor"/g) ?? []).length,
      1,
      "only the objective's, which the fixture sets",
    );
  });

  it("opens each stage style, and keeps the side only on a side stage", () => {
    assert.equal(sampleOf(withSample({}))?.sampleStage, undefined);
    assert.deepEqual(
      { ...sampleOf(withSample({ sampleStage: "side" })) },
      { ...sampleOf(withSample({})), sampleStage: "side" },
    );
    assert.equal(sampleOf(withSample({ sampleStage: "none" }))?.sampleStage, "none");
    assert.equal(sampleOf(withSample({ sampleStage: "none", sampleStageLeft: true }))?.sampleStageLeft, undefined);
    assert.equal(sampleOf(withSample({ sampleStage: "sideways" }))?.sampleStage, undefined);
  });

  it("opens a sample saved by the first v13 builds as stageHidden: true floating", () => {
    const sample = sampleOf(withSample({ stageHidden: true }));
    assert.equal(sample?.sampleStage, "none");
    assert.ok(!("stageHidden" in (sample ?? {})));
    const saved = JSON.parse(serializeScene(withSample({ stageHidden: true })!));
    assert.equal(saved.components.find(({ id }: { id: string }) => id === "sample").sampleStage, "none");
  });

  it("opens every older setup with every sample on the stage below it, even one saved with the fields", () => {
    for (const name of FIXTURES.slice(0, FIXTURES.indexOf("setup-v13.json"))) {
      assert.ok(open(name).components.every(({ sampleStage }) => sampleStage === undefined), name);
    }
    assert.equal(sampleOf(withSample({ sampleStage: "side" }, 12))?.sampleStage, undefined);
    assert.equal(sampleOf(withSample({ stageHidden: true }, 12))?.sampleStage, undefined);
  });
});
