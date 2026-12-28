import type { CSSProperties } from "react";

const PANEL_WIDTH_PX = 288;
const PANEL_MARGIN_PX = 8;
/** How much of the table's right the open panel covers, px. */
export const PANEL_COVER_PX = PANEL_WIDTH_PX + PANEL_MARGIN_PX;

/** The same sizes for tablet.css. */
export const TABLET_SIZES = {
  "--tablet-panel-width": `${PANEL_WIDTH_PX}px`,
  "--tablet-panel-margin": `${PANEL_MARGIN_PX}px`,
} as CSSProperties;
