// The signs of Markdown that count in a slide's words. Without KaTeX, so that opening a setup on the Tabletop doesn't load it.

/** A $ counts only when it hugs its formula and no digit follows, so "$5 and $6" stays money. */
export const FORMULA = /\$((?:\\.|[^$\\\s])(?:(?:\\.|[^$\\\n])*?(?:\\.|[^$\\\s]))?)\$(?!\d)/g;
// stars count only at the edge of a word, so a*b*c and 2 * 3 stay products
const STARS = /(?<![\p{L}\p{N}*])(\*{1,3})(?![\s*])((?:\\.|[^\\])*?[^\s*\\]|[^\s*\\])\1(?![\p{L}\p{N}*])/u;
/** In order: a sign after a backslash, code, a formula, bold or italic. */
export const INLINE = new RegExp(`\\\\([\\\\*\`$#.)-])|(\`)([^\`]+)\`|${FORMULA.source}|${STARS.source.replace("\\1", "\\5")}`, "gu");
export const TITLE = /^(#{1,3}) (.*)$/;
export const ITEM = /^( *)([-*]|\d{1,3}[.)]) (.*)$/;
export const FENCE = /^```\s*(\w*)\s*$/;

const hasSigns = (text: string) =>
  text.split("\n").some((line) => TITLE.test(line) || ITEM.test(line) || FENCE.test(line) || [...line.matchAll(INLINE)].some(([all, , , , formula]) => formula === undefined && all !== ""));

/** Words from before Markdown, with a backslash before each sign that would now change how they look. */
export function asTyped(text: string): string {
  if (!hasSigns(text)) return text;
  const kept: string[] = [];
  const formulas: string[] = [];
  let from = 0;
  for (const match of text.matchAll(FORMULA)) {
    kept.push(text.slice(from, match.index));
    formulas.push(match[0]);
    from = match.index + match[0].length;
  }
  kept.push(text.slice(from));
  return kept.map((words, place) => {
    const opensLine = place === 0 || words.startsWith("\n");
    const escaped = words
      .replace(place < formulas.length ? /\\(?=[\\*`$#.)-]|$)/g : /\\(?=[\\*`$#.)-])/g, "\\\\")
      .replace(/[*`$]/g, "\\$&")
      .replace(/^( *)(-|#{1,3})(?= )/gm, (all, room: string, sign: string, at: number) => (at > 0 || opensLine ? `${room}\\${sign}` : all))
      .replace(/^( *\d{1,3})([.)])(?= )/gm, (all, number: string, sign: string, at: number) => (at > 0 || opensLine ? `${number}\\${sign}` : all));
    return escaped + (formulas[place] ?? "");
  }).join("");
}
