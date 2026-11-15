// Maths in the web build and the desktop app: typeset by KaTeX as MathML (`renderMathMarkup`), which Chromium draws with the system's maths font
// (named in `MATH_STYLE`, because Electron's own `math` family is Times). KaTeX
// loads only once a reply has maths, and until it has (or if it refuses a formula) the formula is read into Unicode, as on the tablet. The markup is
// KaTeX's own, made with the website's safe options, never text the model wrote; its reading stays the accessible label.
import { useEffect, useMemo, useState } from "react";
import { Text, useTheme, type TextTone, type TextVariant } from "@sylf/design-system";
import { readMath } from "./math";
import { MATH_CLASS, MATH_STYLE, renderMathMarkup, type Katex } from "./math-markup";

let loaded: Katex | null = null;
let loading: Promise<Katex | null> | null = null;
const loadKatex = () => (loading ??= import("katex").then((module) => (loaded = module.default)).catch(() => null));

/** The maths font and the boxes KaTeX's MathML needs (`MATH_STYLE`), added to the page once, when the first formula is drawn. */
function useMathStyle() {
  useEffect(() => {
    if (typeof document === "undefined" || document.getElementById("sylf-math-style")) return;
    const style = document.createElement("style");
    style.id = "sylf-math-style";
    style.textContent = MATH_STYLE;
    document.head.appendChild(style);
  }, []);
}

function useKatex(): Katex | null {
  const [katex, setKatex] = useState<Katex | null>(loaded);
  useMathStyle();
  useEffect(() => {
    if (katex) return;
    let alive = true;
    void loadKatex().then((value) => { if (alive && value) setKatex(value); });
    return () => { alive = false; };
  }, [katex]);
  return katex;
}

export function InlineMath({ tex, variant = "small", tone }: { tex: string; variant?: TextVariant; tone?: TextTone }) {
  const { color } = useTheme();
  const katex = useKatex();
  const markup = useMemo(() => (katex ? renderMathMarkup(katex, tex, false) : null), [katex, tex]);
  const reading = readMath(tex);
  if (!markup) return <Text variant={variant} tone={tone} accessibilityLabel={reading} style={{ backgroundColor: color.sunken }}>{reading}</Text>;
  return <span role="math" aria-label={reading} data-testid="math" className={MATH_CLASS} style={{ fontSize: "1.05em" }} dangerouslySetInnerHTML={{ __html: markup }} />;
}

export function BlockMath({ tex }: { tex: string }) {
  const { color, type } = useTheme();
  const katex = useKatex();
  const markup = useMemo(() => (katex ? renderMathMarkup(katex, tex, true) : null), [katex, tex]);
  const reading = readMath(tex);
  if (!markup) return <Text variant="body" accessibilityLabel={reading}>{reading}</Text>;
  return <div role="math" aria-label={reading} data-testid="math-block" className={MATH_CLASS} style={{ color: color.ink, fontSize: (type.body.fontSize ?? 16) * 1.1, lineHeight: 1.4 }} dangerouslySetInnerHTML={{ __html: markup }} />;
}
