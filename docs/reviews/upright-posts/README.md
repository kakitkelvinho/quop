# Upright posts (#473)

Heads keep the full saved orientation about the optical centre. Posts, bases,
post adapters and stages turn in yaw only, with labels and selection rings in
the level table frame. The Setup shape, surface transforms and trace are unchanged.

The fixture is two stacked aimed Mirrors, taking a Beam from 100 mm to 250 mm.
Both screenshots use the same file and fitted camera; before is main at 4889785.

| Theme / mode | Before | After |
| --- | --- | --- |
| Space / day | ![Before Space day](before-space-light.png) | ![After Space day](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-space-light-linux.png) |
| Space / night | ![Before Space night](before-space-dark.png) | ![After Space night](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-space-dark-linux.png) |
| Blueprint / day | ![Before Blueprint day](before-blueprint-light.png) | ![After Blueprint day](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-blueprint-light-linux.png) |
| Blueprint / night | ![Before Blueprint night](before-blueprint-dark.png) | ![After Blueprint night](../../../tests/ui/tabletop-upright-posts.spec.ts-snapshots/pitched-periscope-blueprint-dark-linux.png) |

The split covers Laser source, Fiber collimator, Mirror, Beam cube, Lens,
Waveplate, Polarizer, Filter, Iris, Sample, Photodiode, Beam block, Objective,
Block, AOM, EOM, Faraday isolator, Faraday rotator, Camera and Single-photon
detector. Periscope and Delay line supports, including the carriage and rail,
also use the stand frame; the standalone Translation stage is entirely a stand.

Paul trap, Cavity, Particle, Monitor, Spectrometer and Time tagger have no post
and keep their existing full model orientation.

Known limit: stand heights and offsets stay fixed. Tilting a mount can leave a
gap above its post, visible below the upper Mirror in the screenshots; an
offset Objective or Sample mount can likewise separate from its support.
The drawing does not add joints or alter a mount to bridge that gap.

Node tests check the composed world transforms across yaw, pitch, roll, height
and reference-point offsets; the optical centre stays fixed and the head's
world matrix matches the previous drawing. They also check pedestal label
measurement and raycasting. Browser tests check the periscope in both themes
and modes, picking the lower Mirror at its pedestal and selecting the upper
Mirror through keyboard search. Coincident pedestals pick the lower Mirror.
