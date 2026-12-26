/** Where a legend entry is drawn, in the plot's CSS pixels. */
export type LegendBox = { left: number; top: number; width: number; height: number };

/** The site's `--touch-target`, for boxes laid out in script. */
export const TOUCH_TARGET_PX = 48;

/**
 * Grows each entry's box to a finger's height about its own middle. Between
 * two rows it stops halfway, so a tap on a drawn name never lands on the
 * entry above or below it.
 */
export function fingerSizedBoxes(boxes: LegendBox[], minHeightPx: number): LegendBox[] {
  return boxes.map((box) => {
    const middle = box.top + box.height / 2;
    const half = Math.max(box.height, minHeightPx) / 2;
    let top = middle - half;
    let bottom = middle + half;
    for (const other of boxes) {
      const otherMiddle = other.top + other.height / 2;
      if (other.top + other.height <= box.top) top = Math.max(top, (otherMiddle + middle) / 2);
      if (other.top >= box.top + box.height) bottom = Math.min(bottom, (otherMiddle + middle) / 2);
    }
    return { left: box.left, width: box.width, top, height: bottom - top };
  });
}
