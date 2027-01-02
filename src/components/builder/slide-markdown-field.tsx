"use client";

import { type CSSProperties, useEffect, useRef } from "react";

import { INDENT, slideHtml } from "@/components/builder/slide-markdown";
import { FENCE, ITEM } from "@/components/builder/slide-signs";

const CODE_INDENT = "    ";

type Typed = { words: string; from: number; to: number };

const linesIn = (field: HTMLElement) => [...field.querySelectorAll<HTMLElement>(".mdLine")];
const read = (field: HTMLElement) => linesIn(field).map((line) => line.textContent).join("\n");

function offsetOf(field: HTMLElement, node: Node, at: number): number {
  const range = document.createRange();
  let offset = 0;
  for (const line of linesIn(field)) {
    if (line === node || line.contains(node)) {
      range.setStart(line, 0);
      range.setEnd(node, at);
      return offset + range.toString().length;
    }
    const place = range.comparePoint ? (range.selectNode(line), range.comparePoint(node, at)) : 1;
    if (place <= 0) return offset;
    offset += line.textContent!.length + 1;
  }
  return Math.max(0, offset - 1);
}

function pointAt(field: HTMLElement, offset: number): [Node, number] {
  let rest = offset;
  const lines = linesIn(field);
  for (const line of lines) {
    const { length } = line.textContent!;
    if (rest > length && line !== lines.at(-1)) {
      rest -= length + 1;
      continue;
    }
    const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode as Text;
      if (rest <= node.length) return [node, rest];
      rest -= node.length;
    }
    return [line, 0];
  }
  return [field, 0];
}

/** The line a caret stands in: where it starts, and its words. */
function lineAt(words: string, at: number) {
  const start = words.lastIndexOf("\n", at - 1) + 1;
  const end = words.indexOf("\n", at);
  return { start, text: words.slice(start, end < 0 ? undefined : end) };
}

const inCode = (words: string, at: number) => words.slice(0, lineAt(words, at).start).split("\n").filter((line) => FENCE.test(line)).length % 2 === 1;

const put = ({ words, from, to }: Typed, text: string): Typed => ({ words: words.slice(0, from) + text + words.slice(to), from: from + text.length, to: from + text.length });

function entered(typed: Typed): Typed {
  const { words, from } = typed;
  const { start, text } = lineAt(words, from);
  const code = inCode(words, from);
  if (!code && FENCE.test(text) && from === start + text.length) {
    const closed = words.slice(from).split("\n").some((line) => FENCE.test(line));
    const next = put(typed, closed ? "\n" : "\n\n```");
    return closed ? next : { ...next, from: from + 1, to: from + 1 };
  }
  if (code) return put(typed, `\n${/^ */.exec(text)![0]}${/:\s*$/.test(words.slice(start, from)) ? CODE_INDENT : ""}`);
  const item = ITEM.exec(text);
  if (!item || from < start + text.length - item[3].length) return put(typed, "\n");
  // Enter on an empty item ends the list
  if (!item[3].trim()) return { words: words.slice(0, start) + words.slice(start + text.length), from: start, to: start };
  const number = parseInt(item[2], 10);
  return put(typed, `\n${item[1]}${Number.isNaN(number) ? item[2] : `${number + 1}${item[2].at(-1)}`} `);
}

function indented(typed: Typed, out: boolean): Typed {
  const { words, from } = typed;
  const { start, text } = lineAt(words, from);
  const step = inCode(words, from) ? CODE_INDENT : ITEM.test(text) ? INDENT : "";
  if (!out) return { words: words.slice(0, start) + step + words.slice(start), from: from + step.length, to: typed.to + step.length };
  if (!text.startsWith(step)) return typed;
  return { words: words.slice(0, start) + words.slice(start + step.length), from: Math.max(start, from - step.length), to: Math.max(start, typed.to - step.length) };
}

function wrapped({ words, from, to }: Typed, signs: string): Typed {
  const off = words.slice(from - signs.length, from) === signs && words.slice(to, to + signs.length) === signs;
  const inner = words.slice(from, to);
  return off
    ? { words: words.slice(0, from - signs.length) + inner + words.slice(to + signs.length), from: from - signs.length, to: to - signs.length }
    : { words: words.slice(0, from) + signs + inner + signs + words.slice(to), from: from + signs.length, to: to + signs.length };
}

/** Markdown typed on the slide itself. Its signs show, faint, only on the line being typed. */
export function MarkdownField({ opening, placeholder, style, onSize, onFormula, onDone }: {
  opening: string;
  placeholder: string;
  style: CSSProperties;
  onSize: (element: HTMLElement | null) => (() => void) | void;
  onFormula: (words: string, caret: number) => void;
  onDone: (words: string) => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const latest = useRef({ onFormula, onDone });
  useEffect(() => { latest.current = { onFormula, onDone }; });

  useEffect(() => {
    const element = field.current!;
    const undo: Typed[] = [];
    const redo: Typed[] = [];
    let now: Typed = { words: opening, from: opening.length, to: opening.length };
    let composing = false;
    let left = false;

    const showSigns = () => {
      const selection = window.getSelection();
      if (composing || !selection?.rangeCount || !element.contains(selection.anchorNode)) return;
      for (const line of linesIn(element)) line.classList.toggle("is-here", selection.containsNode(line, true) || line.contains(selection.anchorNode));
    };
    const draw = () => {
      element.innerHTML = slideHtml(now.words, true);
      element.classList.toggle("is-empty", !now.words);
      const [start, end] = [pointAt(element, now.from), pointAt(element, now.to)];
      window.getSelection()!.setBaseAndExtent(...start, ...end);
      showSigns();
    };
    const change = (next: Typed) => {
      if (next.words === now.words && next.from === now.from && next.to === now.to) return;
      undo.push(now);
      redo.length = 0;
      now = next;
      if (now.words.includes("$")) {
        left = true;
        latest.current.onFormula(now.words, now.from);
      } else draw();
    };
    const back = (from: Typed[], to: Typed[]) => {
      const last = from.pop();
      if (!last) return;
      to.push(now);
      now = last;
      draw();
    };
    const selected = (): Typed => {
      const selection = window.getSelection()!;
      if (!selection.rangeCount || !element.contains(selection.anchorNode)) return now;
      const { startContainer, startOffset, endContainer, endOffset } = selection.getRangeAt(0);
      return { words: now.words, from: offsetOf(element, startContainer, startOffset), to: offsetOf(element, endContainer, endOffset) };
    };

    const beforeInput = (event: InputEvent) => {
      if (composing || event.inputType === "insertCompositionText") return;
      event.preventDefault();
      const typed = selected();
      const kind = event.inputType;
      if (kind === "historyUndo") back(undo, redo);
      else if (kind === "historyRedo") back(redo, undo);
      else if (kind === "insertParagraph" || kind === "insertLineBreak") change(entered(typed));
      else if (kind.startsWith("delete")) {
        let { from, to } = typed;
        if (from === to) {
          const [target] = event.getTargetRanges();
          if (kind === "deleteContentBackward") from = Math.max(0, from - ([...now.words.slice(0, from)].at(-1)?.length ?? 0));
          else if (kind === "deleteContentForward") to += [...now.words.slice(to)][0]?.length ?? 0;
          else if (target) [from, to] = [offsetOf(element, target.startContainer, target.startOffset), offsetOf(element, target.endContainer, target.endOffset)];
        }
        change(put({ ...typed, from, to }, ""));
      } else if (kind.startsWith("insert")) {
        const text = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
        const [target] = kind === "insertReplacementText" ? event.getTargetRanges() : [];
        const place = target ? { ...typed, from: offsetOf(element, target.startContainer, target.startOffset), to: offsetOf(element, target.endContainer, target.endOffset) } : typed;
        change(put(place, text.replace(/\r\n?/g, "\n")));
      }
    };
    const keyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (composing) return;
      const command = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (key === "escape") element.blur();
      else if (key === "tab") change(indented(selected(), event.shiftKey));
      else if (command && key === "z") back(...(event.shiftKey ? [redo, undo] as const : [undo, redo] as const));
      else if (command && key === "y") back(redo, undo);
      else if (command && (key === "b" || key === "i")) change(wrapped(selected(), key === "b" ? "**" : "*"));
      else return;
      event.preventDefault();
    };
    const copy = (event: ClipboardEvent) => {
      const typed = selected();
      event.preventDefault();
      if (typed.from === typed.to) return;
      event.clipboardData!.setData("text/plain", now.words.slice(typed.from, typed.to));
      if (event.type === "cut") change(put(typed, ""));
    };
    const composed = () => {
      composing = false;
      const typed = selected();
      change({ ...typed, words: read(element) });
      draw();
    };
    const listen = new AbortController();
    const { signal } = listen;
    element.addEventListener("beforeinput", beforeInput, { signal });
    // React's own key handlers sit at the page's root, and the tool listens there too
    element.addEventListener("keydown", keyDown, { signal });
    element.addEventListener("copy", copy, { signal });
    element.addEventListener("cut", copy, { signal });
    element.addEventListener("compositionstart", () => { composing = true; }, { signal });
    element.addEventListener("compositionend", composed, { signal });
    element.addEventListener("blur", () => {
      if (!left && element.isConnected) latest.current.onDone(now.words);
    }, { signal });
    document.addEventListener("selectionchange", showSigns, { signal });
    element.focus();
    draw();
    return () => listen.abort();
  }, [opening]);

  return <div ref={(element) => {
    field.current = element;
    return onSize(element);
  }} className="slideText is-editing" style={{ ...style, "--placeholder": JSON.stringify(placeholder) } as CSSProperties} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={placeholder} data-placeholder={placeholder} spellCheck={false} />;
}
