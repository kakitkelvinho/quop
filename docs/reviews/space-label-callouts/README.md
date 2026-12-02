# Space label callouts

Component names move beside the hardware, attached by thin screen-space
leaders low on each post or body. Callouts prefer the right, switching sides
or moving vertically to avoid projected Component silhouettes, other names
and Panels. Selected and hovered Components get first choice of space.
Acrylic styling and the amber selection remain.

The layout updates with camera movement, label size, renaming, visibility and
Panel movement. The label solver is deterministic, works on projected rectangles,
and does not change a Setup. It searches nearby positions and minimises overlap
when a dense view cannot fit every name. Station and Blueprint retain their
existing labels. PNG exports include the leaders and omit off-screen callouts.

The same [Setup](setup.json) is shown before and after at 1440 × 900, in both
modes. Before captures use main at f503eb5 in the development server; after
captures use the production static export. Both use Chromium with software
WebGL, wait for fonts, and dismiss the introductory card.

| Mode | Before | After |
| --- | --- | --- |
| Day | ![Before, day](before-light.png) | ![After, day](after-light.png) |
| Night | ![Before, night](before-dark.png) | ![After, night](after-dark.png) |

Validation:

- `npm test`: 1,305 passing Node tests, including clustered callouts, side preference,
  selection priority, Panel avoidance, permutation invariance and view bounds.
- `npm run lint`: no errors; existing warnings in `builder-hud.tsx` and
  `surface.test.ts`.
- `npm run build`: production static export and TypeScript checks.
- `npx playwright test tests/ui/tabletop-space.spec.ts`: eight passing day/night checks for
  acrylic styling, placement with enlarged labels, top view, selection,
  Station switching and actual connector pixels in downloaded PNGs.
