/** What a touch drag shows above the finger (#482): the pressed part's snapped position. */
export type DragReadout = {
  /** the finger, client px */
  clientX: number;
  clientY: number;
  xMm: number;
  zMm: number;
  /** the part is locked onto the beam line between its neighbours */
  onBeamLine: boolean;
};

/** A length for the readout: at most one decimal, with a true minus sign. */
export function formatMm(valueMm: number): string {
  const rounded = Math.round(valueMm * 10) / 10;
  return `${rounded === 0 ? 0 : rounded}`.replace("-", "−");
}

export function readoutText(xMm: number, zMm: number): string {
  return `X ${formatMm(xMm)} mm · Z ${formatMm(zMm)} mm`;
}

/** Where the badge goes: centred on the finger, its foot above it, kept inside the viewport. */
export const READOUT_GAP_PX = 64;
export const READOUT_MARGIN_PX = 8;

export function readoutPlacement(
  finger: { clientX: number; clientY: number },
  badge: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number } {
  const clamp = (value: number, size: number, room: number) =>
    Math.max(READOUT_MARGIN_PX, Math.min(value, room - size - READOUT_MARGIN_PX));
  return {
    left: clamp(finger.clientX - badge.width / 2, badge.width, viewport.width),
    top: clamp(finger.clientY - READOUT_GAP_PX - badge.height, badge.height, viewport.height),
  };
}
