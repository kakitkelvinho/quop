// Setup files and PNGs out of the Tabletop: their names, the PNG's drawing, and the download.

import { type BuilderSceneData, serializeScene } from "@/components/builder/types";

/** quop-setup-YYYYMMDD (ISO 8601 basic) on the local date, so files sort by day. */
export function setupFileName(extension: "json" | "png"): string {
  const now = new Date();
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("");
  return `quop-setup-${day}.${extension}`;
}

/**
 * A Component name the page wrapped or cut short, line by line as shown, or null for a single whole line.
 * A canvas cannot wrap text, so each line is found from where the browser put its characters.
 */
function wrappedLines(label: HTMLElement): { text: string; left: number; middle: number }[] | null {
  const box = label.querySelector(":scope > span");
  if (!box) return null;
  const clip = box.getBoundingClientRect();
  const lines: { text: string; left: number; top: number; bottom: number }[] = [];
  let cut = false;
  const range = document.createRange();
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const content = node.textContent ?? "";
    for (let index = 0; index < content.length; index += 1) {
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const rect = range.getBoundingClientRect();
      if (!rect.height) continue;
      if (rect.top >= clip.bottom - 1) { cut = true; continue; }
      const line = lines.at(-1);
      if (line && rect.top < line.bottom - 1) line.text += content[index];
      else lines.push({ text: content[index], left: rect.left, top: rect.top, bottom: rect.bottom });
    }
  }
  if (lines.length < 2 && !cut) return null;
  const last = lines.at(-1);
  if (cut && last) {
    const context = document.createElement("canvas").getContext("2d");
    const style = getComputedStyle(label);
    if (context) {
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      context.letterSpacing = style.letterSpacing;
      while (last.text && context.measureText(`${last.text.trimEnd()}…`).width > clip.right - last.left) last.text = last.text.slice(0, -1);
    }
    last.text = `${last.text.trimEnd()}…`;
  }
  return lines.map((line) => ({ text: line.text.trimEnd(), left: line.left, middle: (line.top + line.bottom) / 2 }));
}

/**
 * The view as a PNG data URL, part labels included. The labels are HTML laid
 * over the canvas (drei's Html), so the canvas's own pixels leave them out;
 * each one is drawn back on where it sits on screen, in its own colours.
 */
export function exportViewPng(canvas: HTMLCanvasElement): string {
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const context = out.getContext("2d");
  if (!context) return canvas.toDataURL("image/png");

  context.drawImage(canvas, 0, 0);

  const box = canvas.getBoundingClientRect();
  const scale = box.width > 0 ? canvas.width / box.width : 1;
  const labels = canvas.parentElement?.parentElement?.querySelectorAll<HTMLElement>(".builderLabel") ?? [];

  for (const label of labels) {
    const rect = label.getBoundingClientRect();
    const text = label.textContent ?? "";
    const offCanvas =
      rect.right < box.left || rect.left > box.right || rect.bottom < box.top || rect.top > box.bottom;
    if (!text || rect.width === 0 || offCanvas) continue;

    const style = getComputedStyle(label);
    if (style.visibility === "hidden") continue;
    const x = (rect.left - box.left) * scale;
    const y = (rect.top - box.top) * scale;
    const width = rect.width * scale;
    const height = rect.height * scale;

    const bubble = label.parentElement?.querySelector<SVGSVGElement>(".builderCallout__shape");
    if (bubble) {
      const shapeStyle = getComputedStyle(bubble);
      const origin = bubble.getBoundingClientRect();
      context.save();
      context.translate((origin.left - box.left) * scale, (origin.top - box.top) * scale);
      context.scale(scale, scale);
      context.globalAlpha = Number(shapeStyle.opacity);
      for (const outline of bubble.querySelectorAll("path")) {
        const d = outline.getAttribute("d");
        if (!d) continue;
        const outlineStyle = getComputedStyle(outline);
        // what a look hides on screen (the quiet labels' plates and arrows) stays out of the picture too
        if (outlineStyle.display === "none") continue;
        const path = new Path2D(d);
        if (outlineStyle.fill.startsWith("url(")) {
          const bounds = outline.getBBox();
          const gradient = context.createLinearGradient(bounds.x, bounds.y, bounds.x + bounds.width, bounds.y + bounds.height);
          gradient.addColorStop(0, shapeStyle.getPropertyValue("--callout-start").trim());
          gradient.addColorStop(0.55, shapeStyle.getPropertyValue("--callout-mid").trim());
          gradient.addColorStop(1, shapeStyle.getPropertyValue("--callout-end").trim());
          context.fillStyle = gradient;
          context.fill(path);
        } else if (outlineStyle.fill !== "none") {
          context.fillStyle = outlineStyle.fill;
          context.fill(path);
        }
        if (outlineStyle.stroke !== "none") {
          context.strokeStyle = outlineStyle.stroke;
          context.lineWidth = parseFloat(outlineStyle.strokeWidth);
          context.lineJoin = "round";
          context.lineCap = "round";
          context.globalAlpha = Number(shapeStyle.opacity) * Number(outlineStyle.strokeOpacity);
          context.stroke(path);
          context.globalAlpha = Number(shapeStyle.opacity);
        }
      }
      context.restore();
    } else {
      context.beginPath();
      context.roundRect(x, y, width, height, (parseFloat(style.borderTopLeftRadius) || 0) * scale);
      context.fillStyle = style.backgroundColor;
      context.fill();
      context.lineWidth = (parseFloat(style.borderTopWidth) || 0) * scale;
      if (context.lineWidth > 0) {
        context.strokeStyle = style.borderTopColor;
        context.stroke();
      }
    }

    const words = label.querySelector<HTMLElement>(":scope > span");
    const backing = words ? getComputedStyle(words).backgroundColor : "";
    if (words && backing && backing !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(backing)) {
      const wordsRect = words.getBoundingClientRect();
      context.fillStyle = backing;
      context.fillRect((wordsRect.left - box.left) * scale, (wordsRect.top - box.top) * scale, wordsRect.width * scale, wordsRect.height * scale);
    }

    context.fillStyle = style.color;
    context.letterSpacing = `${(parseFloat(style.letterSpacing) || 0) * scale}px`;
    context.font = `${style.fontWeight} ${parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const lines = wrappedLines(label);
    if (lines) {
      context.textAlign = "left";
      for (const line of lines) {
        context.fillText(line.text, (line.left - box.left) * scale, (line.middle - box.top) * scale);
      }
      continue;
    }
    const paddingLeft = parseFloat(style.paddingLeft) * scale;
    const paddingRight = parseFloat(style.paddingRight) * scale;
    context.fillText(text, x + (width + paddingLeft - paddingRight) / 2, y + height / 2);
  }

  return out.toDataURL("image/png");
}

/** Download a setup as a `.json` file. */
export function downloadSetup(scene: BuilderSceneData, fileName: string) {
  const blob = new Blob([serializeScene(scene)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** A group's name as a file name: the characters a file system refuses become dashes. */
export function groupFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim() || "group";
}

export function groupName(scene: BuilderSceneData, id: string): string {
  return scene.groups.find((group) => group.id === id)?.name ?? "the group";
}
