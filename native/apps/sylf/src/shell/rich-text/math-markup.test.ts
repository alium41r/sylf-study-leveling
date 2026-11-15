import katex from "katex";
import { describe, expect, it } from "vitest";
import { MATH_CLASS, MATH_LIMITS, MATH_STYLE, polishMathMarkup, renderMathMarkup } from "./math-markup";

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
  // Stage 6 live run: Chromium draws `mathvariant` only as "normal", so styled letters were plain, vectors' arrows sat beside their letter,
  // and functions ran into their arguments.
  const body = (tex: string, display = false) => renderMathMarkup(katex, tex, display)!.replace(/<annotation[\s\S]*$/, "");
  it("writes styled letters as their own Unicode characters, since Chromium draws no other letter style", () => {
    expect(body("\\mathbb{R}^2")).toContain('<mi mathvariant="normal">ℝ</mi>');
    expect(body("\\mathbb{N} \\subset \\mathbb{Z} \\subset \\mathbb{Q} \\subset \\mathbb{C}")).toMatch(/ℕ[\s\S]*ℤ[\s\S]*ℚ[\s\S]*ℂ/);
    expect(body("\\mathbf{F} = m\\mathbf{a}")).toMatch(/<mi mathvariant="normal">𝐅<\/mi>[\s\S]*<mi mathvariant="normal">𝐚<\/mi>/);
    expect(body("\\mathcal{L}")).toContain("ℒ");
    expect(body("\\mathcal{A}")).toContain("𝒜");
    expect(body("\\boldsymbol{v} + \\boldsymbol{\\alpha}")).toMatch(/𝒗[\s\S]*𝜶/);
    expect(body("\\mathfrak{g}\\mathsf{A}\\mathtt{b}")).toMatch(/𝔤[\s\S]*𝖠[\s\S]*𝚋/);
    expect(body("\\mathbf{1}")).toContain("<mn>𝟏</mn>");
    expect(body("\\textbf{Hi 2}")).toMatch(/<mtext>𝐇𝐢<\/mtext>[\s\S]*<mtext>𝟐<\/mtext>/);
    for (const tex of ["\\mathbb{R}", "\\mathbf{F}", "\\mathcal{L}", "\\boldsymbol{v}", "\\textbf{a}"]) expect(body(tex), tex).not.toMatch(/mathvariant="(?!normal)/);
    // An upright letter stays upright, an ordinary one is left to the font's italic, and an escaped sign is never restyled.
    expect(body("\\mathrm{d}x")).toContain('<mi mathvariant="normal">d</mi><mi>x</mi>');
    expect(body("\\textbf{a \\& b}")).toContain("&amp;");
  });
  it("draws a vector's arrow as a small arrow over its letter", () => {
    const vector = body("\\vec{a}");
    expect(vector).toContain('<mover accent="true"><mi>a</mi><mo stretchy="false" mathsize="70%">→</mo></mover>');
    expect(vector).not.toContain("\u20d7");
    // A long arrow over several letters still stretches.
    expect(body("\\overrightarrow{AB}")).toContain('<mo stretchy="true">→</mo>');
  });
  it("puts TeX's thin spaces round a function's name", () => {
    const thin = '<mspace width="0.1667em"></mspace>';
    const apply = "<mo>\u2061</mo>";
    expect(body("\\sin\\theta")).toContain(`<mi>sin</mi>${apply}${thin}<mi>θ</mi>`);
    expect(body("2\\sin x")).toContain(`<mn>2</mn>${thin}<mi>sin</mi>${apply}${thin}<mi>x</mi>`);
    expect(body("\\sin\\theta\\cos\\theta")).toContain(`<mi>θ</mi>${thin}<mi>cos</mi>${apply}${thin}<mi>θ</mi>`);
    // No space before a bracket, at the start of a formula, or after an operator.
    expect(body("\\sin(x)")).toContain(`<mrow><mi>sin</mi>${apply}<mo stretchy="false">(</mo>`);
    expect(body("a + \\cos x")).toContain(`<mo>+</mo><mi>cos</mi>${apply}${thin}`);
    // A function with a subscript or limits: the space comes after the whole of it, never between the name and its subscript.
    expect(body("\\log_{10} x")).toContain(`<msub><mrow><mi>log</mi>${apply}</mrow><mn>10</mn></msub>${thin}<mi>x</mi>`);
    expect(body("3\\log_{x_1} y")).toMatch(new RegExp(`<mn>3</mn>${thin}<msub><mrow><mi>log</mi>${apply}</mrow><msub>.*</msub></msub>${thin}<mi>y</mi>`));
    expect(body("\\lim_{x\\to 0} f", true)).toMatch(new RegExp(`</munder>${thin}<mi>f</mi>`));
    expect(body("\\sin^2\\theta")).toMatch(new RegExp(`</msup>${thin}<mi>θ</mi>`));
  });
  it("leaves the hidden TeX annotation as KaTeX wrote it, and markup with nothing to polish unchanged", () => {
    const whole = renderMathMarkup(katex, "\\mathbb{R} \\sin x \\vec{a}", false)!;
    expect(whole).toContain('<annotation encoding="application/x-tex">\\mathbb{R} \\sin x \\vec{a}</annotation>');
    const plain = katex.renderToString("x^2 + y_1 = \\frac{a}{b}", { output: "mathml", throwOnError: true });
    expect(polishMathMarkup(plain)).toBe(plain);
    expect(polishMathMarkup("")).toBe("");
  });
  it("names a real maths font for the formula, and draws boxes and strikes", () => {
    expect(MATH_STYLE).toContain(`.${MATH_CLASS} math{font-family:"STIX Two Math","Cambria Math"`);
    expect(MATH_STYLE).toMatch(/menclose\[notation~="box"\]\{border:/);
    expect(MATH_STYLE).not.toMatch(/url\(|@import|expression/i);
    expect(body("\\boxed{x=2}")).toContain('<menclose notation="box">');
  });
});
