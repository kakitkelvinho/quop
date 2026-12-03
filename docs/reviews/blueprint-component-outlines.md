# Blueprint Component drawing audit

Reviewed all 27 Component kinds against their Three geometries and Blueprint
material conversion. This is a code and geometry audit; no screenshots or visual
snapshot assertions were used.

## Confirmed defects and fixes

| Components | Finding | Fix |
| --- | --- | --- |
| Laser source | The emitter's back rim was 4 mm inside the head, leaving no attachment circle on the head's front face. | End the visible emitter at the head face, keeping the output face and arrow in place. |
| Camera | The barrel's back rim was 7 mm inside the body. | Trim it to the body face, preserving its taper and entrance position. |
| Spectrometer | The port's back rim was 3 mm inside the body. | Trim it to the body face, preserving its entrance position. |
| Lens, Beam cube, Filter, AOM, EOM | Transmission glass was treated as opaque because Three does not set `transparent` for transmission. Internal features could disappear behind the Blueprint fill. | Treat transmission glass as see-through, without an opaque fill or silhouette hull. |
| Waveplate, Polarizer, Translation stage, Beam block, Faraday isolator, Mirror mount, Beam cube, Photodiode | Unlit physical markings and cup walls bypassed Blueprint conversion. Dark holes disappeared on black paper; other markings kept their lit-theme colours. | Mark these materials as hardware details and convert their outlines to Blueprint ink. Preserve face sides, including the two-sided photodiode cup and iris blades. |
| Block with a symbol | Symbol strokes retained the lit-theme hardware colour, making them faint on black paper. | Use Blueprint ink for symbols and their existing edge overlay. |
| Low-pass, High-pass, Band-pass Block symbols | Passing `wave` directly to `map` supplied the array index as its width: one wave contained NaNs and two were compressed. | Pass only the vertical offset, retaining the full wave width. This fixes all Themes. |
| Faded Components | A material change could retain its previous opaque fill and hull. | Rebuild the Blueprint replacement when the source material changes. |

The laser's cone is a direction arrow: its deliberate 2 mm separation from the
emitter remains. The defect was the emitter's attachment to the head.

## Coverage

| Components | Geometry checks |
| --- | --- |
| Laser source, Camera, Spectrometer | Complete attachment rings on the body faces, with port positions preserved. |
| Lens | Both rim circles complete for plano-convex and biconvex profiles at focal lengths 10, 50, 100 and 2000 mm. The collar still meets the lowest glass point as fixed in PR #437. |
| Mirror mount, Filter, Waveplate, Polarizer, Iris | Bores, optic rims, adapters, posts and adjusters; material conversion for physical markings and two-sided blades. |
| Beam cube, AOM, EOM | Rounded body outlines and internal hardware; transmissive glass no longer writes opaque depth. |
| Fibre collimator, Photodiode, Single-photon detector | Barrel, window, cup, flange, connector and fibre-stub geometry. |
| Objective, Translation stage, Sample | Mounts, barrel transitions, stage stack, micrometers and clips. |
| Delay line, Faraday isolator, Faraday rotator | Rail, carriage, mirror pairs, knobs, barrels, apertures and direction marking. |
| Beam block, Block, Time tagger | Body outlines, grooves, feet, ports and connector geometry; all 13 Block symbols checked for nonempty, finite strokes in Blueprint ink. |
| Paul trap, Cavity, Particle | Rods, endcaps, mirrors and particle silhouette. A smooth sphere correctly has no crease edges; its outline comes from the silhouette hull. |

No additional missing geometry was confirmed in these checks. Decorative light,
acoustic sheets, selection rings and invisible pointer targets retain their
original rendering. The audit does not certify every occlusion at every camera
angle, or the WebGL appearance of line thickness and bloom.

## Validation

- A temporary Node harness evaluated the actual Component model functions,
  constructed their Three geometries and extracted Blueprint feature edges.
  The three attachment-ring checks failed against `origin/main` and passed
  with the fixes.
- The harness exercised the actual Blueprint frame callback in Day and Night,
  checking transmission, hardware conversion, face sides, fading and restoration
  of original materials when leaving Blueprint.
- Seven regression tests in `blueprint-geometry.test.ts` cover transmission,
  hardware-detail eligibility, box edges, and complete attachment rims.
- Sixteen tests in `block-symbol-geometry.test.ts` check every symbol for finite
  coordinates and the three filter waves for their full width. These failed
  before the callback fix and pass afterward.
- `npm test`: 1,356 passing tests.
- `npm run lint`: no errors; three existing warnings in untouched files.
- `npx --no-install tsc --noEmit` and `npm run build`: passed.
