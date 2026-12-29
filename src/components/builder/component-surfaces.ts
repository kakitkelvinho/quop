import {
  BEAM_CUBE_EDGE_MM,
  CAMERA_OPENING_RADIUS_MM,
  AOM_CRYSTAL,
  DELAY_RAIL_DROP_MM,
  EOM_SIDE,
  NONLINEAR_CRYSTAL_MM,
  FC_TIP_RADIUS_MM,
  OPTIC_DIAMETER_MM,
  PD_CHIP_SIDE_MM,
  SPECTROMETER_PORT_RADIUS_MM,
} from "./model-dimensions.ts";
import { rotator, waveplate } from "./jones.ts";
import { normalize } from "./quaternion.ts";
import { makeSurface, type Surface } from "./surface.ts";

const opticRadiusMm = OPTIC_DIAMETER_MM / 2;
const cubeHalfMm = BEAM_CUBE_EDGE_MM / 2;
const diagonal = Math.SQRT1_2;

export function mirrorSurfaces(phaseDeg = 0): Surface[] {
  return [makeSurface({
    positionMm: [0, 0, 0], normal: [1, 0, 0],
    aperture: { kind: "circle", radiusMm: opticRadiusMm }, rule: { kind: "reflect", phaseDeg },
  })];
}

/** From a D mirror's Reference point, the middle of its glass, to its straight edge. */
export const D_MIRROR_EDGE_MM = opticRadiusMm / 2;

/** Half a 1" mirror. `edgeSide` 1 puts its straight edge toward local +z, the left seen facing the glass. */
export function dMirrorSurfaces(edgeSide: 1 | -1, phaseDeg = 0): Surface[] {
  return [makeSurface({
    positionMm: [0, 0, 0], normal: [1, 0, 0],
    aperture: { kind: "half-disc", radiusMm: opticRadiusMm, edgeMm: D_MIRROR_EDGE_MM, edgeAxis: [0, 0, edgeSide] },
    rule: { kind: "reflect", phaseDeg },
  })];
}

/**
 * An RS99-style periscope's two mirrors, in its frame: light arrives along
 * local −x at the lower one, at the origin, which turns it straight up (or down,
 * for a negative rise) to the top one, `riseMm` above. That one sends it on
 * level, `turnDeg` counter-clockwise from straight on (local −x). Each normal
 * bisects the reflection it makes, n ∝ d_out − d_in.
 */
export function periscopeSurfaces(riseMm: number, turnDeg: number): Surface[] {
  const vertical = Math.sign(riseMm) || 1;
  const turn = (turnDeg * Math.PI) / 180;
  const out: [number, number, number] = [-Math.cos(turn), 0, Math.sin(turn)];
  const mirror = (positionMm: [number, number, number], normal: [number, number, number]) => makeSurface({
    positionMm, normal: normalize(normal),
    aperture: { kind: "circle", radiusMm: opticRadiusMm }, rule: { kind: "reflect" },
  });
  return [
    mirror([0, 0, 0], [1, vertical, 0]),
    mirror([0, riseMm, 0], [out[0], -vertical, out[2]]),
  ];
}

export function dichroicSurfaces(cutoffNm: number, passes: "longer" | "shorter", phaseDeg = 0): Surface[] {
  return circularSurface(opticRadiusMm, { kind: "dichroic", cutoffNm, passes, phaseDeg });
}

export function beamCubeSurfaces(polarizing = false): Surface[] {
  const face = (x: number): Surface => makeSurface({
    positionMm: [x, 0, 0], normal: [1, 0, 0],
    aperture: { kind: "rect", widthMm: BEAM_CUBE_EDGE_MM, heightMm: BEAM_CUBE_EDGE_MM, widthAxis: [0, 0, 1] },
    rule: { kind: "pass" },
  });
  return [
    face(-cubeHalfMm), face(cubeHalfMm),
    makeSurface({
      positionMm: [0, 0, 0], normal: [diagonal, 0, -diagonal],
      aperture: { kind: "rect", widthMm: BEAM_CUBE_EDGE_MM * Math.SQRT2, heightMm: BEAM_CUBE_EDGE_MM, widthAxis: [diagonal, 0, diagonal] },
      rule: { kind: "split", reflectance: 0.5, transmittance: 0.5, ...(polarizing ? { polarizing: true as const } : {}) },
    }),
  ];
}

export function lensSurfaces(focalLengthMm: number): Surface[] {
  return [makeSurface({
    positionMm: [0, 0, 0], normal: [1, 0, 0],
    aperture: { kind: "circle", radiusMm: opticRadiusMm }, rule: { kind: "thin-lens", focalLengthMm },
  })];
}

export function detectorSurfaces(kind: "photodiode" | "camera" | "spectrometer" | "single-photon-detector"): Surface[] {
  const aperture = kind === "photodiode"
    ? { kind: "rect" as const, widthMm: PD_CHIP_SIDE_MM, heightMm: PD_CHIP_SIDE_MM, widthAxis: [0, 0, 1] as [number, number, number] }
    : { kind: "circle" as const, radiusMm: {
      camera: CAMERA_OPENING_RADIUS_MM,
      spectrometer: SPECTROMETER_PORT_RADIUS_MM,
      "single-photon-detector": FC_TIP_RADIUS_MM,
    }[kind] };
  return [makeSurface({ positionMm: [0, 0, 0], normal: [1, 0, 0], aperture, rule: { kind: "block" } })];
}

export function noSurfaces(): Surface[] {
  return [];
}

export function circularSurface(radiusMm: number, rule: Surface["rule"] = { kind: "pass" }, extraPathMm?: number): Surface[] {
  return [makeSurface({ positionMm: [0, 0, 0], normal: [1, 0, 0], aperture: { kind: "circle", radiusMm }, rule, extraPathMm })];
}

export function rectangularSurface(widthMm: number, heightMm: number, rule: Surface["rule"] = { kind: "block" }): Surface[] {
  return [makeSurface({
    positionMm: [0, 0, 0], normal: [1, 0, 0],
    aperture: { kind: "rect", widthMm, heightMm, widthAxis: [0, 0, 1] }, rule,
  })];
}

export const FIBRE_COLLIMATOR_SURFACES = () => circularSurface(4.5);
export const WAVEPLATE_SURFACES = () => circularSurface(opticRadiusMm, { kind: "pass", jones: waveplate(Math.PI, 0), waveplate: { axis: [0, 0, -1], retardanceRad: Math.PI } });
export const QUARTER_WAVEPLATE_SURFACES = () => circularSurface(opticRadiusMm, { kind: "pass", jones: waveplate(Math.PI / 2, 0), waveplate: { axis: [0, 0, -1], retardanceRad: Math.PI / 2 } });
export const POLARIZER_SURFACES = () => circularSurface(opticRadiusMm, { kind: "polarizer", axis: [0, 0, -1] });
export const FARADAY_ROTATOR_SURFACES = (angleDeg: number) => circularSurface(opticRadiusMm, { kind: "faraday", magneticAxis: [1, 0, 0], angleDeg });
export const FILTER_SURFACES = () => circularSurface(12);
export const IRIS_SURFACES = () => circularSurface(5);
export const TRAP_SURFACES = () => circularSurface(6);
export const CAVITY_SURFACES = () => circularSurface(opticRadiusMm, { kind: "split", reflectance: 0.5, transmittance: 0.5 });
export const OBJECTIVE_SURFACES = () => circularSurface(10);
/** The transducer is on the crystal's +z side, so sound travels toward -z and the first order leaves that way: the plane of diffraction is flat on the table. */
export const AOM_SURFACES = (efficiency: number, orderAngleDeg: number) => rectangularSurface(AOM_CRYSTAL[2], AOM_CRYSTAL[1], {
  kind: "diffract", acousticAxis: [0, 0, -1], orderShift: Math.tan(orderAngleDeg * Math.PI / 180), efficiency,
});
export const EOM_SURFACES = () => rectangularSurface(EOM_SIDE, EOM_SIDE, { kind: "pass" });
/** Its axis is level at no roll, along a new laser's polarization. */
export const NONLINEAR_CRYSTAL_SURFACES = (efficiency: number) => rectangularSurface(NONLINEAR_CRYSTAL_MM[2], NONLINEAR_CRYSTAL_MM[1], { kind: "double", axis: [0, 0, -1], efficiency });
export const ISOLATOR_SURFACES = () => circularSurface(3.5, { kind: "isolator", jones: rotator(Math.PI / 4) });
/**
 * A Delay line stands across the line, so light crosses its port along local z (#360).
 * The stage behind the port blocks a Beam that misses it; it is declared after
 * the port so that a Beam through the port, meeting both at once, meets the port.
 */
export function delayLineSurfaces(extraPathMm: number, railMm: number): Surface[] {
  return [
    makeSurface({
      positionMm: [0, 0, 0], normal: [0, 0, 1],
      aperture: { kind: "circle", radiusMm: opticRadiusMm }, rule: { kind: "pass" }, extraPathMm,
    }),
    makeSurface({
      positionMm: [(opticRadiusMm - railMm) / 2, 0, 0], normal: [0, 0, 1],
      aperture: { kind: "rect", widthMm: railMm + opticRadiusMm, heightMm: 2 * DELAY_RAIL_DROP_MM, widthAxis: [1, 0, 0] },
      rule: { kind: "block" },
    }),
  ];
}
export const PARTICLE_SURFACES = (radiusMm: number) => circularSurface(radiusMm, { kind: "block" });
export const SAMPLE_SURFACES = () => circularSurface(opticRadiusMm);
export const BEAM_BLOCK_SURFACES = () => rectangularSurface(50, 26);
export const TIME_TAGGER_SURFACES = () => rectangularSurface(120, 50);
