import katex from "katex";

// A deliberately small Markdown: headings, "- " bullet lists, paragraphs, **bold**, *italic*, and TeX in $...$ and
// $$...$$. Notes are written by one author, so a bad formula should fail the build, not render as text.

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const DOLLAR = "\u0000";
const SLOT = "\u0001";

function inline(text: string): string {
  const maths: string[] = [];
  const withSlots = text
    .replace(/\\\$/g, DOLLAR)
    .replace(/\$([^$]+)\$/g, (_, tex: string) => {
      maths.push(katex.renderToString(tex, { throwOnError: true }));
      return `${SLOT}${maths.length - 1}${SLOT}`;
    });
  return escapeHtml(withSlots)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(new RegExp(`${SLOT}(\\d+)${SLOT}`, "g"), (_, i: string) => maths[Number(i)])
    .replace(new RegExp(DOLLAR, "g"), "$");
}

export function renderMarkdown(source: string): string {
  return source
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      const display = /^\$\$([\s\S]+)\$\$$/.exec(block.trim());
      if (display) return katex.renderToString(display[1].trim(), { displayMode: true, throwOnError: true });
      const heading = /^(#{1,6})\s+(.+)$/.exec(block.trim());
      if (heading) return `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`;
      const lines = block.trim().split("\n");
      if (lines.every((line) => line.startsWith("- "))) {
        return `<ul>${lines.map((line) => `<li>${inline(line.slice(2))}</li>`).join("")}</ul>`;
      }
      return `<p>${inline(block.replace(/\n/g, " "))}</p>`;
    })
    .join("\n");
}
