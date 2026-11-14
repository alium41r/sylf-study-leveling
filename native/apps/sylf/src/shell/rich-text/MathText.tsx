// Maths on the phone and tablet: read into plain Unicode by `readMath` (fractions, roots, powers, Greek, operators), so a formula is legible with no web
// view. The web build (and so the desktop app) typesets with KaTeX instead: see `MathText.web.tsx`. A typesetter on the tablet would need a web view per
// formula; it is planned with the canvas polish (Stage 6 of Sylvie on the canvas).
import { Text, useTheme, type TextTone, type TextVariant } from "@sylf/design-system";
import { readMath } from "./math";

export function InlineMath({ tex, variant = "small", tone }: { tex: string; variant?: TextVariant; tone?: TextTone }) {
  const { color } = useTheme();
  const reading = readMath(tex);
  return <Text variant={variant} tone={tone} accessibilityLabel={reading} style={{ backgroundColor: color.sunken }}>{reading}</Text>;
}

export function BlockMath({ tex }: { tex: string }) {
  const reading = readMath(tex);
  return <Text variant="body" accessibilityLabel={reading}>{reading}</Text>;
}
