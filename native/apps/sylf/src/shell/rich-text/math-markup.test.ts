import katex from "katex";
import { describe, expect, it } from "vitest";
import { MATH_LIMITS, renderMathMarkup } from "./math-markup";

describe("renderMathMarkup", () => {
  it("typesets inline and display maths as MathML", () => {
    const inline = renderMathMarkup(katex, "\\frac{a}{b} + \\sqrt{x^2}", false)!;
    expect(inline).toContain("<math");
    expect(inline).toContain("<mfrac>");
    expect(inline).toContain("<msqrt>");
    expect(inline).not.toContain("display=\"block\"");
    expect(renderMathMarkup(katex, "\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}", true)).toContain("display=\"block\"");
    expect(renderMathMarkup(katex, "\\mu_s \\sum F_\\perp = 0", false)).toContain("<msub>");
  });
  it("refuses links, HTML, images, classes and styles, so they never reach the screen", () => {
    for (const hostile of [
      "\\href{javascript:alert(1)}{x}", "\\url{https://evil.example}", "\\includegraphics{https://evil.example/x.png}",
      "\\htmlClass{x}{y}", "\\htmlId{x}{y}", "\\htmlStyle{color:red}{y}", "\\htmlData{a=b}{y}",
    ]) {
      const markup = renderMathMarkup(katex, hostile, false);
      expect(markup ?? "", hostile).not.toMatch(/href|javascript|<img|class="x"|id="x"|style=|data-a/i);
    }
  });
  it("returns null for what KaTeX refuses, oversized input and macro bombs, never throwing", () => {
    expect(renderMathMarkup(katex, "\\frac{", false)).toBeNull();
    expect(renderMathMarkup(katex, "x".repeat(MATH_LIMITS.chars + 1), false)).toBeNull();
    expect(renderMathMarkup(katex, "", false)).toBeNull();
    expect(renderMathMarkup(katex, "\\def\\a{\\a\\a}\\a", false)).toBeNull();
    // Sizes are clamped to `maxSize` (the source itself stays in the hidden TeX annotation, escaped).
    const rule = renderMathMarkup(katex, "\\rule{1000em}{1000em}", false)!;
    expect(rule).toContain('width="20em"');
    expect(rule).not.toMatch(/(?:width|height)="1000em"/);
    // Source text that looks like markup is escaped by KaTeX, never written as markup.
    expect(renderMathMarkup(katex, "\\text{</annotation><script>alert(1)</script>}", false) ?? "").not.toMatch(/<script/i);
  });
});
