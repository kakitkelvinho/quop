"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/builder/builder-icons";
import { SITE_THEME_NAMES, SITE_THEMES, useTheme } from "@/components/site-theme";

/**
 * A picker in the status bar: the current choice's name, and a menu that opens
 * upward from it, so more choices can join without widening the bar. Esc
 * closes it without also deselecting on the table.
 */
export function StatusPicker<T extends string>({
  id,
  name,
  value,
  options,
  onChange,
}: {
  id: string;
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open]);
  return <div className="builderStatusBar__theme" ref={wrapRef}>
    <button type="button" className="builderStatusBar__themeTrigger" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((current) => !current)}>
      {name}: {options.find((option) => option.value === value)?.label} <Icon name="up" size={12} />
    </button>
    {open ? <div id={id} className="builderStatusBar__popover builderStatusBar__themeMenu" role="menu" aria-label={name}>
      {options.map((option) => (
        <button type="button" role="menuitemradio" key={option.value} aria-checked={value === option.value} onClick={() => { onChange(option.value); setOpen(false); }}>
          {option.label}
        </button>
      ))}
    </div> : null}
  </div>;
}

const THEME_OPTIONS = SITE_THEMES.map((value) => ({ value, label: SITE_THEME_NAMES[value] }));
export function ThemeMenu() {
  const [theme, setTheme] = useTheme();
  return <StatusPicker id="builder-theme-menu" name="Theme" value={theme} options={THEME_OPTIONS} onChange={setTheme} />;
}
