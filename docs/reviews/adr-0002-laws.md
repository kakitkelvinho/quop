# ADR 0002 law coverage and 500-Component timing

Issue: #394. Measured on 2026-12-16, using an isolated branch based on `b69435d`.

## Coverage

- Aim properties exercise both Mirrors and Beam cubes, with targets ahead/behind and above/below the incoming Beam. The whole arrangement rotates in yaw and pitch. They require the traced reflection to reach the target, unit canonical orientations, convergence, stable settling and unchanged inputs.
- Every Component kind has an explicit expected surface-rule list. Its surfaces are tested from both sides at oblique incidence after yaw, pitch and roll, including off-centre aperture hits, misses, purity, field transversality, reflection, power splitting, thin-lens slopes, projection, blocking and diffraction.
- Reciprocal pass, reflection and thin-lens surfaces retrace direction at the same hit point. A returned split branch has a branch along the input but divides its power again. Blocking, Polarizer projection and driven diffraction have their own laws. Faraday rotation and isolator blocking are checked through the tracer. ADR 0002 now states these distinctions.
- Port and cube coordinates have an independent oracle: the exact quaternion `[0.5, 0.5, 0.5, 0.5]` cycles coordinates `(x,y,z)` to `(z,x,y)`. Traced endpoints and Path lengths must agree with saved positions and explicitly specified cube-face offsets.
- The Gaussian and polarization suites already cover standalone ABCD/Jones properties. The additions connect the ABCD slope and complex-q predictions, HWP/PBS detector powers and field norms to `traceScene`; they also exchange the source and detector on a 3D Mirror path.
- Older fixtures keep their saved Components and Beams unchanged. Every unmatched Beam retains its ordered hand-drawn points and measured length, with a mismatch/height check. Fixtures from v14 onward still match or are dark. No fixtures or production physics were changed to manufacture matching paths.

A mutation check temporarily replaced `reflectDirection` with `return scale(direction, -1)`. Run `node --test --test-name-pattern='mirror-mount obeys' src/components/builder/component-surfaces.test.ts` with that mutation: the new oblique Mirror property fails. The production function was restored before validation.

## Reproduction

Use `npm ci`, then:

```sh
node scripts/benchmark-tabletop-optics.mjs
npx --no-install next build
PORT=3194 node scripts/serve-out.mjs
```

In a second terminal, with Playwright Chromium installed (`npx playwright install chromium`):

```sh
node scripts/benchmark-tabletop-optics.mjs http://localhost:3194
```

The generated Setup has exactly 500 Components in 50 separate lanes arranged in a 5-by-10 grid. Each lane has one Laser source, six windows, two aimed Mirrors and a photodiode. The CPU run moves `laser-26`, settles and traces each edit, verifies all 50 detectors are reached, discards five warmups and records 30 samples. It excludes rendering and pointer handling.

The browser run uses the production static export, Blueprint Top view with labels switched off through the UI before dragging, a 1280×900 viewport and headless Chromium with software WebGL (`--use-angle=swiftshader`). It selects `laser-26`, records its projected body position, then switches labels off so a crowded callout cannot intercept the pointer. It drags it through 30 pointer moves and verifies its saved position changed. Frame intervals come from `requestAnimationFrame` during the drag. The separate mouse-move-to-next-frame times also include Playwright transport and scheduling overhead; they are not pure render latency or a hand-operated hardware-GPU measurement.

## Recorded results

Node v26.13.1, Intel(R) Xeon(R) Gold 6248 CPU @ 2.50GHz, 80 logical CPUs; Chromium 153.0.8010.12. Shared Linux host, no CPU throttling configured. The CPU result below was measured after the browser exited.

| Measurement | Median (ms) | p95 (ms) | Maximum (ms) |
| --- | ---: | ---: | ---: |
| CPU settle + trace | 67.62 | 104.45 | 104.49 |
| Browser frame interval | 16.70 | 683.30 | 1150.00 |
| Browser mouse move + next frame | 428.30 | 1395.76 | 1409.65 |

The browser changed the Laser source from `[1000, 100, 750]` to `[1225, 100, 625]` mm, so this was a Component drag, not a label or camera drag. The median frame interval includes idle frames between inputs; its p95 and maximum show substantial stalls. These results do **not** establish the no-visible-lag goal from #365. Hardware-GPU dragging and a successful timed drag with labels enabled remain unmeasured. Performance optimization is outside this test-coverage change.

Raw CPU output:

```json
{
  "node": "v26.13.1",
  "cpu": "Intel(R) Xeon(R) Gold 6248 CPU @ 2.50GHz",
  "logicalCpus": 80,
  "components": 500,
  "lasers": 50,
  "measurement": "CPU settleAims + traceScene per edit; excludes browser rendering",
  "warmup": 5,
  "samples": 30,
  "medianMs": 67.623785,
  "p95Ms": 104.45034999999984,
  "maxMs": 104.49279499999989
}
```

Raw browser output:

```json
{
  "node": "v26.13.1",
  "cpu": "Intel(R) Xeon(R) Gold 6248 CPU @ 2.50GHz",
  "logicalCpus": 80,
  "components": 500,
  "lasers": 50,
  "measurement": "Browser Laser source drag; Blueprint top view, labels off, headless Chromium, software WebGL, 1280x900",
  "chromium": "153.0.8010.12",
  "steps": 30,
  "before": [
    1000,
    100,
    750
  ],
  "after": [
    1225,
    100,
    625
  ],
  "frameIntervals": {
    "medianMs": 16.69999999999709,
    "p95Ms": 683.2999999999956,
    "maxMs": 1150
  },
  "mouseMoveAndNextFrame": {
    "medianMs": 428.295478,
    "p95Ms": 1395.7604280000014,
    "maxMs": 1409.645676
  }
}
```

## Validation

`npm ci`, `npm run lint`, `npm test` (1,654 passing tests), `npx --no-install next build`, and `npx --no-install tsc --noEmit` pass. Lint has three existing warnings in `hud-lists.tsx` and `surface.test.ts`; changed files have no warnings. The targeted property tests, all setup fixtures and the benchmark route checks pass.
