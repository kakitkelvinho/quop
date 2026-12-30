"use client";

import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import { type PxRect, type Size, slideMarginPx, slideUnitPx, type SnapGuide, snapBox, textRect, textSpot } from "@/components/builder/slide-layout";
import { TEXT_WIDTH_RANGE } from "@/components/builder/slides";
import type { SlideText } from "@/components/builder/types";

const CLICK_SLOP_PX = 4;
const TAP_SLOP_PX = 9;

function textStyle({ x, y, size, width }: SlideText, slide: Size): CSSProperties {
  const unit = slideUnitPx(slide);
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    transform: `translate(${-x * 100}%, ${-y * 100}%)`,
    fontSize: size * unit,
    width: width === undefined ? undefined : width * unit,
  };
}

/** A slide's words, on the slide itself and on its thumbnail. */
export function SlideTexts({ texts, slide }: { texts: SlideText[]; slide: Size }) {
  return (
    <div className="slideTexts" style={{ inset: slideMarginPx(slide) }}>
      {texts.map((text) => <div key={text.id} className="slideText" style={textStyle(text, slide)}>{text.text}</div>)}
    </div>
  );
}

function TextField({ text, slide, placeholder, onDone }: { text: SlideText; slide: Size; placeholder: string; onDone: (words: string) => void }) {
  const field = useRef<HTMLDivElement>(null);
  const [opening] = useState(text.text);
  useEffect(() => {
    const element = field.current!;
    // React must not own the words while the browser edits them
    element.textContent = opening;
    element.focus();
    window.getSelection()?.selectAllChildren(element);
    window.getSelection()?.collapseToEnd();
  }, [opening]);
  return (
    <div
      ref={field}
      className="slideText is-editing"
      style={textStyle(text, slide)}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={placeholder}
      data-placeholder={placeholder}
      spellCheck={false}
      onBlur={(event) => onDone(event.currentTarget.innerText.replace(/\n$/, ""))}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") event.currentTarget.blur();
      }}
    />
  );
}

type Press = {
  id: string;
  part: "text" | "edge";
  startX: number;
  startY: number;
  box: PxRect;
  others: PxRect[];
  wasSelected: boolean;
  moved: boolean;
};

export type TextPlace = Pick<SlideText, "x" | "y" | "width">;

/** The words of the slide being edited: a drag moves a text, a press selects it, and a second press types in it. */
export function EditableTexts({ texts, slide, selectedId, editingId, onSelect, onEdit, onPlace, onWords }: {
  texts: SlideText[];
  slide: Size;
  selectedId: string | null;
  editingId: string | null;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onPlace: (id: string, place: TextPlace) => void;
  onWords: (id: string, words: string) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const [moving, setMoving] = useState<{ id: string; place: TextPlace; guides: SnapGuide[] } | null>(null);
  const margin = slideMarginPx(slide);

  const boxOf = (element: Element): PxRect => {
    const origin = layer.current!.getBoundingClientRect();
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left: left - origin.left + margin, top: top - origin.top + margin, width, height };
  };

  const down = (event: ReactPointerEvent<HTMLElement>, id: string, part: Press["part"]) => {
    if (event.button !== 0 || press.current) return;
    event.stopPropagation();
    const elements = [...layer.current!.querySelectorAll("[data-text-id]")];
    const own = elements.find((element) => element.getAttribute("data-text-id") === id)!;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      id, part, startX: event.clientX, startY: event.clientY, box: boxOf(own),
      others: elements.filter((element) => element !== own).map(boxOf), wasSelected: id === selectedId, moved: false,
    };
  };

  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const { current } = press;
    if (!current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    current.moved ||= Math.hypot(dx, dy) > (event.pointerType === "touch" ? TAP_SLOP_PX : CLICK_SLOP_PX);
    if (!current.moved) return;
    const width = texts.find((text) => text.id === current.id)?.width;
    if (current.part === "text") {
      const { box, guides } = snapBox({ ...current.box, left: current.box.left + dx, top: current.box.top + dy }, current.others, slide);
      setMoving({ id: current.id, place: { ...textSpot(box, slide), width }, guides });
      return;
    }
    const unit = slideUnitPx(slide);
    const room = slide.width - margin - current.box.left;
    const widthPx = Math.min(room, Math.max(TEXT_WIDTH_RANGE[0] * unit, current.box.width + dx));
    // the left edge stays put, whatever the text was lined up with
    const { x } = textSpot({ ...current.box, width: widthPx }, slide);
    setMoving({ id: current.id, place: { x, y: texts.find((text) => text.id === current.id)?.y ?? 0, width: widthPx / unit }, guides: [] });
  };

  const up = () => {
    const { current } = press;
    press.current = null;
    if (!current) return;
    if (moving) onPlace(moving.id, moving.place);
    else if (!current.moved && current.part === "text") {
      if (current.wasSelected) onEdit(current.id);
      else onSelect(current.id);
    }
    setMoving(null);
    if (current.moved) onSelect(current.id);
  };

  return (
    <>
      <div className="slideTexts" ref={layer} style={{ inset: margin }}>
        {texts.map((text) => {
          if (text.id === editingId) {
            return <TextField key={text.id} text={text} slide={slide} placeholder={texts[0] === text ? "Title" : "Text"} onDone={(words) => onWords(text.id, words)} />;
          }
          const shown = moving?.id === text.id ? { ...text, ...moving.place } : text;
          const selected = text.id === selectedId;
          return (
            <div
              key={text.id}
              data-text-id={text.id}
              className={`slideText is-movable${selected ? " is-selected" : ""}`}
              style={textStyle(shown, slide)}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              onFocus={() => {
                if (!press.current) onSelect(text.id);
              }}
              onPointerDown={(event) => down(event, text.id, "text")}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => {
                press.current = null;
                setMoving(null);
              }}
              onDoubleClick={() => onEdit(text.id)}
            >
              {text.text}
              {selected ? (
                <span
                  className="slideText__edge"
                  aria-hidden="true"
                  onPointerDown={(event) => down(event, text.id, "edge")}
                  onPointerMove={(event) => {
                    event.stopPropagation();
                    move(event);
                  }}
                  onPointerUp={(event) => {
                    event.stopPropagation();
                    up();
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      {moving?.guides.map(({ axis, atPx }) => (
        <span key={axis} className={`slideGuide is-${axis}`} style={axis === "x" ? { left: atPx } : { top: atPx }} aria-hidden="true" />
      ))}
    </>
  );
}

/** How far a press of an arrow key moves the selected text, px on a slide of any size. */
export function nudgedPlace(text: SlideText, element: Element, slide: Size, dxPx: number, dyPx: number): TextPlace {
  const { width, height } = element.getBoundingClientRect();
  const box = textRect(text, { width, height }, slide);
  return { ...textSpot({ ...box, left: box.left + dxPx, top: box.top + dyPx }, slide), width: text.width };
}
