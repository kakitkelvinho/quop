import assert from "node:assert/strict";
import { describe, it } from "node:test";

import fc from "fast-check";

import { wordParts } from "./slide-math.ts";

const outline = (text: string) => wordParts(text).map((part) => ("words" in part ? part.words : "formula"));

describe("formulas in a slide's words", () => {
  it("are set between $ signs, and money and unfinished ones stay as typed", () => {
    assert.deepEqual(outline("near $\\omega_0$, the peak"), ["near ", "formula", ", the peak"]);
    assert.deepEqual(outline("$a$ and $b$"), ["formula", " and ", "formula"]);
    for (const text of ["it costs $5 and $6", "$", "$x", "$\\frac{1}$", "$ x $", "a $\nb$"]) assert.deepEqual(outline(text), [text]);
  });

  it("are large only on a line of their own", () => {
    const isLarge = (text: string) => wordParts(text).some((part) => "html" in part && part.html.includes("displaystyle"));
    assert.ok(isLarge("$\\frac{a}{b}$"));
    assert.ok(isLarge("First\n $\\frac{a}{b}$ \nthen"));
    assert.ok(!isLarge("so $\\frac{a}{b}$"));
    assert.ok(!isLarge("$a$ $b$"));
  });

  it("can't bring a link or HTML into a shared talk", () => {
    const html = (text: string) => wordParts(text).map((part) => ("html" in part ? part.html : "")).join("");
    assert.doesNotMatch(html("$\\href{javascript:alert(1)}{x}$"), /<a |href=/);
    assert.doesNotMatch(html("$\\text{<img src=x>}$"), /<img/);
    assert.doesNotMatch(html("$\\includegraphics{https://example.com/a.png}$"), /<img/);
  });

  it("leave words without a $ alone", () => {
    fc.assert(fc.property(fc.string().filter((text) => text !== "" && !text.includes("$")), (text) => {
      assert.deepEqual(wordParts(text), [{ words: text }]);
    }));
  });
});
