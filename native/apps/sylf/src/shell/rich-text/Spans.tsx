// One line of Sylvie's inline Markdown, drawn as Text. Shared by the reader and the blocks (checklists, flashcards, quizzes) so inline maths, code and
// links look the same everywhere. A link opens only when it is http(s) and the person taps it. Maths is typeset where the platform can (`MathText`).
import { Linking, StyleSheet } from "react-native";
import { Text, useTheme, type TextProps, type TextTone, type TextVariant } from "@sylf/design-system";
import { readMath } from "./math";
import { InlineMath } from "./MathText";
import type { Span } from "./parse";

export function Spans({ spans, variant = "small", tone, style, numberOfLines, ...rest }: { spans: Span[]; variant?: TextVariant; tone?: TextTone } & Partial<Pick<TextProps, "style" | "numberOfLines" | "role" | "testID">> & { "aria-level"?: number }) {
  const { color } = useTheme();
  const weight = StyleSheet.flatten(style)?.fontWeight;
  return (
    <Text variant={variant} tone={tone} style={style} numberOfLines={numberOfLines} {...rest}>
      {spans.map((span, index) => {
        switch (span.kind) {
          case "bold": return <Text key={index} variant={variant} tone={tone} style={{ fontWeight: "700" }}>{span.text}</Text>;
          case "text": return weight ? <Text key={index} variant={variant} tone={tone} style={{ fontWeight: weight }}>{span.text}</Text> : span.text;
          case "italic": return <Text key={index} variant={variant} tone={tone} style={{ fontStyle: "italic" }}>{span.text}</Text>;
          case "code": return <Text key={index} variant={variant} tone={tone} style={{ fontFamily: "monospace", backgroundColor: color.sunken }}>{span.text}</Text>;
          case "math": return <InlineMath key={index} tex={span.text} variant={variant} tone={tone} />;
          case "link": return <Text key={index} variant={variant} accessibilityRole="link" style={{ textDecorationLine: "underline", color: color.accent.ink }} onPress={() => void Linking.openURL(span.href)}>{span.text}</Text>;
          default: return null;
        }
      })}
    </Text>
  );
}

/** The words of some spans with no styling, for labels and screen readers. */
export const plainText = (spans: Span[]) => spans.map((span) => (span.kind === "math" ? readMath(span.text) : span.text)).join("");
