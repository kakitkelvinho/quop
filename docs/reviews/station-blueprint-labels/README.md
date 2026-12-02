# Station signs and Blueprint drafting labels

Component labels in all three Themes share the pedestal measurement and circle
placement introduced for Space in [PR #447](https://github.com/kakitkelvinho/quop/pull/447)
and described in [PR #449](https://github.com/kakitkelvinho/quop/pull/449).
The closest top corner sits 20 mm beyond the foot's outer radius. Placement
minimises overlap with projected hardware, other labels and Panels, then
maximises clearance from the nearest other Component foot.

Station adds space for a white-bordered arrow square on its blue sign. The
square sits at whichever end is nearest the Component, and the arrow rotates
towards the projected foot. Text padding moves with the square so the arrow
never covers the name. Selection and hover darken the blue plate.

Blueprint removes the plate entirely. One open SVG path runs under the name,
then continues from the nearer end towards the foot, stopping 5 screen pixels
short of its centre. Day uses black ink; night uses cyan. Selected labels keep
the transparent background and gain heavier text and strokes.

## Implementation

```text
model meshes → measured foot → 20 mm clearance circle → camera projection
  → shared collision/clearance search → Theme decoration → HTML/SVG and PNG
```

- [label-foot.ts](../../../src/components/builder/label-foot.ts) measures the foot.
- [label-layout.ts](../../../src/components/builder/label-layout.ts) keeps the
  existing circle search and supplies the Space outline, Station plate/square/
  arrow, or Blueprint underline/leader in `labelShape`.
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
| Blueprint | [Day](blueprint-top-light.png) · [Night](blueprint-top-dark.png) | [Day](blueprint-selected-light.png) · [Night](blueprint-selected-dark.png) | [Day](blueprint-export-light.png) · [Night](blueprint-export-dark.png) |

## Validation

- `npm test`: 1,336 passing tests, including Station arrow containment/direction,
  Blueprint leader continuity/gap, and all-Theme circle clearance/Panel avoidance.
- `npm run lint` and `npm run build`.
- Browser checks cover day/night, top/oblique views, 50–200% label sizes,
  text/square separation, arrow direction, selection, Theme switching, and
  actual decoration pixels in downloaded PNGs.
- Updated Blueprint/Station screenshot expectations and Component picking tests
  to reflect the new labels.
