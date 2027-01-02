// Typesets the formulas in a slide's words. Setups are shared, so KaTeX runs with its
// defaults, which allow no links or HTML of the author's own.

import katex from "katex";

const MAX_SIZE_EM = 20;

/** The formula typeset, drawn large on a line of its own; null for one that is unfinished or wrong. */
export function formulaHtml(formula: string, large: boolean): string | null {
  try {
    return katex.renderToString(large ? `\\displaystyle ${formula}` : formula, { throwOnError: true, strict: false, maxSize: MAX_SIZE_EM });
  } catch {
    return null;
  }
}
