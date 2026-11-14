// Typesetting one formula with KaTeX, for the web build (which is also the desktop app). The output is MathML, which Chromium draws natively with the
// system's maths font, so no stylesheet or font files ship with it. The options are the website's (`app/components/MarkdownRenderer.tsx`):
// `trust: false` keeps out links, HTML, classes and images, `maxExpand` stops macro bombs and `maxSize` bounds sizes. KaTeX escapes every piece
// of text itself. Anything KaTeX refuses, anything too long, and anything whose markup is not plain MathML returns null, and the caller reads the
// formula into Unicode instead (`readMath`). Kept apart from the component so it can be tested in Node with the real library.
import type katexModule from "katex";

export type Katex = typeof katexModule;
export const MATH_LIMITS = { chars: 4000 } as const;
const OPTIONS = { output: "mathml", trust: false, strict: "ignore", maxExpand: 1000, maxSize: 20, throwOnError: true } as const;
/** Belt and braces: KaTeX with `trust: false` never writes these, so markup that has them is refused rather than drawn. */
const UNSAFE = /<\s*(?:script|style|iframe|object|embed|foreignobject|img|svg|a)\b|\son[a-z]+\s*=|\b(?:href|src|xlink:href)\s*=|javascript:|data:/i;

export function renderMathMarkup(katex: Katex, tex: string, display: boolean): string | null {
  const source = typeof tex === "string" ? tex.trim() : "";
  if (!source || source.length > MATH_LIMITS.chars) return null;
  try {
    const markup = katex.renderToString(source, { ...OPTIONS, displayMode: display });
    return !markup.includes("<math") || UNSAFE.test(markup) ? null : markup;
  } catch {
    return null;
  }
}
