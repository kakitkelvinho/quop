// quop-engine ships JSDoc types in .js files, which TypeScript doesn't read
// from node_modules. Only the parts the Thin Film tool uses are declared.
declare module "quop-engine" {
  export type Complex = [number, number];
  export type Sample = {
    incident: Complex;
    substrate: Complex;
    layers: { name: string; n: Complex; d_nm: number }[];
  };
  export const stack: {
    MATERIALS: Readonly<Record<string, Complex>>;
    parseSample(spec: unknown): Sample;
    indexOfLayer(sample: Sample, name: string): number;
  };
  export const tmm: {
    reflectance(sample: Sample, lambda_nm: number): number;
    transmittance(sample: Sample, lambda_nm: number): number;
    absorptance(sample: Sample, lambda_nm: number): number;
    fieldAtTop(sample: Sample, index: number, lambda_nm: number): number;
  };
  export const pulse: {
    VITARA: Readonly<{ lambda0_nm: number; fwhm_nm: number; power_W: number; repRate_Hz: number }>;
  };
}
