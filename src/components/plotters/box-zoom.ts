// Which axes a drag across the plot zooms. Pure, so the rule is tested in Node.

/** A drag shorter than this, along one axis, leaves that axis as it was. */
export const MIN_BOX_PX = 6;

/**
 * A box zooms both ways. A drag under MIN_BOX_PX one way is a sweep along the
 * other, so it zooms that axis alone, and Shift locks the drag to x
 * whatever the pointer does in y (a clean x window without a steady hand).
 */
export function boxZoomAxes(dxPx: number, dyPx: number, lockX: boolean): { x: boolean; y: boolean } {
  return {
    x: Math.abs(dxPx) >= MIN_BOX_PX,
    y: !lockX && Math.abs(dyPx) >= MIN_BOX_PX,
  };
}
