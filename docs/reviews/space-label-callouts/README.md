# Space label callouts

Component names sit beside the hardware, attached by thin screen-space
leaders low on each post or body. Placement uses only three positions: right
at the attachment height, left at the same height, or one row below. Side
connectors are horizontal; the lower position has a short elbow.

A clear previous side is retained during camera movement. Selected and hovered
Components get first choice of space and draw above other names. Small overlaps
among unselected names carry less weight than losing the consistent baseline.
The layout updates with camera movement, label size, renaming, visibility and
Panel movement. Station and Blueprint retain their existing labels. PNG exports
include the complete elbow paths and omit off-screen callouts.

The same [Setup](setup.json) is shown before and after at 1440 × 900, in both
modes. Before captures use main at f503eb5 in the development server; after
captures use the production static export. Both use Chromium with software
WebGL, wait for fonts, and dismiss the introductory card.

| Mode | Initial PR | Revised placement |
| --- | --- | --- |
| Day | ![Initial callouts, day](first-light.png) | ![Revised callouts, day](after-light.png) |
| Night | ![Initial callouts, night](first-dark.png) | ![Revised callouts, night](after-dark.png) |

Original labels on main: [day](before-light.png), [night](before-dark.png).

Validation:

- `npm test`: 1,308 passing Node tests, including clustered callouts, side preference,
  selection priority, Panel avoidance, permutation invariance, view bounds, the three allowed positions
  and side stability.
- `npm run lint`: no errors; existing warnings in `builder-hud.tsx` and
  `surface.test.ts`.
- `npm run build`: production static export and TypeScript checks.
- `npx playwright test tests/ui/tabletop-space.spec.ts`: eight passing day/night checks for
  acrylic styling, short orthogonal leaders with enlarged labels, top view, selection,
  Station switching and actual connector pixels in downloaded PNGs.
