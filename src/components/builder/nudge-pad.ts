import { axisArrows, type Quaternion } from "./axis-arrows.ts";

export type NudgeButton = {
  label: "+X" | "−X" | "+Z" | "−Z";
  /** the step along the table, in grid steps */
  dx: number;
  dz: number;
  /** where the arrow points on screen, degrees clockwise from right, in the view as it is turned now */
  arrowDeg: number;
};

/** The four Nudge buttons, left to right in the order −X, −Z, +Z, +X. */
export function nudgeButtons(camera: Quaternion): NudgeButton[] {
  const arrows = axisArrows(camera);
  const deg = (axis: "x" | "z", sign: 1 | -1) => {
    const { dx, dy } = arrows.find((arrow) => arrow.axis === axis)!;
    return Math.round((Math.atan2(sign * dy, sign * dx) * 180) / Math.PI);
  };
  return [
    { label: "−X", dx: -1, dz: 0, arrowDeg: deg("x", -1) },
    { label: "−Z", dx: 0, dz: -1, arrowDeg: deg("z", -1) },
    { label: "+Z", dx: 0, dz: 1, arrowDeg: deg("z", 1) },
    { label: "+X", dx: 1, dz: 0, arrowDeg: deg("x", 1) },
  ];
}
