# Space label callouts

For implementation details and reuse in other Themes, see the
[label placement and Theme-porting guide](../../tabletop-labels.md).

Each Component name sits on a horizontal circle around its pedestal foot,
20 mm beyond the measured outer radius. The models determine each foot's size;
round post feet are 22 or 29 mm across, and larger rectangular feet use a circle
enclosing their corners. Cable stubs and selection traces do not enlarge it.

The label's closest top corner is anchored on the circle. Placement maximises
the distance to the nearest other Component foot among positions that avoid
projected hardware silhouettes, other labels and Panels. The search samples
256 circle positions and includes exact directions away from neighbouring
feet. If no clear position fits, it chooses the least overlap without changing
the circle radius. Placement follows camera, Component movement and label size.

One filled SVG outline forms the acrylic plate and its arrowhead. The arrow
points towards the foot from the closest top corner and remains visible at
rest. Selection changes the whole shape to amber. PNG export draws the same
outline and gradient. Station and Blueprint retain their existing labels.

The same [Setup](setup.json) is shown before and after at 1440 × 900, in both
modes. Original main captures use f503eb5 in the development server; comparison
and selection captures use the production static export. All use Chromium with software
WebGL, wait for fonts, and dismiss the introductory card.

| Mode | Previous placement | Circle labels with merged arrows |
| --- | --- | --- |
| Day | ![Previous right-side labels, day](previous-light.png) | ![Circle labels, day](after-light.png) |
| Night | ![Previous right-side labels, night](previous-dark.png) | ![Circle labels, night](after-dark.png) |

Selected labels: [day](after-selected-light.png),
[night](after-selected-dark.png).

Original labels on main: [day](before-light.png), [night](before-dark.png).

Validation:

- `npm test`: all 1,333 tests pass, including geometry laws for the 20 mm outer-edge clearance, nearest-neighbour
  isolation, closest-corner arrow direction, measured feet, mount transforms,
  cable/selection exclusions, input order and selection priority.
- `npm run lint`: no errors; existing warnings in `builder-hud.tsx` and
  `surface.test.ts`.
- `npm run build`: production static export and TypeScript checks.
- Browser checks cover acrylic type, the merged arrow outline and direction,
  enlarged labels, camera changes, selection, Station switching and actual
  arrowhead pixels in downloaded PNGs.
