// A small part of Markdown for a slide's words. One function draws it on the slide, in the scene and while it is typed,
// so the words never move between the three. Everything typed is escaped: setups are shared by link.

import { formulaHtml } from "./slide-math.ts";
import { FENCE, INLINE, ITEM, TITLE } from "./slide-signs.ts";

export const BULLET = "•";
export const INDENT = "  ";
const escaped = (text: string) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
const mark = (signs: string, marks: boolean) => (marks ? `<span class="mdMark">${escaped(signs)}</span>` : "");

const KEYWORDS = "and|as|assert|async|await|break|case|catch|class|const|continue|def|del|do|elif|else|end|except|export|extends|False|false|finally|for|from|function|global|if|import|in|is|lambda|let|new|None|nonlocal|not|null|or|pass|raise|return|self|static|struct|switch|this|throw|True|true|try|typeof|using|var|void|while|with|yield";
const CODE = new RegExp(`(?<c>(?:#|//).*)|(?<s>"(?:\\\\.|[^"\\\\])*"?|'(?:\\\\.|[^'\\\\])*'?)|(?<k>\\b(?:${KEYWORDS})\\b)|(?<n>\\b\\d[\\w.]*)|(?<f>\\b[A-Za-z_]\\w*(?=\\())`, "g");

function codeHtml(line: string): string {
  let html = "";
  let from = 0;
  for (const match of line.matchAll(CODE)) {
    const kind = Object.entries(match.groups!).find(([, text]) => text !== undefined)![0];
    html += `${escaped(line.slice(from, match.index))}<span class="mdCode__${kind}">${escaped(match[0])}</span>`;
    from = match.index + match[0].length;
  }
  return html + escaped(line.slice(from));
}

function inlineHtml(text: string, marks: boolean, whole = false): string {
  let html = "";
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    const [all, sign, tick, code, formula, stars, inner] = match;
    html += escaped(text.slice(from, match.index));
    from = match.index + all.length;
    if (sign) html += mark("\\", marks) + escaped(sign);
    else if (tick) html += `${mark(tick, marks)}<code>${escaped(code)}</code>${mark(tick, marks)}`;
    else if (formula) html += (marks ? null : formulaHtml(formula, whole && text.trim() === all)) ?? escaped(all);
    else {
      const [open, close] = [["<i>", "</i>"], ["<b>", "</b>"], ["<b><i>", "</i></b>"]][stars.length - 1];
      html += `${mark(stars, marks)}${open}${inlineHtml(inner, marks)}${close}${mark(stars, marks)}`;
    }
  }
  return html + escaped(text.slice(from));
}

/** Each typed line is one div. With marks its text is exactly the line as typed; without, the signs are left out. */
export function slideHtml(source: string, marks = false): string {
  const html: string[] = [];
  const line = (kind: string, inner: string, style = "") => html.push(`<div class="mdLine${kind}"${style}>${inner || "<br>"}</div>`);
  const rows = source.split("\n");
  for (let row = 0; row < rows.length; row += 1) {
    const text = rows[row];
    if (FENCE.test(text)) {
      const after = rows.findIndex((other, place) => place > row && FENCE.test(other));
      const end = after < 0 ? rows.length : after;
      html.push(`<div class="mdCode">`);
      if (marks) line(" is-fence", escaped(text));
      for (const code of rows.slice(row + 1, end)) line("", codeHtml(code));
      if (marks && after >= 0) line(" is-fence", escaped(rows[after]));
      html.push("</div>");
      row = end;
      continue;
    }
    const title = TITLE.exec(text);
    const item = ITEM.exec(text);
    if (title) line(` is-title${title[1].length}`, mark(`${title[1]} `, marks) + inlineHtml(title[2], marks));
    else if (item) {
      const level = Math.floor(item[1].length / INDENT.length);
      const bullet = /^[-*]$/.test(item[2]);
      const sign = `<span class="mdItem${bullet ? " is-bullet" : ""}">${escaped(`${item[1]}${item[2]} `)}</span>`;
      line(" is-item", sign + inlineHtml(item[3], marks), ` style="--level:${level}"`);
    } else line("", inlineHtml(text, marks, true));
  }
  return html.join("");
}
