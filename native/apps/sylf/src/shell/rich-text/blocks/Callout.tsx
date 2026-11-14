// A callout Sylvie wrote (`> [!tip]`, `> [!warning]`, `> [!note]`): a tinted panel in the theme's tone colours with an icon, a title and the blocks
// inside it, which the reader draws and passes in.
import type { ReactNode } from "react";
import { View } from "react-native";
import { Icon, Text, useTheme } from "@sylf/design-system";
import type { CalloutTone, Span } from "../parse";
import { Spans } from "../Spans";

const DEFAULT_TITLE: Record<CalloutTone, string> = { tip: "Tip", warning: "Watch out", note: "Note" };

export function Callout({ tone, title, children }: { tone: CalloutTone; title: Span[]; children?: ReactNode }) {
  const { color, shape, space } = useTheme();
  const colors = tone === "tip" ? color.positive : tone === "warning" ? color.caution : { ink: color.accent.ink, wash: color.accent.wash, mark: color.accent.ink };
  return (
    <View role="note" testID={`sylvie-callout-${tone}`} style={{ flexDirection: "row", gap: space.sm, padding: space.md, borderRadius: shape.radius.md, backgroundColor: colors.wash }}>
      <Icon name={tone === "warning" ? "warning" : tone === "tip" ? "check" : "info"} size={18} color={colors.ink} markColor={colors.ink} />
      <View style={{ flex: 1, gap: space.xs }}>
        {title.length ? <Spans spans={title} variant="small" tone={tone === "tip" ? "positive" : tone === "warning" ? "caution" : "accent"} /> : <Text variant="small" tone={tone === "tip" ? "positive" : tone === "warning" ? "caution" : "accent"} style={{ fontWeight: "700" }}>{DEFAULT_TITLE[tone]}</Text>}
        {children}
      </View>
    </View>
  );
}
