"use client";

import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";

import { alongSides, type PxRect, turnOf } from "@/components/builder/slide-layout";

const STICKY_DEG = 4;
const TAP_PX = 4;
const TAU = 2 * Math.PI;

/** A box's place as if it stood upright: a turn keeps its middle where it was. */
export function uprightBox(element: Element, origin: { left: number; top: number }): PxRect {
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const width = parseFloat(style.width);
  const height = parseFloat(style.height);
  return { left: box.left + (box.width - width) / 2 - origin.left, top: box.top + (box.height - height) / 2 - origin.top, width, height };
}

/** Slides a handle back in when its text or picture reaches so near the slide's edge that it would hang outside. */
export function useKeptOnSlide() {
  const handle = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = handle.current!;
    const slide = element.closest(".slideOver")?.getBoundingClientRect();
    if (!slide) return;
    element.style.translate = "";
    const own = element.getBoundingClientRect();
    const middle = { x: own.left + own.width / 2, y: own.top + own.height / 2 };
    const half = element.offsetWidth / 2;
    const inside = (at: number, from: number, to: number) => Math.min(Math.max(at, from + half), to - half) - at;
    const turn = parseFloat(getComputedStyle(element).getPropertyValue("--turn")) || 0;
    const [x, y] = alongSides(inside(middle.x, slide.left, slide.right), inside(middle.y, slide.top, slide.bottom), turn);
    if (x || y) element.style.translate = `${x}px ${y}px`;
  });
  return handle;
}

type Press = { x: number; y: number; startX: number; startY: number; last: number; turned: number; from: number; moved: boolean; now: number | undefined };

const focusInPlace = (field: HTMLInputElement | null) => {
  field?.focus({ preventScroll: true });
  field?.select();
};

/** Turns a text or a picture: drag it round, or press it and type the degrees. Clockwise is positive. */
export function TurnHandle({ turn = 0, onTurn }: { turn: number | undefined; onTurn: (turn: number | undefined, done: boolean) => void }) {
  const handle = useKeptOnSlide();
  const press = useRef<Press | null>(null);
  const dragged = useRef(false);
  const [typed, setTyped] = useState<string | null>(null);
  const finish = (words: string | null) => {
    setTyped(null);
    const deg = words === null || !words.trim() ? NaN : Number(words.replace(",", ".").replace("−", "-").replace("°", ""));
    if (Number.isFinite(deg)) onTurn(turnOf(deg), true);
  };
  return (
    <span
      ref={handle}
      className="slideTurn"
      style={{ "--turn": `${turn}deg` } as CSSProperties}
      role="button"
      aria-label={`Rotation: ${turn}°`}
      title="Drag to rotate, or press to type the degrees"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.button !== 0 || typed !== null) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const box = event.currentTarget.parentElement!.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        press.current = { x, y, startX: event.clientX, startY: event.clientY, last: Math.atan2(event.clientY - y, event.clientX - x), turned: 0, from: turn, moved: false, now: turn || undefined };
      }}
      onPointerMove={(event) => {
        event.stopPropagation();
        const { current } = press;
        if (!current) return;
        current.moved ||= Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > TAP_PX;
        const angle = Math.atan2(event.clientY - current.y, event.clientX - current.x);
        const step = ((angle - current.last + 1.5 * TAU) % TAU) - TAU / 2;
        current.last = angle;
        current.turned += (step * 360) / TAU;
        if (!current.moved) return;
        const deg = current.from + current.turned;
        const near = Math.round(deg / 45) * 45;
        current.now = turnOf(Math.abs(deg - near) < STICKY_DEG ? near : deg);
        onTurn(current.now, false);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        const { current } = press;
        press.current = null;
        if (!current) return;
        dragged.current = current.moved;
        if (current.moved) onTurn(current.now, true);
      }}
      // not when the finger lifts: the press a phone makes up after a tap would take the focus away again
      onClick={(event) => {
        event.stopPropagation();
        if (!dragged.current && typed === null) setTyped(String(turn));
      }}
      onPointerCancel={() => {
        const { current } = press;
        press.current = null;
        if (current?.moved) onTurn(turnOf(current.from), true);
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <svg width="52" height="52" viewBox="-26 -26 52 52" aria-hidden="true">
        <path d="M-20.7 -3.6A21 21 0 0 1 20.7 -3.6" />
        <path className="slideTurn__heads" d="M-16.3 -2.9L-25.0 -4.4L-21.1 4.4ZM16.3 -2.9L25.0 -4.4L21.1 4.4Z" />
      </svg>
      {typed === null ? <b>{turn}°</b> : (
        <input
          // focused by hand: the browser would scroll the slide to bring the box to its middle
          ref={focusInPlace}
          aria-label="Degrees"
          inputMode="decimal"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={(event) => finish(event.currentTarget.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") finish(event.currentTarget.value);
            if (event.key === "Escape") finish(null);
          }}
        />
      )}
    </span>
  );
}
