export type ExportFormat = "png" | "svg" | "pdf";

export const EXPORT_FORMATS: readonly ExportFormat[] = ["png", "svg", "pdf"];

/**
 * The save options a format uses. High quality triples a PNG's pixels; SVG and
 * PDF are vector, so it would do nothing there. All three draw the white
 * background.
 */
export function exportOptions(format: ExportFormat) {
  return { highQuality: format === "png", whiteBackground: true };
}
