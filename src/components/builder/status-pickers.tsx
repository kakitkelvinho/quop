"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Icon, type IconName } from "@/components/builder/builder-icons";
import { SLIDE_FONTS, SLIDE_LAYOUTS, type SlideFont } from "@/components/builder/scene-model";
import type { SlideLayout } from "@/components/builder/types";
import { SITE_THEME_NAMES, SITE_THEMES, type SiteTheme, useTheme } from "@/components/site-theme";

/** A menu that closes on a press elsewhere, and on Esc without also deselecting on the table. */
function useMenu() {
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
  return { open, setOpen, wrapRef };
}

/**
 * A picker in the status bar: the current choice's name, or its icon if it has one, and a menu that opens
 * upward from it, so more choices can join without widening the bar.
 */
export function StatusPicker<T extends string>({
  id,
  name,
  value,
  options,
  onChange,
  heading = false,
}: {
  id: string;
  name: string;
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (value: T) => void;
  /** at the bar's left end, where it says the mode: the choice alone, and a menu that opens to the right */
  heading?: boolean;
}) {
  const { open, setOpen, wrapRef } = useMenu();
  const chosen = options.find((option) => option.value === value)!;
  return <div className={`builderStatusBar__theme${heading ? " builderStatusBar__mode is-picker" : ""}`} ref={wrapRef}>
    <button type="button" className="builderStatusBar__themeTrigger" aria-haspopup="menu" aria-expanded={open} aria-controls={id} {...(chosen.icon ? { "aria-label": `${name}: ${chosen.label}`, title: `${name}: ${chosen.label}` } : {})} onClick={() => setOpen((current) => !current)}>
      {chosen.icon ? <Icon name={chosen.icon} size={18} /> : heading ? <strong>{chosen.label}</strong> : `${name}: ${chosen.label}`} <Icon name="up" size={12} />
    </button>
    {open ? <div id={id} className="builderStatusBar__popover builderStatusBar__themeMenu" role="menu" aria-label={name}>
      {options.map((option) => (
        <button type="button" role="menuitemradio" key={option.value} aria-checked={value === option.value} onClick={() => { onChange(option.value); setOpen(false); }}>
          {option.icon ? <Icon name={option.icon} size={20} /> : null} {option.label}
        </button>
      ))}
    </div> : null}
  </div>;
}

const THEME_ICONS: Record<SiteTheme, IconName> = { station: "train", space: "saturn", blueprint: "setSquare" };
const THEME_OPTIONS = SITE_THEMES.map((value) => ({ value, label: SITE_THEME_NAMES[value], icon: THEME_ICONS[value] }));
export function ThemeMenu() {
  const [theme, setTheme] = useTheme();
  return <StatusPicker id="builder-theme-menu" name="Theme" value={theme} options={THEME_OPTIONS} onChange={setTheme} />;
}

const FONT_NAMES: Record<SlideFont, string> = { gillius: "Gillius", inter: "Inter", serif: "CMU Serif" };
/** What the whole talk is set in. Each name is shown in its own letters. */
export function FontMenu({ font, onChange }: { font: SlideFont; onChange: (font: SlideFont) => void }) {
  const { open, setOpen, wrapRef } = useMenu();
  return <div className="builderStatusBar__theme" ref={wrapRef}>
    <button type="button" className="builderStatusBar__themeTrigger" aria-haspopup="menu" aria-expanded={open} aria-label={`Font: ${FONT_NAMES[font]}`} title={`Font: ${FONT_NAMES[font]}`} onClick={() => setOpen(!open)}>
      <span className="slideFontMark" data-slide-font={font}>Aa</span> <Icon name="up" size={12} />
    </button>
    {open ? <div className="builderStatusBar__popover builderStatusBar__themeMenu" role="menu" aria-label="Font">
      {SLIDE_FONTS.map((value) => (
        <button type="button" role="menuitemradio" key={value} aria-checked={value === font} onClick={() => { onChange(value); setOpen(false); }}>
          <span className="slideFontMark" data-slide-font={value}>{FONT_NAMES[value]}</span>
        </button>
      ))}
    </div> : null}
  </div>;
}

const MODE_OPTIONS = [{ value: "select", label: "Select" }, { value: "slides", label: "Slides" }] as const;
const MODE_PATHS = { select: "/builder/tabletop", slides: "/builder/slides" };
/** Building the table or its slides. Each has its own address, and so its own undo and share links (ADR 0004). */
export function ModeMenu({ mode }: { mode: keyof typeof MODE_PATHS }) {
  const router = useRouter();
  return <StatusPicker id="builder-mode-menu" name="Mode" heading value={mode} options={[...MODE_OPTIONS]} onChange={(next) => { if (next !== mode) router.push(MODE_PATHS[next]); }} />;
}

/** The + at the top of Slides. */
export function AddMenu({ disabled, onText, onPicture }: { disabled: boolean; onText: () => void; onPicture: () => void }) {
  const { open, setOpen, wrapRef } = useMenu();
  const pick = (add: () => void) => () => { setOpen(false); add(); };
  return <div className="builderMenu slidesMenu" ref={wrapRef}>
    <button type="button" className="builderIconBtn" aria-label="Add" title="Add" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
      <Icon name="add" />
    </button>
    {open ? <div className="builderMenu__list" role="menu" aria-label="Add">
      <button type="button" role="menuitem" onClick={pick(onText)}><Icon name="text" size={24} /> Text</button>
      <button type="button" role="menuitem" onClick={pick(onPicture)}><Icon name="image" size={24} /> Picture</button>
    </div> : null}
  </div>;
}

export const LAYOUTS: Record<SlideLayout, { label: string; icon: IconName }> = {
  words: { label: "Words only", icon: "layoutWords" },
  setup: { label: "Setup", icon: "layoutSetup" },
  row: { label: "Side by side", icon: "layoutRow" },
  column: { label: "Top and bottom", icon: "layoutColumn" },
};
/** What the slide shows, on a button at the top that has the current layout's picture. */
export function LayoutMenu({ layout, disabled, onChange }: { layout: SlideLayout; disabled: boolean; onChange: (layout: SlideLayout) => void }) {
  const { open, setOpen, wrapRef } = useMenu();
  return <div className="builderMenu slidesMenu" ref={wrapRef}>
    <button type="button" className="builderIconBtn" aria-label="Layout" title="Layout" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
      <Icon name={LAYOUTS[layout].icon} size={20} />
    </button>
    {open ? <div className="builderMenu__list" role="menu" aria-label="Layout">
      {SLIDE_LAYOUTS.map((value) => (
        <button type="button" role="menuitemradio" key={value} aria-checked={value === layout} onClick={() => { onChange(value); setOpen(false); }}>
          <Icon name={LAYOUTS[value].icon} size={24} /> {LAYOUTS[value].label}
        </button>
      ))}
    </div> : null}
  </div>;
}
