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
    return !markup.includes("<math") || UNSAFE.test(markup) ? null : polishMathMarkup(markup);
  } catch {
    return null;
  }
}

/**
 * The one stylesheet the typeset maths needs. Chromium's `math` font family is whatever the host set, and Electron sets none, so a formula was
 * drawn in Times with each missing sign borrowed from another font: short bars in `|x|`, brackets that did not grow, flat integrals (found by the
 * Stage 6 live run). Naming the maths fonts the systems ship (STIX Two Math on macOS, Cambria Math on Windows) gives the formula one font with a
 * MATH table. KaTeX writes boxes and strikes as `menclose`, which Chromium lays out as a plain row, so those are drawn here.
 */
export const MATH_CLASS = "sylf-math";
const STRIKE = (to: string) => `linear-gradient(to ${to}, transparent calc(50% - 0.6px), currentColor calc(50% - 0.6px), currentColor calc(50% + 0.6px), transparent calc(50% + 0.6px))`;
export const MATH_STYLE = [
  `.${MATH_CLASS} math{font-family:"STIX Two Math","Cambria Math","Latin Modern Math","Noto Sans Math","STIXGeneral",math}`,
  `.${MATH_CLASS} menclose[notation~="box"]{border:1px solid currentColor;padding:0.15em 0.3em}`,
  `.${MATH_CLASS} menclose[notation~="updiagonalstrike"]{background:${STRIKE("bottom right")}}`,
  `.${MATH_CLASS} menclose[notation~="downdiagonalstrike"]{background:${STRIKE("top right")}}`,
  `.${MATH_CLASS} menclose[notation~="updiagonalstrike"][notation~="downdiagonalstrike"]{background:${STRIKE("bottom right")},${STRIKE("top right")}}`,
  `.${MATH_CLASS} menclose[notation~="horizontalstrike"]{text-decoration:line-through}`,
].join("");

/** Where each letter style starts in Unicode's Mathematical Alphanumeric Symbols: capitals, small letters, digits, Greek capitals, Greek small. */
const VARIANTS: Record<string, readonly [number, number, number, number, number]> = {
  bold: [0x1d400, 0x1d41a, 0x1d7ce, 0x1d6a8, 0x1d6c2],
  italic: [0x1d434, 0x1d44e, 0, 0x1d6e2, 0x1d6fc],
  "bold-italic": [0x1d468, 0x1d482, 0, 0x1d71c, 0x1d736],
  script: [0x1d49c, 0x1d4b6, 0, 0, 0],
  "bold-script": [0x1d4d0, 0x1d4ea, 0, 0, 0],
  fraktur: [0x1d504, 0x1d51e, 0, 0, 0],
  "bold-fraktur": [0x1d56c, 0x1d586, 0, 0, 0],
  "double-struck": [0x1d538, 0x1d552, 0x1d7d8, 0, 0],
  "sans-serif": [0x1d5a0, 0x1d5ba, 0x1d7e2, 0, 0],
  "bold-sans-serif": [0x1d5d4, 0x1d5ee, 0x1d7ec, 0x1d756, 0x1d770],
  "sans-serif-italic": [0x1d608, 0x1d622, 0, 0, 0],
  "sans-serif-bold-italic": [0x1d63c, 0x1d656, 0, 0x1d790, 0x1d7aa],
  monospace: [0x1d670, 0x1d68a, 0x1d7f6, 0, 0],
};
/** Letters Unicode had already given a place of their own (the Letterlike Symbols), which that block leaves empty. */
const LETTERLIKE: Record<number, string> = {
  0x1d455: "\u210e",
  0x1d49d: "\u212c", 0x1d4a0: "\u2130", 0x1d4a1: "\u2131", 0x1d4a3: "\u210b", 0x1d4a4: "\u2110", 0x1d4a7: "\u2112", 0x1d4a8: "\u2133", 0x1d4ad: "\u211b",
  0x1d4ba: "\u212f", 0x1d4bc: "\u210a", 0x1d4c4: "\u2134",
  0x1d506: "\u212d", 0x1d50b: "\u210c", 0x1d50c: "\u2111", 0x1d515: "\u211c", 0x1d51d: "\u2128",
  0x1d53a: "\u2102", 0x1d53f: "\u210d", 0x1d545: "\u2115", 0x1d547: "\u2119", 0x1d548: "\u211a", 0x1d549: "\u211d", 0x1d551: "\u2124",
};
function restyle(variant: string, text: string): string | null {
  const starts = VARIANTS[variant];
  if (!starts) return null;
  const [upper, lower, digit, greekUpper, greekLower] = starts;
  // KaTeX escapes text, so an entity such as `&amp;` is left exactly as written.
  return text.replace(/&[^;]{1,10};|[^&]+/g, (part) => {
    if (part.startsWith("&")) return part;
    let out = "";
    for (const char of part) {
      const code = char.codePointAt(0)!;
      const to = code >= 65 && code <= 90 && upper ? upper + code - 65
        : code >= 97 && code <= 122 && lower ? lower + code - 97
        : code >= 48 && code <= 57 && digit ? digit + code - 48
        : code >= 0x391 && code <= 0x3a9 && greekUpper ? greekUpper + code - 0x391
        : code >= 0x3b1 && code <= 0x3c9 && greekLower ? greekLower + code - 0x3b1
        : 0;
      out += to ? LETTERLIKE[to] ?? String.fromCodePoint(to) : char;
    }
    return out;
  });
}

const APPLY = "<mo>\u2061</mo>";
const THIN = '<mspace width="0.1667em"></mspace>';
/** What a function's name may follow with a thin space, as TeX sets it: a letter, number, power, fraction, root, group or closing bracket. */
const ATOM_END = /(?:<\/(?:mi|mn|mtext|msup|msub|msubsup|mfrac|msqrt|mroot|mrow|mover|munder|munderover|menclose)>|[)\]]<\/mo>)$/;
/** The index just past the element that opens at `from`, or -1. */
function closeOf(markup: string, from: number, tag: string): number {
  const marks = new RegExp(`<(/?)${tag}(?=[ >])`, "g");
  marks.lastIndex = from;
  let depth = 0;
  for (let mark = marks.exec(markup); mark; mark = marks.exec(markup)) {
    depth += mark[1] ? -1 : 1;
    if (depth === 0) return markup.indexOf(">", mark.index) + 1;
  }
  return -1;
}
/**
 * `\sin\theta` reads "sin θ" in TeX, with a thin space each side of a function's name. KaTeX's MathML marks the function with an invisible
 * "apply" sign and no space, which Chromium draws as "sinθcosθ". The spaces are put back: after the function (with its limits or power, when it
 * has them) unless a bracket follows, and before it when it follows a letter, number or group.
 */
function spaceFunctions(markup: string): string {
  let out = "";
  let at = 0;
  for (let hit = markup.indexOf(APPLY, at); hit >= 0; hit = markup.indexOf(APPLY, at)) {
    let start = markup.lastIndexOf("<mi", hit);
    let end = hit + APPLY.length;
    const named = start >= at && /^<mi[^>]*>[^<]*<\/mi>$/.test(markup.slice(start, hit));
    if (named && markup.startsWith("</mrow>", end)) {
      // A function with limits or a power: `<msub><mrow><mi>log</mi>apply</mrow><mn>10</mn></msub>`. The space belongs after the whole of it.
      const wrap = /<(msub|msup|msubsup|munder|mover|munderover)><mrow>$/.exec(markup.slice(at, start));
      const close = wrap ? closeOf(markup, at + wrap.index, wrap[1]!) : -1;
      if (wrap && close > 0) { start = at + wrap.index; end = close; }
    }
    if (!named) { out += markup.slice(at, end); at = end; continue; }
    const before = ATOM_END.test(markup.slice(0, start));
    const after = /^<(?!\/|mo[ >])/.test(markup.slice(end, end + 8));
    out += markup.slice(at, start) + (before ? THIN : "") + markup.slice(start, end) + (after ? THIN : "");
    at = end;
  }
  return out + markup.slice(at);
}

/**
 * KaTeX's MathML, made right for Chromium, which follows MathML Core: it draws `mathvariant` only as "normal", so `\mathbb{R}` showed a plain R and
 * `\mathbf{F}` a thin italic F. Each styled letter, digit and Greek letter becomes the Unicode character for that style, which the maths font
 * has. A vector's arrow (a combining mark, which sat to the left of its letter) becomes a small arrow over it. Functions get TeX's thin spaces.
 * Only KaTeX's own markup is touched, never the hidden TeX annotation.
 */
export function polishMathMarkup(markup: string): string {
  const cut = markup.indexOf("<annotation");
  const body = cut < 0 ? markup : markup.slice(0, cut);
  const polished = spaceFunctions(body
    .replace(/<(mi|mn|mtext) mathvariant="([a-z-]+)">([^<]*)<\/\1>/g, (whole, tag: string, variant: string, text: string) => {
      const styled = variant === "normal" ? null : restyle(variant, text);
      return styled === null ? whole : tag === "mi" ? `<mi mathvariant="normal">${styled}</mi>` : `<${tag}>${styled}</${tag}>`;
    })
    .replace(/<mo>\u20d7<\/mo>/g, '<mo stretchy="false" mathsize="70%">\u2192</mo>'));
  return cut < 0 ? polished : polished + markup.slice(cut);
}
