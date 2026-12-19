// The LIDT calculator's second answer: how far the beam's fluence sits from
// the optic's laser-induced damage threshold. Pure, so the law can be tested.

import { formatSignificant } from "./format-quantity.ts";

/**
 * The optic's LIDT over the beam's fluence, in the same unit (J/cm²): above 1
 * the fluence is below the threshold, with that much to spare. Null unless
 * both are positive numbers.
 */
export function damageMargin(lidt: number | null, fluence: number): number | null {
  if (lidt === null || !Number.isFinite(lidt) || lidt <= 0) return null;
  if (!Number.isFinite(fluence) || fluence <= 0) return null;
  return lidt / fluence;
}

/** The margin as the page says it: "3.2×" below threshold, or "1.8×" above it. */
export function describeMargin(margin: number): { factor: string; side: "below" | "above" | "at" } {
  const side = margin > 1 ? "below" : margin < 1 ? "above" : "at";
  const factor = side === "above" ? 1 / margin : margin;
  const text = formatSignificant(factor, 2);
  // two figures can round a margin just off 1 to "1.0", which would read as "at"
  return { factor: `${text}×`, side: side === "at" || text === "1.0" ? "at" : side };
}
