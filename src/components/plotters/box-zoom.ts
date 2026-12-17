/** A drag shorter than this, along one axis, leaves that axis as it was. */
export const MIN_BOX_PX = 6;

export type ZoomMode = "box" | "x" | "y";

export function zoomAxes(mode: ZoomMode, control: boolean): { x: boolean; y: boolean } {
  if (mode === "box") return { x: true, y: true };
  const axis = control ? (mode === "x" ? "y" : "x") : mode;
  return { x: axis === "x", y: axis === "y" };
}

export function boxZoomAxes(dxPx: number, dyPx: number, mode: ZoomMode, control: boolean): { x: boolean; y: boolean } {
  const axes = zoomAxes(mode, control);
  return {
    x: axes.x && Math.abs(dxPx) >= MIN_BOX_PX,
    y: axes.y && Math.abs(dyPx) >= MIN_BOX_PX,
  };
}
