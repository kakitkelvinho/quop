# Upright posts (#473)

Heads keep the full saved orientation about the optical centre. Posts, bases,
post adapters and stages turn in yaw only, with labels in the level table frame.
The Setup shape, surface transforms and trace are unchanged.

Pitched and rolled Mirrors use a side post and swivel bracket. The bracket
ends at a corner of the rotated mount's back frame; its post reaches exactly
that height. Choosing the corner furthest from the light keeps the bracket
on the same side of the Beam as the post. Level Mirrors keep their existing
pedestal. A mounted Mirror's adapter connects its side post to the stage.
The selection ring follows the Mirror's pedestal.

The shared Stand and frame context live in `model-kit.tsx`; the mirror bracket
lives in `model-steering.tsx`. The laser, optics, samples and detector models
keep their support wrappers in their family modules. `component-models.tsx`
handles dispatch, the optical-centre transform, labels and selection. Main's
target-look mount-colour helper is preserved.

The stacked-mirror fixture takes a Beam from 100 mm to 250 mm. The original
main screenshots are from 4889785. The reviewed screenshots are from c34f1f2:
they demonstrate the earlier PR's centred-post collision and floating mount.
The revised screenshots were captured on main 3fefccd with the same fixture
and camera. The implementation follows the model-family split on main 5bd2d07.

| Theme / mode | Original main | Reviewed PR | Revised |
| --- | --- | --- | --- |
| Space / day | ![Original Space day](before-space-light.png) | ![Reviewed Space day](reviewed-space-light.png) | ![Revised Space day](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-space-light-linux.png) |
| Space / night | ![Original Space night](before-space-dark.png) | ![Reviewed Space night](reviewed-space-dark.png) | ![Revised Space night](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-space-dark-linux.png) |
| Blueprint / day | ![Original Blueprint day](before-blueprint-light.png) | ![Reviewed Blueprint day](reviewed-blueprint-light.png) | ![Revised Blueprint day](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-blueprint-light-linux.png) |
| Blueprint / night | ![Original Blueprint night](before-blueprint-dark.png) | ![Reviewed Blueprint night](reviewed-blueprint-dark.png) | ![Revised Blueprint night](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-blueprint-dark-linux.png) |

## Dedicated Periscope

ADR 0003's Periscope is already on main. It keeps its RS99 support, fixed mirror
cells and real two-surface trace. This change does not convert a pair of Mirrors
or introduce another Periscope kind; it fixes ordinary pitched hardware.

| Theme / mode | Existing Periscope after the revision |
| --- | --- |
| Space / day | ![Periscope Space day](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/native-periscope-space-light-linux.png) |
| Space / night | ![Periscope Space night](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/native-periscope-space-dark-linux.png) |
| Blueprint / day | ![Periscope Blueprint day](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/native-periscope-blueprint-light-linux.png) |
| Blueprint / night | ![Periscope Blueprint night](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/native-periscope-blueprint-dark-linux.png) |

## Coverage

The head/stand split covers Laser source, Fiber collimator, Mirror, Beam cube,
Lens, Waveplate, Polarizer, Filter, Iris, Sample, Photodiode, Beam block,
Objective, Block, AOM, EOM, Faraday isolator, Faraday rotator, Camera and
Single-photon detector. Periscope and Delay line supports, including the
carriage and rail, also use the stand frame; the standalone Translation stage
is entirely a stand.

Paul trap, Cavity, Particle, Monitor, Spectrometer and Time tagger have no post
and keep their existing full model orientation.

The Mirror swivel closes its support gap. Other off-axis mounts, such as an
Objective or Sample mount, still use their fixed support heights and offsets;
strong tilts can separate those heads from their supports.

Node tests check the composed world transforms across yaw, pitch, roll, height
and reference-point offsets. Mirror regression tests raycast every traced
stacked-mirror leg against the posts, pedestals and brackets, inflated by the
maximum v2 drawn Beam radius and halo. They also pin the swivel to the rotated
mount's back frame, cover rolled/pitched orientations and preserve level
Mirror geometry. Browser tests check both stacked Mirrors and the dedicated
Periscope in Space and Blueprint, by day and night, including pedestal picking
and label/Inspector selection, plus a target-look selection smoke check.

### Clearance from above

The top view makes the post offsets visible independently of height and
perspective overlap:

| Space / day | Blueprint / night |
| --- | --- |
| ![Space top view](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-top-space-light-linux.png) | ![Blueprint top view](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-top-blueprint-dark-linux.png) |
