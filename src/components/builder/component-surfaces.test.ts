import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { add, cross, dot, fromYawPitchRollDeg, length, normalize, rotate, scale, type Vec3 } from "./quaternion.ts";
import { interact, placeSurface, type Surface, type TracedBeam } from "./surface.ts";
import { sourceField, norm2, component as fieldComponent } from "./polarization.ts";
import { COMPONENT_SPECS, newComponent, type ComponentType } from "./types.ts";

const opticalKinds: ComponentType[] = [
  "mirror-mount", "beam-splitter", "lens", "photodiode", "camera", "spectrometer", "single-photon-detector",
];

const expectedRules: Record<ComponentType, Surface["rule"]["kind"][]> = {
  "laser-source": [], "mirror-mount": ["reflect"], "d-mirror": ["reflect"], "dichroic-mirror": ["dichroic"], "quarter-waveplate": ["pass"], "nonlinear-crystal": ["double"], "beam-splitter": ["pass", "pass", "split"],
  lens: ["thin-lens"], waveplate: ["pass"], polarizer: ["polarizer"], filter: ["pass"], iris: ["pass"],
  "fiber-collimator": ["pass"], "paul-trap": ["pass"], cavity: ["split"], particle: ["block"],
  photodiode: ["block"], camera: ["block"], spectrometer: ["block"], "single-photon-detector": ["block"],
  "time-tagger": ["block"], "beam-block": ["block"], objective: ["pass"], sample: ["pass"], block: ["block"],
  aom: ["diffract"], eom: ["pass"], "faraday-isolator": ["isolator"], "faraday-rotator": ["faraday"],
  "delay-line": ["pass", "block"], periscope: ["reflect", "reflect"], monitor: [], "translation-stage": [],
};

function surfaces(type: ComponentType): Surface[] {
  const component = newComponent(type, type, 100, 200);
  const declared = COMPONENT_SPECS[type].surfaces;
  assert.ok(declared, `${type} has no surfaces`);
  return declared(component);
}

function atCentre(surface: Surface): TracedBeam {
  const [x, y, z] = surface.positionMm;
  return { originMm: [x - 50, y, z], direction: [1, 0, 0], power: 1 };
}

function offsetBeam(surface: Surface): TracedBeam {
  const beam = atCentre(surface);
  const outside = surface.aperture.kind === "rect"
    ? surface.aperture.heightMm / 2 + 1
    : surface.aperture.radiusMm + 1;
  return { ...beam, originMm: [beam.originMm[0], beam.originMm[1] + outside, beam.originMm[2]] };
}

describe("Component surfaces", () => {
  for (const type of opticalKinds) {
    it(`${type} meets a centre Beam and misses one outside its aperture`, () => {
      for (const surface of surfaces(type)) {
        const centre = interact(surface, atCentre(surface));
        assert.ok(centre, `${type} centre missed`);
        assert.equal(interact(surface, offsetBeam(surface)), null, `${type} accepted a Beam outside its aperture`);
      }
    });
  }

  it("reflects at a mirror and splits a Beam cube into transmitted and reflected branches", () => {
    const mirror = interact(surfaces("mirror-mount")[0], atCentre(surfaces("mirror-mount")[0]));
    assert.deepEqual(mirror?.outgoing.map((beam) => beam.direction), [[-1, 0, 0]]);
    const cube = surfaces("beam-splitter")[2];
    const split = interact(cube, atCentre(cube));
    assert.ok(split);
    assert.deepEqual(split.outgoing[0].direction, [1, 0, 0]);
    assert.ok(length([
      split.outgoing[1].direction[0],
      split.outgoing[1].direction[1],
      split.outgoing[1].direction[2] - 1,
    ]) < 1e-12);
    assert.deepEqual(split?.outgoing.map((beam) => beam.power), [0.5, 0.5]);
  });

  it("focuses an off-axis Beam according to the Lens field and passes one through its centre", () => {
    const lens = newComponent("lens", "lens", 0, 0);
    lens.focalLength = 50;
    const surface = COMPONENT_SPECS.lens.surfaces!(lens)[0];
    const centre = interact(surface, atCentre(surface));
    assert.deepEqual(centre?.outgoing[0].direction, [1, 0, 0]);
    const offset = interact(surface, { originMm: [-50, 5, 0], direction: [1, 0, 0], power: 1 });
    assert.ok(offset);
    assert.ok(offset.outgoing[0].direction[1] < 0);
    assert.ok(Math.abs(offset.outgoing[0].direction[1] / offset.outgoing[0].direction[0] + 5 / 50) < 1e-12);
  });

  it("uses a reversible thin Lens rule for paraxial Beams", () => {
    fc.assert(fc.property(
      fc.double({ min: -10, max: 10, noNaN: true }),
      fc.double({ min: 20, max: 2000, noNaN: true }),
      (heightMm, focalLengthMm) => {
        const surface = COMPONENT_SPECS.lens.surfaces!({ ...newComponent("lens", "lens", 0, 0), focalLength: focalLengthMm })[0];
        const incoming: TracedBeam = { originMm: [-10, heightMm, 0], direction: [1, 0, 0], power: 1 };
        const forward = interact(surface, incoming);
        assert.ok(forward);
        const outgoing = forward.outgoing[0];
        assert.ok(Math.abs(outgoing.direction[1] / outgoing.direction[0] + heightMm / focalLengthMm) < 1e-12);
        const reversed: TracedBeam = {
          originMm: [outgoing.direction[0] * 10, heightMm + outgoing.direction[1] * 10, 0],
          direction: [-outgoing.direction[0], -outgoing.direction[1], 0], power: 1,
        };
        const back = interact(surface, reversed);
        assert.ok(back);
        assert.ok(Math.abs(back.outgoing[0].direction[0] + 1) < 1e-12);
        assert.ok(Math.abs(back.outgoing[0].direction[1]) < 1e-12);
      },
    ));
  });

  it("absorbs a Beam at every detector Reference point", () => {
    for (const type of opticalKinds.slice(3)) {
      const surface = surfaces(type)[0];
      assert.deepEqual(interact(surface, atCentre(surface))?.outgoing, []);
    }
  });

  for (const type of Object.keys(COMPONENT_SPECS) as ComponentType[]) {
    it(`${type} obeys its surface laws at oblique incidence after yaw, pitch and roll`, () => {
      fc.assert(fc.property(
        fc.double({ min: -180, max: 180, noNaN: true }),
        fc.double({ min: -90, max: 90, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        fc.double({ min: 0.15, max: 0.6, noNaN: true }),
        fc.double({ min: 0.2, max: 0.8, noNaN: true }),
        (yawDeg, pitchDeg, rollDeg, slope, power) => {
          const orientation = fromYawPitchRollDeg({ yawDeg, pitchDeg, rollDeg });
          const part = { ...newComponent(type, type, 100, 200), orientation };
          const declared = COMPONENT_SPECS[type].surfaces!(part);
          assert.deepEqual(declared.map((surface) => surface.rule.kind), expectedRules[type]);
          for (const local of declared) {
            const surface = placeSurface(local, { positionMm: part.position, orientation });
            const width = local.aperture.kind === "rect" ? local.aperture.widthAxis
              : normalize(cross(local.normal, Math.abs(local.normal[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]));
            const tangent = rotate(orientation, width);
            const height = cross(surface.normal, tangent);
            for (const side of [-1, 1]) {
              const direction = normalize(add(scale(surface.normal, side), scale(tangent, slope)));
              assert.ok(Math.abs(dot(direction, surface.normal)) < 0.99);
              const hitMm = add(surface.positionMm, scale(height, 0.1));
              const field = sourceField(normalize(cross(direction, height)), height, 31);
              const beam: TracedBeam = { originMm: add(hitMm, scale(direction, -30)), direction, power, field };
              const before = structuredClone({ surface, beam });
              const hit = interact(surface, beam);
              assert.ok(hit, `${type} missed its aperture from side ${side}`);
              near(hit.hitMm, hitMm);
              assert.deepEqual(interact(surface, beam), hit);
              assert.deepEqual({ surface, beam }, before);
              const total = hit.outgoing.reduce((sum, branch) => sum + branch.power, 0);
              assert.ok(total <= power + 1e-9);
              for (const branch of hit.outgoing) {
                near(branch.originMm, hitMm);
                assert.ok(Math.abs(length(branch.direction) - 1) < 1e-9);
                if (branch.field) {
                  assert.ok(Math.abs(norm2(branch.field) - 1) < 1e-8);
                  const along = fieldComponent(branch.field, branch.direction);
                  assert.ok(Math.hypot(along.re, along.im) < 1e-8);
                }
              }
              const reflected = add(direction, scale(surface.normal, -2 * dot(direction, surface.normal)));
              switch (surface.rule.kind) {
                case "block":
                  assert.deepEqual(hit.outgoing, []);
                  break;
                case "isolator":
                  assert.equal(hit.outgoing.length, side > 0 ? 1 : 0);
                  if (side > 0) {
                    near(hit.outgoing[0].direction, direction);
                    assert.ok(Math.abs(total - power) < 1e-9);
                  }
                  break;
                case "reflect":
                  assert.equal(hit.outgoing.length, 1);
                  near(hit.outgoing[0].direction, reflected);
                  assert.ok(Math.abs(total - power) < 1e-9);
                  break;
                case "split":
                  assert.equal(hit.outgoing.length, 2);
                  near(hit.outgoing[0].direction, direction);
                  near(hit.outgoing[1].direction, reflected);
                  assert.ok(Math.abs(hit.outgoing[0].power - power * surface.rule.transmittance) < 1e-9);
                  assert.ok(Math.abs(hit.outgoing[1].power - power * surface.rule.reflectance) < 1e-9);
                  assert.ok(Math.abs(total - power) < 1e-9);
                  break;
                case "thin-lens": {
                  const outgoing = hit.outgoing[0].direction;
                  const beforeSlope = dot(direction, height) / Math.abs(dot(direction, surface.normal));
                  const afterSlope = dot(outgoing, height) / Math.abs(dot(outgoing, surface.normal));
                  assert.ok(Math.abs(afterSlope - beforeSlope + 0.1 / surface.rule.focalLengthMm) < 1e-9);
                  break;
                }
                case "diffract":
                  assert.equal(hit.outgoing.length, 2);
                  assert.ok(Math.abs(hit.outgoing[1].power - power * surface.rule.efficiency) < 1e-9);
                  near(hit.outgoing[0].direction, direction);
                  near(hit.outgoing[1].direction, normalize(add(direction, scale(surface.rule.acousticAxis, surface.rule.orderShift))));
                  assert.ok(Math.abs(total - power) < 1e-9);
                  break;
                // A beam with no size has no wavelength to sort or double.
                case "dichroic":
                case "double":
                case "pass":
                case "faraday":
                  assert.ok(Math.abs(total - power) < 1e-9);
                  near(hit.outgoing[0].direction, direction);
                  break;
                case "polarizer": {
                  const axis = normalize(add(surface.rule.axis, scale(direction, -dot(surface.rule.axis, direction))));
                  const amplitude = fieldComponent(field, axis);
                  const expectedPower = power * (amplitude.re ** 2 + amplitude.im ** 2);
                  assert.ok(Math.abs(total - expectedPower) < 1e-9);
                  assert.ok(total < power);
                  if (hit.outgoing.length) near(hit.outgoing[0].direction, direction);
                  break;
                }
                default: {
                  const exhaustive: never = surface.rule;
                  throw new Error(`Uncovered surface rule: ${exhaustive}`);
                }
              }
              // A split retraces direction via one branch, not the original power;
              // absorption and driven diffraction are not invertible operations.
              if (["pass", "reflect", "split", "thin-lens"].includes(surface.rule.kind)) {
                for (const branch of hit.outgoing) {
                  const back = interact(surface, {
                    originMm: add(hitMm, scale(branch.direction, 30)),
                    direction: scale(branch.direction, -1), power: branch.power,
                  });
                  assert.ok(back);
                  near(back.hitMm, hitMm);
                  assert.ok(back.outgoing.some((entry) => length(add(entry.direction, direction)) < 1e-8), `${type} failed to retrace direction`);
                  if (surface.rule.kind !== "split") assert.ok(Math.abs(back.outgoing[0].power - power) < 1e-9);
                }
              }
              const outsideMm = local.aperture.kind === "rect" ? local.aperture.widthMm / 2 + 1 : local.aperture.radiusMm + 1;
              const outside = add(surface.positionMm, scale(tangent, outsideMm));
              assert.equal(interact(surface, { ...beam, originMm: add(outside, scale(direction, -30)) }), null);
            }
          }
        },
      ), { numRuns: 100 });
    });
  }
});

function near(actual: Vec3, expected: Vec3): void {
  assert.ok(length(add(actual, scale(expected, -1))) < 1e-8, `${actual} differs from ${expected}`);
}
