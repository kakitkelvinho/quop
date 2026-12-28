// The hitbox round each part. Many parts are drawn a few pixels wide, such as a periscope's post
// on a phone, so a press that lands close by counts as a press on the part.

/** How far from a part's drawn shape, in screen pixels, a press still lands on it: a fingertip covers about 48 px. */
export const TOUCH_REACH_PX = 24;
/** The same for a mouse, whose pointer is exact. */
export const MOUSE_REACH_PX = 10;

const RING_STEP_PX = 4;
/** The widest gap between two looks on one ring, so a post a few pixels wide can't slip between them. */
const LOOK_GAP_PX = 6;

/** How far a press on bare table reaches for a part. */
export function reachPx(pointerType: string): number {
  return pointerType === "touch" ? TOUCH_REACH_PX : MOUSE_REACH_PX;
}

/**
 * How far a press on a beam reaches. A finger can't tell a beam from the part it runs into, but half
 * its reach leaves the middle of a leg to the beam; a mouse can, so it reaches for nothing.
 */
export function reachFromBeamPx(pointerType: string): number {
  return pointerType === "touch" ? TOUCH_REACH_PX / 2 : 0;
}

/**
 * The part nearest a press: looks at the press itself, then on wider and wider rings round it, so
 * where the hitboxes of two parts overlap the nearer one gets the press.
 */
export function nearestPart(
  partAt: (x: number, y: number) => string | null,
  x: number,
  y: number,
  reach: number,
): string | null {
  const under = partAt(x, y);
  if (under) return under;
  for (let radius = RING_STEP_PX; radius <= reach; radius += RING_STEP_PX) {
    const looks = Math.max(8, Math.ceil((2 * Math.PI * radius) / LOOK_GAP_PX));
    for (let look = 0; look < looks; look++) {
      const angle = (look / looks) * 2 * Math.PI;
      const found = partAt(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
      if (found) return found;
    }
  }
  return null;
}

/** How far behind a beam's unseen sleeve, mm, a part still counts as the one the beam runs through. */
const THROUGH_BEAM_MM = 40;

type PressHit = { distance: number; eventObject: { userData: Record<string, unknown> } };

/** The press on a beam also meets a part the beam runs through or into there, so it belongs to the part. */
export function partInBeam(hits: PressHit[], beamDistanceMm: number): boolean {
  return hits.some(({ distance, eventObject }) =>
    typeof eventObject.userData.partId === "string" && distance - beamDistanceMm <= THROUGH_BEAM_MM);
}
