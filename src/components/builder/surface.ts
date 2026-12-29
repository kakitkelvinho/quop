/**
 * Surfaces: the places on a Component where light can meet it (ADR 0002, #359).
 * Pure: no React, no three.js, and every function returns new values, so the
 * trace can be rerun on every frame of a drag, cached, or moved off the main thread.
 *
 * A Surface lives in its Component's frame; `placeSurface` carries it to the Table.
 * Millimetres throughout, and `power` is a fraction of the laser's output.
 */

import { add, cross, dot, length, normalize, type Quat, rotate, scale, type Vec3 } from "./quaternion.ts";
import { doubled, throughThinLens, wavelengthNm, type GaussianBeam } from "./gaussian-beam.ts";
import type { Jones } from "./jones.ts";
import { doubledFields, faradayField, mirrorField, pbsFields, polarizerField, transportField, waveplateField, type Field } from "./polarization.ts";

export type Aperture =
  | { kind: "circle"; radiusMm: number }
  /**
   * Half a disc cut along a diameter. The cut is `edgeMm` from the surface's position toward `edgeAxis`,
   * which lies in the surface's plane; the glass is on the near side of it.
   */
  | { kind: "half-disc"; radiusMm: number; edgeMm: number; edgeAxis: Vec3 }
  // widthAxis lies in the surface's plane; the height runs along normal × widthAxis.
  | { kind: "rect"; widthMm: number; heightMm: number; widthAxis: Vec3 };

export type SurfaceRule =
  | { kind: "block" }
  | { kind: "pass"; jones?: Jones; waveplate?: { axis: Vec3; retardanceRad: number } }
  | { kind: "polarizer"; axis: Vec3 }
  | { kind: "faraday"; magneticAxis: Vec3; angleDeg: number }
  | { kind: "reflect"; phaseDeg?: number }
  | { kind: "isolator"; jones: Jones }
  | { kind: "thin-lens"; focalLengthMm: number }
  /**
   * An acousto-optic crystal. Light that is not diffracted goes straight on;
   * `efficiency` of it leaves as the first order, its direction shifted by
   * `orderShift` along `acousticAxis` (the tangent of the angle between the orders, for a beam square to it) (momentum conservation: k' = k + K, so a
   * beam sent back along the first order is shifted again and leaves along the input).
   */
  | { kind: "diffract"; acousticAxis: Vec3; orderShift: number; efficiency: number }
  // An ideal edge: light at the cutoff counts as longer.
  | { kind: "dichroic"; cutoffNm: number; passes: "longer" | "shorter"; phaseDeg?: number }
  | { kind: "double"; axis: Vec3; efficiency: number }
  // R and T are power fractions; R + T = 1 when lossless, less when the surface absorbs.
  | { kind: "split"; reflectance: number; transmittance: number; polarizing?: true };

export type Surface = {
  positionMm: Vec3;
  /** Unit length. Which way it points is no matter: every rule reads it only as a line. */
  normal: Vec3;
  aperture: Aperture;
  rule: SurfaceRule;
  extraPathMm?: number;
};

/** One traced beam at one point: where it starts, which way it goes (unit), and how much of the laser's power it carries. */
export type TracedBeam = {
  originMm: Vec3;
  direction: Vec3;
  power: number;
  field?: Field;
  /** its size and curvature at `originMm`; a beam made without one is only a line */
  gaussian?: GaussianBeam;
};

export type Pose = { positionMm: Vec3; orientation: Quat };

export type Hit = { hitMm: Vec3; outgoing: TracedBeam[] };

// A beam that starts on a surface must not hit that surface again at t = 0.
const MIN_TRAVEL_MM = 1e-9;
const PARALLEL = 1e-12;
const UNIT_TOLERANCE = 1e-9;

function subtract(a: Vec3, b: Vec3): Vec3 {
  return add(a, scale(b, -1));
}

/** Checks what the types can't say: unit normal, an in-plane unit widthAxis, positive sizes, powers in [0, 1]. */
export function makeSurface(surface: Surface): Surface {
  const { normal, aperture, rule } = surface;
  if (Math.abs(length(normal) - 1) > UNIT_TOLERANCE) throw new Error("surface normal must have unit length");
  if (aperture.kind === "circle") {
    if (!(aperture.radiusMm > 0)) throw new Error("aperture radius must be positive");
  } else if (aperture.kind === "half-disc") {
    if (!(aperture.edgeMm > 0 && aperture.edgeMm < aperture.radiusMm)) throw new Error("a half-disc's position must lie on its glass");
    if (Math.abs(length(aperture.edgeAxis) - 1) > UNIT_TOLERANCE) throw new Error("edgeAxis must have unit length");
    if (Math.abs(dot(aperture.edgeAxis, normal)) > UNIT_TOLERANCE) throw new Error("edgeAxis must lie in the surface's plane");
  } else {
    if (!(aperture.widthMm > 0 && aperture.heightMm > 0)) throw new Error("aperture sides must be positive");
    if (Math.abs(length(aperture.widthAxis) - 1) > UNIT_TOLERANCE) throw new Error("widthAxis must have unit length");
    if (Math.abs(dot(aperture.widthAxis, normal)) > UNIT_TOLERANCE) throw new Error("widthAxis must lie in the surface's plane");
  }
  if (rule.kind === "split") {
    const { reflectance: r, transmittance: t } = rule;
    if (!(r >= 0 && t >= 0 && r + t <= 1 + UNIT_TOLERANCE)) throw new Error("split needs R, T ≥ 0 and R + T ≤ 1");
  }
  if (rule.kind === "reflect" && rule.phaseDeg !== undefined && !Number.isFinite(rule.phaseDeg)) {
    throw new Error("mirror phase must be finite");
  }
  const transverseAxis = rule.kind === "pass" ? rule.waveplate?.axis : rule.kind === "polarizer" || rule.kind === "double" ? rule.axis : undefined;
  if (transverseAxis && (Math.abs(length(transverseAxis) - 1) > UNIT_TOLERANCE || Math.abs(dot(transverseAxis, normal)) > UNIT_TOLERANCE)) {
    throw new Error("optic axis must be unit length and transverse to its normal");
  }
  if (rule.kind === "diffract") {
    const { acousticAxis, orderShift, efficiency } = rule;
    if (Math.abs(length(acousticAxis) - 1) > UNIT_TOLERANCE || Math.abs(dot(acousticAxis, normal)) > UNIT_TOLERANCE) {
      throw new Error("acoustic axis must be unit length and transverse to its normal");
    }
    if (!(Number.isFinite(orderShift) && orderShift >= 0 && orderShift < 1)) throw new Error("order shift must be a non-negative tangent below 1, an angle under 45°");
    if (!(efficiency >= 0 && efficiency <= 1)) throw new Error("diffraction efficiency must be in [0, 1]");
  }
  if (rule.kind === "dichroic" && !(rule.cutoffNm > 0 && Number.isFinite(rule.cutoffNm))) {
    throw new Error("dichroic cutoff must be a positive wavelength");
  }
  if (rule.kind === "double" && !(rule.efficiency >= 0 && rule.efficiency <= 1)) {
    throw new Error("doubling efficiency must be in [0, 1]");
  }
  if (rule.kind === "pass" && rule.waveplate && !Number.isFinite(rule.waveplate.retardanceRad)) {
    throw new Error("waveplate retardance must be finite");
  }
  if (rule.kind === "faraday" && (Math.abs(length(rule.magneticAxis) - 1) > UNIT_TOLERANCE || Math.abs(Math.abs(dot(rule.magneticAxis, normal)) - 1) > UNIT_TOLERANCE || !Number.isFinite(rule.angleDeg))) {
    throw new Error("Faraday axis and angle must be finite and aligned to its normal");
  }
  if (rule.kind === "thin-lens" && !(rule.focalLengthMm > 0 && Number.isFinite(rule.focalLengthMm))) {
    throw new Error("thin lens needs a finite positive focal length");
  }
  if (surface.extraPathMm !== undefined && !(surface.extraPathMm >= 0 && Number.isFinite(surface.extraPathMm))) {
    throw new Error("extra path must be finite and non-negative");
  }
  return surface;
}

/** The surface where its Component stands: its position and axes turned by the orientation, then moved. */
export function placeSurface(surface: Surface, pose: Pose): Surface {
  const { aperture } = surface;
  const { rule } = surface;
  const placedRule: SurfaceRule = rule.kind === "pass" && rule.waveplate
    ? { ...rule, waveplate: { ...rule.waveplate, axis: rotate(pose.orientation, rule.waveplate.axis) } }
    : rule.kind === "polarizer" || rule.kind === "double" ? { ...rule, axis: rotate(pose.orientation, rule.axis) }
    : rule.kind === "faraday" ? { ...rule, magneticAxis: rotate(pose.orientation, rule.magneticAxis) }
    : rule.kind === "diffract" ? { ...rule, acousticAxis: rotate(pose.orientation, rule.acousticAxis) }
    : rule;
  return {
    ...surface,
    positionMm: add(pose.positionMm, rotate(pose.orientation, surface.positionMm)),
    normal: rotate(pose.orientation, surface.normal),
    aperture:
      aperture.kind === "rect" ? { ...aperture, widthAxis: rotate(pose.orientation, aperture.widthAxis) }
      : aperture.kind === "half-disc" ? { ...aperture, edgeAxis: rotate(pose.orientation, aperture.edgeAxis) }
      : aperture,
    rule: placedRule,
  };
}

function withinAperture(surface: Surface, hitMm: Vec3): boolean {
  const local = subtract(hitMm, surface.positionMm);
  const { aperture } = surface;
  if (aperture.kind === "circle") return length(local) <= aperture.radiusMm;
  if (aperture.kind === "half-disc") {
    const { edgeAxis, edgeMm, radiusMm } = aperture;
    return dot(local, edgeAxis) <= edgeMm && length(subtract(local, scale(edgeAxis, edgeMm))) <= radiusMm;
  }
  const heightAxis = cross(surface.normal, aperture.widthAxis);
  return Math.abs(dot(local, aperture.widthAxis)) <= aperture.widthMm / 2 && Math.abs(dot(local, heightAxis)) <= aperture.heightMm / 2;
}

/** Where the beam first meets the surface's aperture, or null if it misses, grazes parallel, or points away. */
export function intersect(surface: Surface, beam: TracedBeam): Vec3 | null {
  const along = dot(beam.direction, surface.normal);
  if (Math.abs(along) < PARALLEL) return null;
  const t = dot(subtract(surface.positionMm, beam.originMm), surface.normal) / along;
  if (t <= MIN_TRAVEL_MM) return null;
  const hitMm = add(beam.originMm, scale(beam.direction, t));
  return withinAperture(surface, hitMm) ? hitMm : null;
}

/**
 * How far the beam's centre line passes from a half-disc's straight edge, square to the beam, in mm:
 * positive on the glass, negative on the open side, null when the edge is out of its reach.
 */
export function edgeClearance(surface: Surface, beam: TracedBeam): { clearanceMm: number; travelMm: number } | null {
  const { aperture } = surface;
  if (aperture.kind !== "half-disc") return null;
  const along = dot(beam.direction, surface.normal);
  if (Math.abs(along) < PARALLEL) return null;
  const travelMm = dot(subtract(surface.positionMm, beam.originMm), surface.normal) / along;
  if (travelMm <= MIN_TRAVEL_MM) return null;
  const local = subtract(add(beam.originMm, scale(beam.direction, travelMm)), surface.positionMm);
  const edgeLine = cross(surface.normal, aperture.edgeAxis);
  if (Math.abs(dot(local, edgeLine)) > aperture.radiusMm) return null;
  const across = cross(beam.direction, edgeLine);
  // The edge line and the beam are two lines in space; tilting the glass brings them closer.
  const foreshortening = Math.abs(dot(aperture.edgeAxis, across)) / length(across);
  return { clearanceMm: (aperture.edgeMm - dot(local, aperture.edgeAxis)) * foreshortening, travelMm };
}

/** d − 2(d·n)n. Even in n, so the side the beam arrives from doesn't matter. */
export function reflectDirection(direction: Vec3, normal: Vec3): Vec3 {
  return normalize(add(direction, scale(normal, -2 * dot(direction, normal))));
}

/** Whether a dichroic reflects this light. Light with no wavelength passes. */
export function dichroicReflects(rule: Extract<SurfaceRule, { kind: "dichroic" }>, gaussian: GaussianBeam | undefined): boolean {
  if (!gaussian) return false;
  const longer = wavelengthNm(gaussian) >= rule.cutoffNm - 1e-6;
  return longer !== (rule.passes === "longer");
}

/** What a rule does to one beam arriving at `hitMm`: zero, one or two beams leave from there. */
export function applyRule(rule: SurfaceRule, normal: Vec3, beam: TracedBeam, hitMm: Vec3, centreMm: Vec3 = hitMm): TracedBeam[] {
  const leaving = (direction: Vec3, fraction: number, field = beam.field, gaussian = beam.gaussian): TracedBeam => ({
    originMm: hitMm,
    direction,
    power: beam.power * fraction,
    ...(field ? { field } : {}),
    ...(gaussian ? { gaussian } : {}),
  });
  switch (rule.kind) {
    case "block":
      return [];
    case "pass":
      return [leaving(beam.direction, 1, beam.field && rule.waveplate
        ? waveplateField(beam.field, beam.direction, rule.waveplate.axis, rule.waveplate.retardanceRad)
        : beam.field)];
    case "polarizer": {
      if (!beam.field) return [leaving(beam.direction, 1)];
      const result = polarizerField(beam.field, beam.direction, rule.axis);
      return result.field ? [leaving(beam.direction, result.fraction, result.field)] : [];
    }
    case "faraday":
      return [leaving(beam.direction, 1, beam.field
        ? faradayField(beam.field, beam.direction, rule.magneticAxis, rule.angleDeg)
        : undefined)];
    case "isolator":
      return dot(beam.direction, normal) > 0 ? [leaving(beam.direction, 1)] : [];
    case "reflect":
      return [leaving(reflectDirection(beam.direction, normal), 1, beam.field
        ? mirrorField(beam.field, beam.direction, reflectDirection(beam.direction, normal), normal, rule.phaseDeg)
        : undefined)];
    case "dichroic": {
      if (!dichroicReflects(rule, beam.gaussian)) return [leaving(beam.direction, 1)];
      return applyRule({ kind: "reflect", phaseDeg: rule.phaseDeg }, normal, beam, hitMm, centreMm);
    }
    case "double": {
      if (!beam.field || !beam.gaussian) return [leaving(beam.direction, 1)];
      const { rest, harmonic } = doubledFields(beam.field, beam.direction, rule.axis, rule.efficiency);
      return [
        ...(rest ? [leaving(beam.direction, rest.fraction, rest.field)] : []),
        ...(harmonic ? [leaving(beam.direction, harmonic.fraction, harmonic.field, doubled(beam.gaussian))] : []),
      ];
    }
    case "thin-lens": {
      const displacement = subtract(hitMm, centreMm);
      const bend = Math.abs(dot(beam.direction, normal)) / rule.focalLengthMm;
      const direction = normalize(add(beam.direction, scale(displacement, -bend)));
      return [leaving(direction, 1, beam.field ? transportField(beam.field, beam.direction, direction) : undefined,
        beam.gaussian && throughThinLens(beam.gaussian, rule.focalLengthMm))];
    }
    case "diffract": {
      const first = normalize(add(beam.direction, scale(rule.acousticAxis, rule.orderShift)));
      return [
        ...(rule.efficiency < 1 ? [leaving(beam.direction, 1 - rule.efficiency)] : []),
        ...(rule.efficiency > 0 ? [leaving(first, rule.efficiency, beam.field ? transportField(beam.field, beam.direction, first) : undefined)] : []),
      ];
    }
    case "split": {
      if (rule.polarizing && beam.field) {
        const reflected = reflectDirection(beam.direction, normal);
        const result = pbsFields(beam.field, beam.direction, normal);
        return [
          ...(result.through ? [leaving(beam.direction, result.through.fraction, result.through.field)] : []),
          ...(result.reflected ? [leaving(reflected, result.reflected.fraction, result.reflected.field)] : []),
        ];
      }
      // A branch with no power isn't a beam; dropping it keeps "two outgoing" meaning two.
      const branches = [
        { direction: beam.direction, fraction: rule.transmittance, field: beam.field },
        { direction: reflectDirection(beam.direction, normal), fraction: rule.reflectance, field: beam.field
          ? mirrorField(beam.field, beam.direction, reflectDirection(beam.direction, normal), normal)
          : undefined },
      ];
      return branches.filter((b) => b.fraction > 0).map((b) => leaving(b.direction, b.fraction, b.field));
    }
  }
}

/** The beam meets the surface: null if it misses the aperture, otherwise where and what leaves. */
export function interact(surface: Surface, beam: TracedBeam): Hit | null {
  const hitMm = intersect(surface, beam);
  if (hitMm === null) return null;
  return { hitMm, outgoing: applyRule(surface.rule, surface.normal, beam, hitMm, surface.positionMm) };
}

/** The same light travelling the other way along the same line. */
export function reverse(beam: TracedBeam): TracedBeam {
  return { ...beam, direction: scale(beam.direction, -1) };
}
