"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/builder/builder-icons";

const SWIPE_PX = 40;
/** How long the pointer rests before the buttons, and the pointer itself, leave the slide. */
const IDLE_MS = 2500;

/** The slide's number in a ring that fills as the talk goes on, whole on the last slide. */
export function ProgressRing({ index, count, sizePx }: { index: number; count: number; sizePx: number }) {
  return (
    <div className="slideRing" style={{ width: sizePx, height: sizePx, fontSize: sizePx * 0.5 }} role="img" aria-label={`Slide ${index + 1} of ${count}`}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle className="slideRing__track" cx="20" cy="20" r="18" />
        <circle className="slideRing__done" cx="20" cy="20" r="18" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - (index + 1) / count} />
      </svg>
      <span aria-hidden="true">{index + 1}</span>
    </div>
  );
}

const STEPS: Record<string, 1 | -1> = {
  ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1,
};

/** What a talk answers to: keys (a clicker sends Page Up and Page Down), a swipe, and a press at either side. */
export function SlidesPresenter({ index, count, rootRef, onGo, onClose }: {
  index: number;
  count: number;
  /** what fills the screen */
  rootRef: RefObject<HTMLElement | null>;
  onGo: (index: number) => void;
  onClose: () => void;
}) {
  const [awake, setAwake] = useState(false);
  const [filling, setFilling] = useState(() => document.fullscreenElement !== null);
  const idle = useRef(0);
  const press = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback((to: number) => {
    if (to >= 0 && to < count) onGo(to);
  }, [count, onGo]);

  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setAwake(false), IDLE_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(idle.current), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // a focused button takes its own Enter and Space
      if (event.target instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return;
      const step = STEPS[event.key];
      if (step) go(index + step);
      else if (event.key === "Home") go(0);
      else if (event.key === "End") go(count - 1);
      else if (event.key === "Escape") onClose();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [count, go, index, onClose]);

  useEffect(() => {
    let filled = document.fullscreenElement !== null;
    const onChange = () => {
      const now = document.fullscreenElement !== null;
      setFilling(now);
      // the browser keeps Esc for itself in full screen, so leaving it ends the talk
      if (filled && !now) onClose();
      filled = now;
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [onClose]);

  return (
    <>
      <div
        className={`slidesPresser${awake ? "" : " is-idle"}`}
        onPointerDown={(event) => {
          press.current = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
        }}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse") wake();
        }}
        onPointerCancel={() => {
          press.current = null;
        }}
        onPointerUp={(event) => {
          const from = press.current;
          press.current = null;
          if (!from) return;
          const dx = event.clientX - from.x;
          const dy = event.clientY - from.y;
          if (event.pointerType === "touch" && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
            go(index + (dx < 0 ? 1 : -1));
            return;
          }
          if (Math.hypot(dx, dy) > SWIPE_PX / 2) return;
          const { left, width } = event.currentTarget.getBoundingClientRect();
          const across = (event.clientX - left) / width;
          if (across < 1 / 3) go(index - 1);
          else if (across > 2 / 3) go(index + 1);
          else wake();
        }}
      />
      <div className={`touchTop touchTop--right slidesPresenter${awake ? "" : " is-idle"}`}>
        {!filling && document.fullscreenEnabled ? (
          <button type="button" className="tabletTool" aria-label="Full screen" title="Full screen" onClick={() => void rootRef.current?.requestFullscreen().catch(() => {})}>
            <Icon name="maximise" size={22} />
          </button>
        ) : null}
        <button type="button" className="slidesPresenter__stop" aria-label="Stop presenting" title="Stop presenting (Esc)" onClick={onClose}>
          <Icon name="close" size={22} />
        </button>
      </div>
      <p className="sr-only" role="status">{`Slide ${index + 1} of ${count}`}</p>
    </>
  );
}
