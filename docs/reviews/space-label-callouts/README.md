# Space label callouts

Component names stay on the right, close to a low point on each post or body.
The only alternative is one label row below, still on the right. Placement
considers nearby Component silhouettes, names and Panels. Packed groups can
still overlap; selected and hovered names get first choice and draw above
other names. The fixed side avoids left/right switching during camera movement.

Connectors appear only for hovered or selected Components. They are short
horizontal or elbow paths, including in PNG exports. At the right edge, names
shorten with an ellipsis instead of jumping left; names with too little room
are omitted until the view moves. Station and Blueprint retain their labels.

The same [Setup](setup.json) is shown before and after at 1440 × 900, in both
modes. Original main captures use f503eb5 in the development server; comparison
and selection captures use the production static export. All use Chromium with software
WebGL, wait for fonts, and dismiss the introductory card.

| Mode | Previous placement | Right-side labels at rest |
| --- | --- | --- |
| Day | ![Previous mixed-side labels, day](previous-light.png) | ![Right-side labels, day](after-light.png) |
| Night | ![Previous mixed-side labels, night](previous-dark.png) | ![Right-side labels, night](after-dark.png) |

Selection reveals the connector: [day](after-selected-light.png),
[night](after-selected-dark.png).

Original labels on main: [day](before-light.png), [night](before-dark.png).

Validation:

- `npm test`: 1,309 passing Node tests, including neighbouring-Component competition, fixed-side placement,
  selection priority, shallow-Panel avoidance, permutation invariance, right-edge
  shortening and the two allowed rows.
- `npm run lint`: no errors; existing warnings in `builder-hud.tsx` and
  `surface.test.ts`.
- `npm run build`: production static export and TypeScript checks.
- `npx playwright test tests/ui/tabletop-space.spec.ts`: eight passing day/night checks for
  acrylic styling, fixed-side placement with enlarged labels, top view, selection,
  hidden/selected connectors, Station switching and connector pixels in downloaded PNGs.
