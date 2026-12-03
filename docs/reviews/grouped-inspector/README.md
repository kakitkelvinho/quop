# Grouped Tabletop inspectors

Components share Placement (X/Z, then Height/Rotation), followed by relevant
settings such as Beam, Reflection, Optics, Delay, Dimensions and Mounting.
Appearance, 3D orientation and Live light start collapsed. Waveplates and
polarizers retain their named axis controls under Optics. Beams, Connections,
Frames and multiple selections use the same section headings and dividers.

The screenshots use the built-in example in Chromium with software WebGL.
The earlier laser inspector was captured on main at 1280 × 900; the new desktop
captures use the production static export at 1280 × 1100 so the full inspector
fits. The mobile capture is 400 × 900.

Station uses muted signal blue for open section headings and hovered or
keyboard-focused summaries. Closed summaries stay grey, and dividers stay
neutral. The night shade is lighter so the small headings remain readable.

| Previous laser | Grouped laser, day | Grouped laser, night |
| --- | --- | --- |
| ![Previous laser inspector](before-laser.png) | ![Grouped laser inspector in day mode](after-laser-light.png) | ![Grouped laser inspector in night mode](after-laser-dark.png) |

[Full desktop view](after-desktop.png) · [Mobile view](after-mobile.png)

| Mirror | Beam |
| --- | --- |
| ![Grouped mirror inspector](after-mirror.png) | ![Grouped beam inspector](after-beam.png) |

| Station, day (3D orientation open) | Station, night (3D orientation open) |
| --- | --- |
| ![Station Inspector with expanded 3D orientation, day](station-expanded-light.png) | ![Station Inspector with expanded 3D orientation, night](station-expanded-dark.png) |

Space uses muted amber for open section headings and hovered or keyboard-focused
collapsed headings. Other collapsed headings and the dividers stay neutral.
The day colour is darker for the white screen; night uses a softer amber than
the scene's selection trace.

| Space, day | Space, night |
| --- | --- |
| ![Space Inspector with expanded 3D orientation, day](space-expanded-light.png) | ![Space Inspector with expanded 3D orientation, night](space-expanded-dark.png) |

All sections collapsed where optional: [day](space-collapsed-light.png),
[night](space-collapsed-dark.png).

Validation:

- `npm test`: all 1,377 tests pass.
- `npm run lint`: no errors; three existing warnings.
- `npm run build` and `npx tsc --noEmit`: passing.
- Six Inspector browser checks pass in day and night: hidden 3D settings survive
  rotation, edits survive collapsing sections, controls remain reachable at
  400 px width, and a waveplate retains its fast axis under Optics.

- Space browser checks verify heading colour, open/closed and hover states,
  neutral dividers, theme switching and no page errors in both modes.

- Station browser checks verify blue headings, open/closed and hover states,
  neutral dividers, component title hierarchy and unchanged Space amber in both modes.
