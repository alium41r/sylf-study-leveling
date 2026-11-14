// One reply from Sylvie, as a window shows it. Her `:::card` directives (see `cards.ts`) become titled sections in the order she wrote them, and the text
// around them is drawn as it always was, so a reply written for the canvas reads naturally in a window and a plain reply looks exactly as before. While she
// is still writing (`live`), the open card says so and a drawing or quiz still being written waits as a placeholder.
import { useMemo } from "react";
import { View } from "react-native";
import { Text, useTheme } from "@sylf/design-system";
import { parseInline } from "../rich-text/parse";
import { RichText } from "../rich-text/RichText";
import { plainText, Spans } from "../rich-text/Spans";
import { splitCards, type CardSegment } from "./cards";

function CardSection({ card, live }: { card: CardSegment; live: boolean }) {
  const { color, shape, space } = useTheme();
  const writing = live && card.open;
  return (
    <View testID={`sylvie-card-${card.id}`} accessibilityRole="summary" accessibilityLabel={card.title ? plainText(parseInline(card.title)) : undefined}
      style={{ gap: space.sm, padding: space.md, borderRadius: shape.radius.md, borderWidth: 1, borderColor: color.line, backgroundColor: color.plane }}>
      {card.title || writing ? (
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
          {card.title ? <Spans spans={parseInline(card.title)} variant="subheading" role="heading" aria-level={3} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
          {writing ? <Text variant="caption" tone="soft">Writing…</Text> : null}
        </View>
      ) : null}
      {card.body ? <RichText text={card.body} live={writing} /> : null}
      {card.truncated ? <Text variant="caption" tone="soft">This card was too long to show in full.</Text> : null}
    </View>
  );
}

export function SylvieMessage({ text, live = false, testID }: { text: string; live?: boolean; testID?: string }) {
  const { space } = useTheme();
  const split = useMemo(() => splitCards(text, { live }), [text, live]);
  if (!split.cards.length) return <RichText text={split.answer} live={live} testID={testID} />;
  const last = split.segments.length - 1;
  return (
    <View style={{ gap: space.md }} testID={testID}>
      {split.segments.map((segment, index) => (segment.kind === "card"
        ? <CardSection key={`card-${segment.id}`} card={segment} live={live} />
        : <RichText key={`text-${index}`} text={segment.body} live={live && index === last} />))}
    </View>
  );
}
