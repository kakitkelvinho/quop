# Component labels: Station, Blueprint and Space

Component labels in all three Themes share the pedestal measurement and circle
placement introduced for Space in [PR #447](https://github.com/kakitkelvinho/quop/pull/447)
and described in [PR #449](https://github.com/kakitkelvinho/quop/pull/449).
Automatic labels put the closest top corner 20 mm beyond the foot's outer radius. Placement
minimises overlap with projected hardware, other labels and Panels, then
maximises clearance from the nearest other Component foot for automatic labels.

Station adds space for a white-bordered arrow square on its blue sign. The
square sits at whichever end is nearest the Component, and the arrow rotates
towards the projected foot. Text padding moves with the square so the arrow
never covers the name. Selection and hover darken the blue plate.

Blueprint removes the plate entirely. One open SVG path runs under the name,
then continues from the nearer end towards the foot, stopping 5 screen pixels
short of its centre. Day uses black ink; night uses cyan. Selected labels keep
the transparent background and gain heavier text and strokes.

## Dragging labels

Drag any Component name to place it freely. The manual position lives only in
memory in `TabletopLabels`; Setup JSON, autosave, Undo history and sharing do
not store it. Reloading restores automatic placement. Double-click a name to
reset just that label. Focused labels also support arrow-key nudges (Shift for
larger steps), and Escape cancels a drag or resets the focused label.

Manual positions are offsets from the measured foot on its horizontal plane,
so moving the camera or Component keeps them attached. Manual labels have
priority over automatic placement, and the remaining automatic names avoid
their rectangles. A moved Space plate joins its arrow at its nearest edge,
including the bottom edge when it is above the Component. A Blueprint leader
routes outside the text when its manually moved name is below its Component.

Pointer capture keeps the drag attached to the name; the camera controls pause
until release. Group selection skips these labels, so a label drag cannot turn
into a Component selection or box drag. Cancelling restores the previous
position and camera controls.

The small floating waiting-for-light circle and duplicate aiming hover torus
were drawn separately from the Component visuals. They are removed across
Themes; the Inspector and Light panel still report waiting Aims, and normal
selection outlines remain. The pixel regression checks the previously visible
blue ring beside the waiting Mirror.

## Implementation

```text
model meshes → measured foot → 20 mm clearance circle → camera projection
  → shared collision/clearance search → Theme decoration → HTML/SVG and PNG
```

- [label-foot.ts](../../../src/components/builder/label-foot.ts) measures the foot.
- [label-layout.ts](../../../src/components/builder/label-layout.ts) keeps the
  existing circle search and supplies the Space outline, Station plate/square/
  arrow, or Blueprint underline/leader. Manual placements use the same renderer
  with freely positioned text and a nearest-edge Space pointer.
- [tabletop-labels.tsx](../../../src/components/builder/tabletop-labels.tsx)
  replaces the Space-only registry with a shared renderer. Changing Theme
  re-registers each Component and refreshes dimensions and decoration.
- [globals.css](../../../src/app/globals.css) holds shared structure and Station
  signs. [Blueprint CSS](../../../src/app/builder/tabletop/builder-theme-blueprint.css)
  supplies ink and transparent labels. Space retains its acrylic palette.
- [builder-scene.tsx](../../../src/components/builder/builder-scene.tsx) replays
  every decoration path in PNG exports, including open unfilled strokes and
  Station's square/arrow. It accounts for asymmetric text padding and letter
  spacing, so Station names stay beside the arrow in exported images.

The avoidance score still uses label body rectangles; leader segments are not
separate collision obstacles. If no clear candidate fits, the shared solver
uses the least overlap while preserving the physical circle.

## Review captures

All captures use the same [Setup](setup.json), 1440 × 900 Chromium, software
WebGL, fonts loaded, and the introductory card dismissed. Before captures use
main at `7dcadde`; after captures use this branch's production static export.

| Theme / Mode | Before | After |
| --- | --- | --- |
| Station / Day | ![Station before, day](station-before-light.png) | ![Station signs, day](station-after-light.png) |
| Station / Night | ![Station before, night](station-before-dark.png) | ![Station signs, night](station-after-dark.png) |
| Blueprint / Day | ![Blueprint before, day](blueprint-before-light.png) | ![Blueprint underlines, day](blueprint-after-light.png) |
| Blueprint / Night | ![Blueprint before, night](blueprint-before-dark.png) | ![Blueprint underlines, night](blueprint-after-dark.png) |

| Theme | Top view | Selected Lens | Downloaded PNG |
| --- | --- | --- | --- |
| Station | [Day](station-top-light.png) · [Night](station-top-dark.png) | [Day](station-selected-light.png) · [Night](station-selected-dark.png) | [Day](station-export-light.png) · [Night](station-export-dark.png) |
| Space | [Day](space-top-light.png) · [Night](space-top-dark.png) | [Day](space-selected-light.png) · [Night](space-selected-dark.png) | [Day](space-export-light.png) · [Night](space-export-dark.png) |
| Blueprint | [Day](blueprint-top-light.png) · [Night](blueprint-top-dark.png) | [Day](blueprint-selected-light.png) · [Night](blueprint-selected-dark.png) | [Day](blueprint-export-light.png) · [Night](blueprint-export-dark.png) |

Dragged examples:

| Theme | Day | Night |
| --- | --- | --- |
| Station | ![Moved Station sign](station-dragged-light.png) | ![Moved Station sign, night](station-dragged-dark.png) |
| Blueprint | ![Moved Blueprint underline](blueprint-dragged-light.png) | ![Moved Blueprint underline, night](blueprint-dragged-dark.png) |
| Space | ![Moved Space plate](space-dragged-light.png) | ![Moved Space plate, night](space-dragged-dark.png) |

Space automatic placement: [Day](space-after-light.png) · [Night](space-after-dark.png).

## Validation

- `npm test`: 1,340 passing tests, including Station arrow containment/direction,
  Blueprint leader continuity/gap, all-Theme circle clearance/Panel avoidance,
  manual placement priority and freely moved Space arrow geometry.
- `npm run lint` and `npm run build`.
- Browser checks cover day/night, top/oblique views, 50–200% label sizes,
  text/square separation, arrow direction, selection, Theme switching, and
  actual decoration pixels in downloaded PNGs. Drag tests cover all Themes,
  independent movement, keyboard nudging, reset/cancel, camera changes, unchanged
  saved Setup data and reset on reload. A pixel test checks the stray aiming circle.
- Updated Blueprint/Station screenshot expectations and Component picking tests
  to reflect the new labels.
