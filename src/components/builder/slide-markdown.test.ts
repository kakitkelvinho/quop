import assert from "node:assert/strict";
import { describe, it } from "node:test";

import fc from "fast-check";

import { slideHtml } from "./slide-markdown.ts";
import { formulaHtml } from "./slide-math.ts";
import { asTyped, FORMULA } from "./slide-signs.ts";
import { parseScene, serializeScene, EMPTY_SCENE } from "./types.ts";

const plain = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
const inner = (text: string) => slideHtml(text).replace(/^<div class="mdLine">(.*)<\/div>$/, "$1");

describe("markdown in a slide's words", () => {
  it("makes words bold or italic, and leaves products alone", () => {
    assert.equal(inner("**a** and *b*"), "<b>a</b> and <i>b</i>");
    assert.equal(inner("***a***"), "<b><i>a</i></b>");
    for (const text of ["a*b*c", "2 * 3 * 4", "**", "*a", "x**2 + y**2"]) assert.equal(inner(text), text);
    assert.equal(plain(slideHtml("\\*a\\*")), "*a*");
  });

  it("keeps what stands in code as it was typed", () => {
    assert.equal(plain(slideHtml("```python\nx = a*b*c  # <b>\n**k\n```")), "x = a*b*c  # <b>**k");
    assert.equal(inner("`**a**`"), "<code>**a**</code>");
  });

  it("typed, every line's text is the line itself, so the caret can be found again", () => {
    const words = fc.array(fc.constantFrom("a", " ", "*", "**", "`", "```", "\n", "- ", "  ", "1. ", "# ", "\\", "<", "&", "\""), { maxLength: 30 }).map((parts) => parts.join(""));
    fc.assert(fc.property(words, (text) => {
      const lines = slideHtml(text, true).replace(/<\/?div class="mdCode">/g, "").split('<div class="mdLine').slice(1).map((line) => plain(`<div ${line}`));
      assert.deepEqual(lines, text.split("\n"));
    }), { numRuns: 2000 });
  });

  it("sets formulas between $ signs; money and unfinished ones stay as typed", () => {
    const count = (text: string) => slideHtml(text).split('class="katex"').length - 1;
    assert.equal(count("near $\\omega_0$, **the $x$ peak**"), 2);
    for (const text of ["it costs $5 and $6", "$", "$x", "$\\frac{1}$", "$ x $", "a $\nb$"]) assert.equal(plain(slideHtml(text)), text.replace("\n", ""));
    const isLarge = (text: string) => slideHtml(text).includes("displaystyle");
    assert.ok(isLarge("First\n $\\frac{a}{b}$ \nthen"));
    assert.ok(!isLarge("so $\\frac{a}{b}$"));
  });

  it("can't bring a link or HTML into a shared talk", () => {
    for (const text of ["<img src=x>", "**<a href=x>**", "`<b>`", "```\n<script>\n```", "$\\href{javascript:alert(1)}{x}$", "$\\text{<img src=x>}$", "$\\includegraphics{https://example.com/a.png}$"]) {
      assert.doesNotMatch(slideHtml(text), /<(a|img|script)\b|<[^>]*href=/);
    }
  });

  it("leaves words from before it looking as they did", () => {
    const words = fc.array(fc.constantFrom("a", "b c", " ", "*", "**", "`", "```", "\n", "- ", "  ", "1. ", "12) ", "# ", "## ", "\\", ".", "$", "$x$", "$5", "$6", "<"), { maxLength: 30 }).map((parts) => parts.join(""));
    const seen = (text: string) => slideHtml(text).replace(/<div class="mdLine"><br><\/div>/g, '<div class="mdLine"></div>').replaceAll(formulaHtml("x", true)!, "∎").replaceAll(formulaHtml("x", false)!, "∎");
    fc.assert(fc.property(words, (text) => {
      const before = text.replace(FORMULA, (all, formula: string) => (formula === "x" ? "∎" : all));
      // a formula of other signs is drawn or not by the same rule as before
      fc.pre([...text.matchAll(FORMULA)].every(([, formula]) => formula === "x" || formulaHtml(formula, false) === null));
      const lines = seen(asTyped(text)).split("</div>").slice(0, -1).map((line) => plain(line));
      assert.deepEqual(lines, before.split("\n"));
      assert.doesNotMatch(seen(asTyped(text)), /<(b|i|code)>|mdItem|mdCode|is-title/);
    }), { numRuns: 5000 });
    for (const text of ["a*b*c", "2 * 3 * 4", "near $x$, the peak", "it costs $5 and $6"]) assert.equal(asTyped(text), text);
  });

  it("is read in a setup's slides from version 40 on", () => {
    const view = { positionMm: [1400, 1150, 1400], targetMm: [0, 40, 0], aspect: 1.6 };
    const file = (version: number) => ({ ...JSON.parse(serializeScene(EMPTY_SCENE)), version, slides: [{ id: "a", view, texts: [{ id: "t", text: "- *a*" }] }] });
    const words = (version: number) => parseScene(file(version))!.slides![0].texts[0].text;
    assert.deepEqual([words(39), words(40)], ["\\- \\*a\\*", "- *a*"]);
  });
});
