# Setup file fixtures

One setup file per schema version ever released, in the shape that version
saved. `setup-files.test.ts` checks that each still opens with every
component, beam and connection intact: the promise in
`docs/adr/0001-setup-files-stay-compatible.md`.

v1 to v8 are hand-written. v3 is the first with fibre and cable
connections, and carries a laser with a built-in path; v1 and v2 open with
no connections and no built-in paths. v4 is the first with a hidden beam: it
is v3's setup plus a reference arm with `"hidden": true`; v1 to v3 open with
every beam shown. v5 is the first with frames: v4's setup plus a shown frame and a
hidden one; v1 to v4 open with no frames. v6 is the first with an unfilled frame:
v5's setup plus a frame with `"fill": false`; v1 to v5 open with every frame filled.
v7 saves each frame as its `corners` rather than a centre and a size: v6's setup,
its three frames as the same rectangles, plus an L-shaped frame; v1 to v6 open
with each frame as the rectangle of corners it was.
v8 is the first with an objective length: v7's setup with the objective saved
80 mm long; v1 to v7 open with every objective at the default length.
v9 is the first with a frame's fill opacity: v8's setup plus a solid frame,
`"fillOpacity": 1`; v1 to v8 open with every fill at the faint default.
v10 places a part with a port (a laser, a fibre collimator, a detector, an
objective) by that port rather than its body's centre: v9's setup, opened and
saved, so the same drawing; v1 to v9 open with each such part moved to its port.
v11 is the first with a label size: v10's setup plus `"labelScale": 1.5`; v1 to
v10 open with labels at the standard size.
v12 is the first with groups: v11's setup plus two groups that share the mirror
`m1` and a hidden third; v1 to v11 open with no groups.
v13 is the first with a sample's stage style: v12's setup with the sample saved
`"sampleStage": "side", "sampleStageLeft": true`, and the objective's stage
coloured, `"stageColor": "#8a6d3b"`; v1 to v12 open with every sample on the
stage below it and every stage in the theme's colour. The first v13 builds (never released) saved a
floating sample as `"stageHidden": true`, which still opens as `"none"`.
v14 adds optional `symbol` on blocks. Its PDH example has every electronics
symbol, including a larger scope, and leaves `size` out so symbol defaults apply.
v15 adds a standalone translation stage and gives the pickoff cube its
`mountStage` id; v1 to v14 open with no standalone stages or attachments.
v16 lets a standalone stage record `stageAxes`; older stages keep the XY drawing.
v17 replaces a component's yaw `rotation` with a unit quaternion `orientation`;
the mixer is pitched and rolled. Older setups convert yaw about the table vertical.
v18 adds aimed Components: the mirror in its setup aims at the next stop.
`setup-periscope-v18.json` separately records the old linked lower and upper
periscope parts so their migration to two aimed mirrors stays covered.
v19 replaces those linked parts with ordinary mirrors at their own heights;
the lower mirror aims at the upper one, which aims at the old next stop.
v20 links Beams with the same first Component into a saved tree. The return
branch has its own colour and an explicit shown state.
v21 saves each laser's light colour; older lasers keep no saved colour and draw orange.
v22 saves Laser polarization, Mirror S/P phase, and a polarizing Beam cube mode;
it also includes the new Polarizer and Faraday rotator kinds away from the
older traced paths. Earlier Beam cubes remain non-polarizing 50/50.
v23 saves a Laser's head length. The fixture's laser is a short 40 mm head;
older lasers keep no saved length and open at the default 96 mm.
v1 also carries the beam cube names from
before files were versioned (`beamsplitter`, `pbs-cube`), which open as beam cubes.

- **Bumping the schema version?** Add a migration, then save a setup from the
  new version as `setup-vN.json` and add it to `FIXTURES` in the test.
- **Never edit an existing fixture.** It stands for files people already
  hold; if the test fails on one, the parser is what broke.

v24 saves an AOM's diffraction efficiency and the angle between its orders.
Older AOMs keep neither and open at 80 % and 10°.

v25 saves an optional connection `routeOffsetMm`, `[along, across]` in mm
relative to the direction from its first Component to its second. Older
connections retain their automatic route with no offset.

v26 saves a laser's Gaussian beam: `beamWaistMm`, `beamWavelengthNm`, `beamM2` and
`beamWaistOffsetMm`. The fixture's laser has a 1.2 mm waist, 1030 nm, M² 1.3 and
its waist 80 mm inside the laser. Older lasers keep none and open with a 0.5 mm
waist at the output face, 780 nm and M² 1.

v27 adds the one-part `periscope` (ADR 0003) with `riseMm`, `turnDeg`, an `aim`
and a label. The fixture's second laser, at z = −500, rises 100 mm through it and
turns 90° to a photodiode; v26's two stacked Mirrors stay as they were. A file
from versions 19 to 26 never held this kind, and drops one as those versions did.

v28 adds the `monitor`, which has no fields of its own. The fixture has one on
the first laser's level leg, one on its rising leg (facing up) and one where no
light passes. A file from before version 28 never held this kind, and drops one.

v29 adds a laser's `on` and `powerMw`. The fixture's first laser gives 35 mW, and
its second (the one through the Periscope) is off, so none of its light is traced.
Older lasers open on, with no power set.

v30 adds the Setup's `beamSize`, how many times its real radius traced light is
drawn. The fixture draws it ×8. Older files draw at the default, ×4.

v31 adds the `d-mirror` and its `edgeSide`. In the fixture two lasers run 10 mm
apart: the D mirror sends one to a photodiode and the other passes its straight
edge to a second. A file from before version 31 never held this kind, and drops one.

v32 adds the `quarter-waveplate`, the `dichroic-mirror` with its cutoff and passing
side, the `nonlinear-crystal` with its efficiency and colour, and a Beam's `harmonic`.
In the fixture a 1064 nm laser is doubled, and the dichroic mirror sends the 532 nm
light to one photodiode and lets the rest through a quarter-wave plate to another.

v33 adds the Setup's `slides` (ADR 0004). The fixture has two: one framed on a wide
screen with a title and a wrapped text, and one framed on an upright phone with none.
Older files have none.
