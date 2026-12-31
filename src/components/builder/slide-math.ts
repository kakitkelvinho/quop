// Finds the formulas typed between $ signs in a slide's words. Setups are shared, so KaTeX runs with its
// defaults, which allow no links or HTML of the author's own.

import katex from "katex";

export type WordPart = { words: string } | { html: string };

/** A $ counts only when it hugs its formula and no digit follows, so "$5 and $6" stays money. */
const FORMULA = /\$((?:\\.|[^$\\\s])(?:(?:\\.|[^$\\\n])*?(?:\\.|[^$\\\s]))?)\$(?!\d)/g;
const MAX_SIZE_EM = 20;

/** A slide's words with each formula typeset; one that is unfinished or wrong stays as it was typed. */
export function wordParts(text: string): WordPart[] {
  if (!text.includes("$")) return text ? [{ words: text }] : [];
  const parts: WordPart[] = [];
  let from = 0;
  for (const match of text.matchAll(FORMULA)) {
    const end = match.index + match[0].length;
    const line = text.slice(text.lastIndexOf("\n", match.index) + 1, (text.indexOf("\n", end) + 1 || text.length + 1) - 1);
    // on a line of its own a formula is drawn large, as in a textbook
    const source = line.trim() === match[0] ? `\\displaystyle ${match[1]}` : match[1];
    try {
      const html = katex.renderToString(source, { throwOnError: true, strict: false, maxSize: MAX_SIZE_EM });
      if (match.index > from) parts.push({ words: text.slice(from, match.index) });
      parts.push({ html });
      from = end;
    } catch {
      // its $ signs and all stay among the words
    }
  }
  if (from < text.length) parts.push({ words: text.slice(from) });
  return parts;
}
