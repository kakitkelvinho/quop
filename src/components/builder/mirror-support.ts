import { compose, fromYawDeg, invert, rotate, toYawPitchRollDeg, type Quat, type Vec3 } from "./quaternion.ts";

export const MIRROR_FRAME_HALF_MM = 23;
export const MIRROR_FRAME_ARM_MM = 14;
export const MIRROR_FRAME_BEVEL_MM = 1.4;
export const MIRROR_FRAME_DEPTH_MM = 11;
export const MIRROR_FRAME_X_MM = -5;
export const MIRROR_SIDE_POST_MM = 36;

export function mirrorSupport(orientation: Quat, heightMm: number) {
  const angles = toYawPitchRollDeg(orientation);
  const tilt = compose(invert(fromYawDeg(angles.yawDeg)), orientation);
  const joint = Math.abs(angles.pitchDeg) > 1e-6 || Math.abs(angles.rollDeg) > 1e-6;
  if (!joint) {
    const topMm: Vec3 = [0, heightMm - MIRROR_FRAME_HALF_MM - MIRROR_FRAME_BEVEL_MM, 0];
    return { topMm, mountContactMm: topMm, joint };
  }
  const cornerMm = MIRROR_FRAME_HALF_MM - MIRROR_FRAME_ARM_MM / 2;
  // Choose the back-frame corner furthest from the light; the bracket stays on that side.
  const contactsMm = [[-cornerMm, -cornerMm], [-cornerMm, cornerMm], [cornerMm, cornerMm]]
    .map(([y, z]) => rotate(tilt, [MIRROR_FRAME_X_MM - MIRROR_FRAME_DEPTH_MM, y, z]));
  const contactMm = contactsMm.reduce((best, point) => {
    const furtherMm = Math.abs(point[2]) - Math.abs(best[2]);
    return furtherMm > 1e-8 || (Math.abs(furtherMm) <= 1e-8 && point[1] < best[1]) ? point : best;
  });
  const mountContactMm: Vec3 = [contactMm[0], heightMm + contactMm[1], contactMm[2]];
  const topMm: Vec3 = [contactMm[0], mountContactMm[1], Math.sign(contactMm[2]) * MIRROR_SIDE_POST_MM];
  return { topMm, mountContactMm, joint };
}
