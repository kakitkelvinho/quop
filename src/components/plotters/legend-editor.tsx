"use client";

import { useEffect, useRef, type CSSProperties } from "react";

import { DotsOnlyIcon, HideSeriesIcon, LineOnlyIcon } from "@/components/plotters/chart-icons";
import { SignIcon } from "@/components/sign-icon";

/**
 * The popover a click on a legend entry opens, right under that entry: the
 * series' label, its colour, whether its dots and its line are drawn, whether it shows at all, and
 * the size of the legend's text. Esc or a click outside closes it.
 */
export function LegendEditor({
  anchor,
  label,
  color,
  showPoints,
  showLine,
  hidden,
  fontSize,
  changed,
  onLabel,
  onColor,
  onShowPoints,
  onShowLine,
  onHidden,
  onFontSize,
  onReset,
  onClose,
}: {
  /** where the entry is, in the plot's CSS pixels */
  anchor: CSSProperties;
  label: string;
  color: string;
  showPoints: boolean;
  showLine: boolean;
  hidden: boolean;
  fontSize: number;
  changed: boolean;
  onLabel: (label: string) => void;
  onColor: (color: string) => void;
  onShowPoints: (on: boolean) => void;
  onShowLine: (on: boolean) => void;
  onHidden: (hidden: boolean) => void;
  onFontSize: (size: number) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // on a touch screen focus would bring up the keyboard, over the plot being styled
    if (!window.matchMedia("(pointer: fine)").matches) return;
    labelRef.current?.focus();
    labelRef.current?.select();
  }, []);

  useEffect(() => {
    function handlePointerDown(event: globalThis.PointerEvent) {
      const target = event.target as Element;
      // another legend entry's own button moves the editor, not closes it
      if (!rootRef.current?.contains(target) && !target.closest(".interactiveChart__legendEntry")) onClose();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [onClose]);

  return (
    <div
      className="interactiveChart__legendEditor"
      ref={rootRef}
      role="dialog"
      aria-label={`Edit ${label} in the legend`}
      style={anchor}
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Enter") {
          event.preventDefault();
          onClose();
        }
        event.stopPropagation();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <div className="interactiveChart__legendEditorRow">
        <input
          aria-label="Series colour"
          className="interactiveChart__colour"
          onChange={(event) => onColor(event.target.value)}
          type="color"
          value={color}
        />
        <input
          aria-label="Legend label"
          className="interactiveChart__textInput"
          onChange={(event) => onLabel(event.target.value)}
          ref={labelRef}
          type="text"
          value={label}
        />
      </div>
      <div className="interactiveChart__legendEditorRow">
        <button
          aria-label={showPoints ? "Hide dots" : "Show dots"}
          aria-pressed={showPoints}
          className={`interactiveChart__iconButton${showPoints ? " is-active" : ""}`}
          onClick={() => onShowPoints(!showPoints)}
          title={showPoints ? "Dots on" : "Dots off"}
          type="button"
        >
          <SignIcon><DotsOnlyIcon /></SignIcon>
        </button>
        <button
          aria-label={showLine ? "Hide line" : "Show line"}
          aria-pressed={showLine}
          className={`interactiveChart__iconButton${showLine ? " is-active" : ""}`}
          onClick={() => onShowLine(!showLine)}
          title={showLine ? "Line on" : "Line off"}
          type="button"
        >
          <SignIcon><LineOnlyIcon /></SignIcon>
        </button>
        <button
          aria-label={hidden ? "Show series" : "Hide series"}
          aria-pressed={hidden}
          className={`interactiveChart__iconButton${hidden ? " is-active" : ""}`}
          onClick={() => onHidden(!hidden)}
          title={hidden ? "Series hidden" : "Hide the whole series"}
          type="button"
        >
          <SignIcon><HideSeriesIcon /></SignIcon>
        </button>
        <input
          aria-label="Legend text size"
          className="interactiveChart__slider"
          max="40"
          min="8"
          onChange={(event) => onFontSize(Number(event.target.value))}
          title={`Legend text ${fontSize}px`}
          type="range"
          value={fontSize}
        />
        <button
          aria-label="Reset this series"
          className="interactiveChart__iconButton"
          disabled={!changed}
          onClick={onReset}
          title="Back to the default"
          type="button"
        >
          ↺
        </button>
      </div>
    </div>
  );
}
