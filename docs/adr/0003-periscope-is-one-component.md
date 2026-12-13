# Periscope is one Component

_Status: accepted. Supersedes in part [ADR 0002](0002-beams-are-traced-in-3d.md): its periscope bullet under "Mirrors aim at components"._

ADR 0002 replaced the linked `periscope` and `periscope-top` parts with two ordinary Mirrors, one above the other and aimed at each other. In use that was hard to work with:

- With no aims set, the lower Mirror folds 45° sideways across the table, never up, so the upper Mirror waits for light forever.
- It only works once the lower Mirror is aimed at the upper one, and nothing hints at that.
- Each Mirror pitches about 45°, so its post leans across the table (#473).

A periscope on a real table is one object, such as a Thorlabs RS99: one upright post, a fixed 45° lower clamp and a top clamp that turns in yaw only. The Tabletop offers it as one Component again (#474).

## What it is

- A `periscope` Component carries two ordinary `reflect` surfaces: the lower mirror at its height and the top mirror `riseMm` above it (below, if negative), each with a 45° normal in its frame. No new rule kind is needed. The tracer already lets a ray leave one surface of a Component and hit another surface of the same one.
- The leg between the mirrors is real light in air. It is drawn and counts in Path length like any other leg.
- Its orientation is yaw only, so the post is always upright. It turns to face the Component before it unless it is Free, as Beam blocks and Delay lines do.
- The light always leaves level. With an `aim`, the top mirror turns toward that Component and its turn is saved as `turnDeg`. Without one, `turnDeg` says where the light goes: 0 is straight on, and F steps 0 → 90° left → 90° right. A target at another height is missed, and the Inspector offers **Match height**.
- Polarisation follows from the two reflections, including the real rotation by the turn angle.

## Consequences

- ADR 0001 holds: setup version 27 adds the `periscope` kind with `riseMm`, `turnDeg`, optional `aim` and optional `free`. The version-19 migration still turns every old `periscope` and `periscope-top` from a file before version 19 into Mirrors. A file from versions 19 to 26 keeps dropping a `periscope`, as those versions did.
- Setups that already use two stacked aimed Mirrors keep them; nothing converts them. Two Mirrors still work for a periscope that needs more than one post can give.
- A part placed after a Periscope takes its incoming direction from the top mirror, where the light leaves (`lightLeavesFrom`).
