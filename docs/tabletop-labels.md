# Tabletop labels: placement and theme reuse

Space's Component labels use a measured pedestal foot, a circle of candidate
positions and one filled outline that includes the arrowhead. This guide
describes the implementation merged in [PR #447](https://github.com/kakitkelvinho/quop/pull/447)
and the changes needed to reuse it in another Theme. Station and Blueprint
currently keep their existing labels.

The label's closest **top corner** sits 20 mm beyond the foot's outer radius.
The rectangle extends away from the foot horizontally and downwards on screen;
its merged arrow points back towards the foot. Placement favours clear space,
then distance from the nearest other registered Component foot.

See the [review captures and reproducible Setup](reviews/space-label-callouts/README.md)
for day, night and selected examples.

## Where the implementation lives

| File | Responsibility |
| --- | --- |
| [label-foot.ts](../src/components/builder/label-foot.ts) | Measure the foot and collect meshes for obstruction checks. |
| [label-layout.ts](../src/components/builder/label-layout.ts) | Generate world-space circle candidates, choose screen positions and construct the merged outline. |
| [space-labels.tsx](../src/components/builder/space-labels.tsx) | Register labels, project geometry, measure text and update HTML/SVG. |
| [component-models.tsx](../src/components/builder/component-models.tsx) | Mark pedestal geometry and choose the label renderer for each Component. |
| [builder-canvas.tsx](../src/components/builder/builder-canvas.tsx) | Mount the registry and enable its Panel observer for Space. |
| [builder-theme-space.css](../src/app/builder/tabletop/builder-theme-space.css) | Callout structure, acrylic colours, typography and interaction states. |
| [globals.css](../src/app/globals.css) | Shared label sizing and HTML layer behaviour. |
| [builder-scene.tsx](../src/components/builder/builder-scene.tsx) | Replay the label outline and text in `exportViewPng`. |

```mermaid
flowchart LR
    A[Model meshes] --> B[Measure foot in mm]
    B --> C[Circle candidates in world X/Z]
    C --> D[Camera projection to pixels]
    E[Text size and obstacle rectangles] --> F[Choose label position]
    D --> F
    F --> G[One SVG outline plus HTML text]
    G --> H[Replay outline and text in PNG]
```

## 1. Measure the actual foot

`measureLabelFoot(root)` transforms mesh vertices into the Component root's
local coordinates. It uses meshes named `LABEL_FOOT_NAME` (`pedestal-foot`),
including descendants of a named group. Explicit markers keep low-hanging
optics from being mistaken for the pedestal.

If no foot is declared, it falls back to the Component's solid meshes. In
either case it takes the lowest 6 mm slice, finds its X/Z bounds, uses their
midpoint as the centre and measures the maximum vertex distance from it.
It returns `xMm`, `yMm`, `zMm`, `radiusMm` and the retained meshes.

Untagged `RingGeometry` selection traces are excluded entirely. Untagged
`TubeGeometry` cable stubs do not enlarge the foot, but remain obstruction
meshes. Explicitly tagged annular feet still count as feet.

The round post feet are 22 or 29 mm across, depending on the model. A 25 mm
diameter foot would give a candidate-circle radius of `12.5 + 20 = 32.5 mm`.
Rectangular feet use an enclosing circle: the gap is at least 20 mm from their
shape, rather than following a rectangular offset contour. With posts hidden,
the fallback can use the bottom of the Component body. Mounted stems and
translation-stage bases have explicit markers too.

Foot markers are metadata on existing geometry; they do not change hardware
dimensions. When adding a new model, mark its actual supporting foot and
verify the measured centre under any mount transforms.

## 2. Generate positions on a physical circle

`labelCircle(foot, neighbours)` uses `LABEL_FOOT_CLEARANCE_MM = 20`:

```text
radiusMm = foot.radiusMm + 20
candidate = foot centre + radiusMm * (cos(angle), sin(angle))
clearanceMm = min(distance(candidate, neighbour centre) - neighbour.radiusMm)
```

It samples 256 equally spaced angles and adds the exact direction directly
away from each non-coincident neighbour. Angles are normalised, deduplicated
and sorted. With no neighbours, clearance is zero for every candidate.

Using the nearest neighbour avoids many distant Components outweighing one
close obstruction. This is a sampled search, rather than an analytic optimum
over every point of the continuous circle. The current renderer supplies the
other registered label feet as neighbours.

The circle lies in world X/Z at the measured foot's Y height. The camera
projects it into pixels, so a top view shows a circle and an oblique view
foreshortens it. The 20 mm gap stays physical when the viewer zooms or changes
label size; it is not a CSS distance.

## 3. Choose a readable screen position

`layoutLabels` receives projected candidates, actual label dimensions,
hardware rectangles and reserved Panel rectangles. It places selected or
hovered labels first, then sorts by stable Component ID. Selected and hovered
labels share the same priority. Placement is greedy: earlier labels become
obstacles for later ones.

For a candidate to the right of the projected foot, the top-left corner is
anchored there and the label extends right. To the left, the top-right corner
is anchored and the label extends left. The solver keeps that corner on the
circle; it does not clamp the label into the viewport or shorten its text.

Candidates whose body or arrow tip crosses the viewport's 4 px margin are
rejected. A downward arrow with less than 1 px of horizontal offset is also
rejected because it would merge invisibly into the rectangle's side.
Remaining candidates are compared in this order:

1. Minimise overlap area in pixels: hardware overlap + 4 × reserved Panel
   overlap + 2 × previously placed label overlap.
2. For equal overlap, maximise `clearanceMm` from the nearest other foot.

A zero-overlap candidate wins over any obstructed candidate, even if its
physical clearance is smaller. If every fitting candidate overlaps, the
least-overlap position wins while retaining the circle radius. If none fits
the viewport and arrow constraints, the label is hidden.

Hardware obstacles are rectangles enclosing each mesh's projected bounding
box, not exact visible silhouettes. Overlap scoring uses label bodies, while
viewport checks include arrow tips. Beam and Connection routes are not
separate avoidance inputs. Their HTML labels, and Frame labels, are covered
by the reserved non-callout label selector.

## 4. Merge the arrow into the label outline

`labelShape` returns one closed SVG polygon path and its tip. The pointer's
direction is the vector from the anchored corner to the projected foot.
The renderer requests `max(7 px, fontSize * 0.85)` for its length; the shape
caps that at 70% of the distance to the foot so it cannot overshoot at wide
zoom. Its base is bounded by the pointer length and label dimensions.

Upward or level pointers join across the top and side edges. Downward
pointers attach along the side, preserving the rectangle corner and keeping
the polygon from crossing itself. A single path gives the plate and pointer
one continuous fill and stroke. There is no detached triangle or connecting
line. Only this pointer geometry is measured in screen pixels.

The HTML text sits above the SVG. Space supplies three gradient variables
(`--callout-start`, `--callout-mid`, `--callout-end`) and a stroke variable
(`--callout-edge`). Day/night palettes, selected amber, hover emphasis and
faded opacity style the same shape. `--label-size` combines the saved label
scale with the camera zoom scale. Both SVG and text allow visible overflow,
and the text's old background, border and shadow are removed.

## 5. Keep camera movement and resizing responsive

`SpaceLabels` owns a stable context Map. Each `SpaceLabel` registers its Three
group, label span, SVG/path refs, measured radius and obstruction meshes.
Only the annotation group moves to the measured foot centre. The hardware
stays in place. Each gradient receives a unique React `useId`.

The registration effect remeasures on `geometryToken` changes, using the
existing `modelSignature` for geometry-changing fields, posts and mounts.
Ordinary table movement does not trigger a vertex rescan. Selection and hover
changes also rerun registration. On each rendered frame the registry updates
world matrices and projects foot positions, candidates and mesh bounds.

World candidates are cached by the sorted feet's positions, heights and
radii. Camera changes reproject them. Label width comes from the inner text
span plus computed horizontal padding; height comes from the label rectangle.
The intrinsic span prevents an earlier assigned width from clipping the next
measurement. A `ResizeObserver` invalidates the scene when label size changes.

A second cache compares viewport size, projected inputs and reserved
rectangles. Identical inputs skip the solver and DOM writes, though projection
and DOM measurements still run. Updates write transforms and SVG `d` directly,
without per-frame React state changes.

The Panel `MutationObserver` watches workspace styles, classes and children,
ignoring canvas-host descendants to avoid invalidating itself. Reserved
selectors are `.builderIsland`, `.builderParts`, `.builderBrief`,
`.builderStatusBar`, `.builderWhatsNew` and `.builderLabel:not(.is-callout)`.
The shared HTML layer disables pointer events so labels do not intercept
Component clicks. Inspected labels get the higher HTML stacking level.

## 6. Replay the outline in PNG export

Drei's `Html` labels are outside the WebGL canvas. `exportViewPng` copies that
canvas, then draws visible labels back over it. For a callout it reads the
SVG path's `d`, bounding box and computed styles, constructs a `Path2D`, and
replays the fill, opacity, stroke and round joins at the SVG's screen position.
The CSS-pixel-to-canvas scale accounts for the export resolution.

The three gradient stops are at 0, 0.55 and 1; the gradient spans the path
bounding box, including the arrow. Text uses computed weight, size, family
and colour, centred in the label. Non-callout labels retain the rounded
rectangle export branch.

This is a targeted replay, not a general SVG/HTML screenshot engine. Current
text replay does not reproduce CSS letter-spacing or text-shadow. Dashed
strokes, filters, icons, shadows and italic text would need explicit exporter
support. Check the downloaded PNG when changing typography or decoration;
matching the browser alone is insufficient.

## Porting the approach to another Theme

Reuse the measurement, candidate search and merged outline. Keep Theme
choices in presentation, with shared placement rules wherever possible.
The following is a proposed porting recipe; these changes are not yet made:

1. Broaden both Theme gates consistently: `SpaceLabels`'s `enabled` condition
   in `builder-canvas.tsx` and the `SpaceLabel` rendering branch in
   `component-models.tsx`. Prefer a shared Theme eligibility predicate. Keep
   the existing `showLabel && !component.host` condition. `enabled` controls
   the Panel observer; the rendering branch controls actual registration.
2. Consider renaming/extracting `SpaceLabels` and `SpaceLabel` into a shared
   renderer once another Theme uses them. The pure math modules already have
   neutral names and no Space palette dependency.
3. Move callout structural CSS into a shared rule, or supply equivalent rules
   for the new Theme: zero-sized relative wrapper, absolute text/SVG, visible
   overflow and removal of the old text box's background/border/shadow.
4. Supply all four callout colour variables and the Theme's font, padding,
   text colour and selected/hovered/faded states in both modes. For a flat
   plate, use the same colour for all three gradient stops. Keep the inner
   text span and measured dimensions rather than hardcoding text widths.
5. Preserve `.builderLabel`, `.is-callout`, `.builderCallout__shape` and the
   single filled path, or update both renderer and exporter together. Extend
   export deliberately for new decoration, such as a Blueprint dashed edge.
6. If a Theme needs a different physical gap, parameterise `labelCircle` and
   test that policy explicitly. The current 20 mm constant is shared code,
   not a CSS variable; label scale should still affect text rather than gap.

## Verification when porting

The pure tests in [label-foot.test.ts](../src/components/builder/label-foot.test.ts)
cover measured round/rectangular feet, offset centres, mount transforms,
declared feet and cable/selection exclusions.
[label-layout.test.ts](../src/components/builder/label-layout.test.ts) covers
the physical gap, nearest-neighbour choice, collision alternatives, stable
ordering, inspection priority and pointer direction/shape.

[tabletop-space.spec.ts](../tests/ui/tabletop-space.spec.ts) provides browser
examples for styling, camera changes, label scale, selection, switching
Themes and actual arrow pixels in downloaded PNGs. Add corresponding checks
for each newly supported Theme rather than duplicating pure math tests.

Review day/night, top/oblique views, wide/close zoom and label scale 50–200%.
Use dense groups of Components on both sides, long names, viewport edges,
mounted Components and hidden posts. Exercise hover, selection, fading and
open Panels, then compare downloaded PNGs with the screen. Run `npm test`
and the affected browser checks; follow the repository's PR workflow with
the `ci` check green before merging.
