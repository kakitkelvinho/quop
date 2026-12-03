# Space component readability

Space uses matte off-white supports, neutral default bodies and smaller box
bevels. Instrument housings and Beam-block casings also use the light neutral;
absorbing fins, apertures and mechanical details keep their dark contrast. Cylindrical pillars narrow from 9 to 5 mm radius, lens rods from 3 to
2.5 mm, and stage posts from 5.5 to 3.5 mm. Box bevels cap at 0.6 mm. Station
and Blueprint keep their existing rendering.

The same [Setup](setup.json) was captured before and after at 1440 × 900.
Light reaches the Laser → Lens → Mirror → Photodiode route; the second Mirror
and Lens sit off the Beam. The traced arrivals and Aim statuses were identical
before and after, and neither mode threw a browser error.

| Mode | Before | After |
| --- | --- | --- |
| Light | ![Space before, light](before-light.png) | ![Space after, light](after-light.png) |
| Dark | ![Space before, dark](before-dark.png) | ![Space after, dark](after-dark.png) |

The blue circle was the small torus in `builder-canvas.tsx`, drawn when a
Mirror or Beam cube has `AimStatus.kind === "waiting"`. It was a visual
indicator, with no pointer handler, tooltip or test targeting the mesh. It
was not a general Beam-membership badge: `settleAims` can report missing
incoming light, overlapping Reference points, a missing Aim target or an
impossible reflection.

Space omits only that torus. The Inspector still reads the Aim status and
reason, and `aim-settling.test.ts` still tests the underlying state. Light's
“Other checks” independently reports a Mirror waiting for light through
`trace-scene.ts`. Rotation handles, stage handles, the Space trace ring and
HalEye are unchanged. A general off-path dim was not added because it would
misrepresent the removed indicator's meaning.

Contradicts SHADING.md “Posts are grey”, reopened because Space's blue acrylic
supports and saturated default bodies obscured silhouettes and made supports
compete with optics. SHADING.md and BUILDER.md now record the matte off-white
Space decision and retain Station's grey-post reasoning. Light Space bodies
remain grey against white; dark bodies remain off-white.

Saved colours equal to a built-in default resolve to neutral bodies in Space;
other custom colours still mark Beam lines. This is a rendering decision: the
saved values and scene version remain unchanged. Glass tints, Beam colours,
ports, Reference points and tracing are unchanged. No AOM prototype file or
AOM type entry was edited.

Validation: `node_modules/.bin/tsc --noEmit -p .`, all 1,283 Node tests,
`npm run build`, and all four `tests/ui/tabletop-space.spec.ts` checks pass.
Lint passes with an existing unused `PowerMeter` warning in `builder-hud.tsx`.

Blueprint's Space → Blueprint interaction checks pass in both modes. Its four
saved-screenshot comparisons fail against stale baselines on main as well as
this branch. The actual light Blueprint image from main and this branch is
pixel-for-pixel identical; the bevel segment count and Blueprint geometry are
unchanged. Those unrelated screenshot baselines were not updated.
