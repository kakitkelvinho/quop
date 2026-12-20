"use client";

import { useLayoutEffect, type RefObject } from "react";

import { wholeRowsHeightPx, type SheetRow } from "./sheet-rows";

const ATTRIBUTE = "data-whole-rows";
const HEIGHT_VAR = "--sheet-whole-rows-height";
const ROW_PARENTS = [":scope > *", ".builderInspector > *", ".builderInspectorSection > *", ".builderInspectorSection__body > *"];

/** The sheet's rows: the innermost of its own children, the inspector's, and each section's heading and fields. */
function sheetRows(sheet: HTMLElement): SheetRow[] {
  const candidates = new Set(ROW_PARENTS.flatMap((selector) => [...sheet.querySelectorAll<HTMLElement>(selector)]));
  const sheetTopPx = sheet.getBoundingClientRect().top - sheet.scrollTop;
  const rows: SheetRow[] = [];
  for (const element of candidates) {
    if ([...candidates].some((other) => other !== element && element.contains(other))) continue;
    const position = getComputedStyle(element).position;
    if (position === "absolute" || position === "fixed") continue;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    rows.push({ topPx: rect.top - sheetTopPx, bottomPx: rect.bottom - sheetTopPx });
  }
  return rows;
}

/**
 * Ends the unfolded phone sheet between rows, so no field or button is cut by its edge where a
 * finger could only reach part of it. It applies only where the sheet folds, which is wherever
 * its grip shows.
 */
export function useWholeRowsSheet(layerRef: RefObject<HTMLElement | null>, active: boolean, key: string | undefined) {
  useLayoutEffect(() => {
    const sheet = layerRef.current?.querySelector<HTMLElement>('[data-panel="inspector"]');
    if (!sheet) return;
    const content = sheet.querySelector<HTMLElement>(".builderInspector");
    const clear = () => {
      sheet.removeAttribute(ATTRIBUTE);
      sheet.style.removeProperty(HEIGHT_VAR);
    };
    const fit = () => {
      clear();
      const grip = sheet.querySelector<HTMLElement>(".builderHud__sheetGrip");
      if (!active || !content || !grip || getComputedStyle(grip).display === "none") return;
      const style = getComputedStyle(sheet);
      const borderEndPx = parseFloat(style.borderBottomWidth) || 0;
      const capPx = sheet.getBoundingClientRect().height - borderEndPx;
      const padEndPx = parseFloat(getComputedStyle(content).paddingBottom) || 0;
      const heightPx = wholeRowsHeightPx(sheetRows(sheet), capPx, padEndPx);
      if (heightPx === null) return;
      sheet.style.setProperty(HEIGHT_VAR, `${heightPx + borderEndPx}px`);
      sheet.setAttribute(ATTRIBUTE, "");
    };
    fit();
    const observer = new ResizeObserver(fit);
    if (content) observer.observe(content);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      clear();
    };
  }, [layerRef, active, key]);
}
