import { Matrix4, Quaternion } from "three";
import { compose, fromYawDeg, invert, toYawPitchRollDeg, type Quat } from "./quaternion.ts";

/** Cancel the head's pitch and roll about its optical centre, keeping the stand on the table. */
export function componentStandMatrix(orientation: Quat, heightMm: number, referenceXMm: number): Matrix4 {
  const yaw = fromYawDeg(toYawPitchRollDeg(orientation).yawDeg);
  const correction = compose(invert(orientation), yaw);
  return new Matrix4().makeTranslation(referenceXMm, heightMm, 0)
    .multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion(...correction)))
    .multiply(new Matrix4().makeTranslation(-referenceXMm, -heightMm, 0));
}
