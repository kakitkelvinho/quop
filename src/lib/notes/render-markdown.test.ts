import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderMarkdown } from "./render-markdown.ts";

describe("renderMarkdown", () => {
  it("makes paragraphs from blank-line-separated text and joins their lines", () => {
    assert.equal(renderMarkdown("one\ntwo\n\nthree"), "<p>one two</p>\n<p>three</p>");
  });

  it("makes a bullet list from consecutive lines starting with a dash", () => {
    assert.equal(renderMarkdown("- one $x$\n- two"), `<ul><li>one ${renderMarkdown("$x$").slice(3, -4)}</li><li>two</li></ul>`);
  });

  it("makes headings", () => {
    assert.equal(renderMarkdown("### Title"), "<h3>Title</h3>");
  });

  it("typesets $...$ inline and $$...$$ as display maths, over one line or several", () => {
    const html = renderMarkdown("Let $x=1$ here.\n\n$$x^2$$\n\n$$\ny=2\n$$");
    assert.match(html, /<p>Let <span class="katex">/);
    assert.equal((html.match(/katex-display/g) ?? []).length, 2);
  });

  it("leaves * inside a formula alone and styles * outside it", () => {
    const html = renderMarkdown("**bold** and *soft* with $C^*$");
    assert.match(html, /<strong>bold<\/strong> and <em>soft<\/em>/);
    assert.ok(!html.includes("<em>") || html.split("<em>").length === 2);
  });

  it("escapes HTML in prose and keeps \\$ as a dollar sign", () => {
    assert.equal(renderMarkdown("a < b & costs \\$5"), "<p>a &lt; b &amp; costs $5</p>");
  });

  it("throws on a formula KaTeX cannot parse, so the build fails", () => {
    assert.throws(() => renderMarkdown("$\\frac{1$"));
  });
});
