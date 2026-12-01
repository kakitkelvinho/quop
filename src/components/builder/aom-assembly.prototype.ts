import { makeSurface, type Surface } from "./surface.ts";

export const AOM_ASSEMBLY_LENGTH_MM = 180;
export const AOM_ASSEMBLY_HEIGHT_MM = 56;
export const AOM_ASSEMBLY_WIDTH_MM = 120;
export const AOM_DEFLECTION_DEG = 8;
export const AOM_SPLIT_X_MM = 100;
export const AOM_SIDE_X_MM = 50;
export const AOM_ANGLED_PORT_Z_MM = (AOM_ASSEMBLY_LENGTH_MM - AOM_SPLIT_X_MM) * Math.tan(AOM_DEFLECTION_DEG * Math.PI / 180);

// Fixed directions describe the assembly's appearance, not RF-dependent diffraction.
export function aomAssemblySurfaces(doublePass: boolean): Surface[] {
  const port = (positionMm: [number, number, number], normal: [number, number, number] = [1, 0, 0]) => makeSurface({
    positionMm, normal, aperture: { kind: "circle", radiusMm: 5 }, rule: { kind: "pass" },
  });
  if (doublePass) {
    return [
      port([0, 0, 0]),
      makeSurface({ positionMm: [AOM_SIDE_X_MM, 0, 0], normal: [Math.SQRT1_2, 0, -Math.SQRT1_2], aperture: { kind: "circle", radiusMm: 8 }, rule: { kind: "reflect" } }),
      // The enclosed return optics rotate linear polarization before the side pickoff.
      makeSurface({ positionMm: [AOM_SIDE_X_MM, 0, 40], normal: [0, 0, 1], aperture: { kind: "circle", radiusMm: 5 }, rule: { kind: "pass", waveplate: { axis: [Math.SQRT1_2, Math.SQRT1_2, 0], retardanceRad: Math.PI } } }),
      port([AOM_SIDE_X_MM, 0, AOM_ASSEMBLY_WIDTH_MM / 2], [0, 0, 1]),
    ];
  }
  const halfAngle = AOM_DEFLECTION_DEG * Math.PI / 360;
  return [
    port([0, 0, 0]),
    makeSurface({ positionMm: [AOM_SPLIT_X_MM, 0, 0], normal: [Math.sin(halfAngle), 0, -Math.cos(halfAngle)], aperture: { kind: "circle", radiusMm: 8 }, rule: { kind: "split", transmittance: .5, reflectance: .5 } }),
    port([AOM_ASSEMBLY_LENGTH_MM, 0, 0]),
    port([AOM_ASSEMBLY_LENGTH_MM, 0, AOM_ANGLED_PORT_Z_MM]),
  ];
}
