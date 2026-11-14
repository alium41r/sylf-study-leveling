// Flashcards from a checked ```flashcards payload: one card at a time, tap to flip, with Previous and Next. What is flipped and which card is showing
// live only on screen; nothing is saved.
import { useState } from "react";
import { View } from "react-native";
import { IconButton, Press, Text, useTheme } from "@sylf/design-system";
import type { Flashcard } from "../payloads";
import { parseInline } from "../parse";
import { plainText, Spans } from "../Spans";

export function Flashcards({ cards }: { cards: Flashcard[] }) {
  const { color, shape, space } = useTheme();
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const index = Math.min(at, cards.length - 1);
  const card = cards[index]!;
  const face = parseInline(flipped ? card.back : card.front);
  const go = (next: number) => { setAt(next); setFlipped(false); };
  return (
    <View testID="sylvie-flashcards" style={{ gap: space.xs }}>
      <Press testID="sylvie-flashcard" label={`${flipped ? "Answer" : "Card"} ${index + 1} of ${cards.length}: ${plainText(face)}`} hint={flipped ? "Shows the front" : "Shows the answer"}
        onPress={() => setFlipped((value) => !value)} radius={shape.radius.md}
        bodyStyle={{ minHeight: 132, padding: space.lg, borderRadius: shape.radius.md, borderWidth: 1, borderColor: flipped ? color.accent.line : color.line, backgroundColor: flipped ? color.accent.wash : color.raised, justifyContent: "center", gap: space.sm }}>
        <Text variant="caption" tone={flipped ? "accent" : "soft"}>{flipped ? "Answer" : "Question"}</Text>
        <Spans spans={face} variant="body" />
      </Press>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <IconButton icon="chevronLeft" label="Previous card" size="small" bare disabled={index === 0} testID="sylvie-flashcard-previous" onPress={() => go(index - 1)} />
        <Text variant="caption" tone="soft" style={{ flex: 1 }} align="center">{index + 1} of {cards.length} · tap the card to flip it</Text>
        <IconButton icon="chevronRight" label="Next card" size="small" bare disabled={index === cards.length - 1} testID="sylvie-flashcard-next" onPress={() => go(index + 1)} />
      </View>
    </View>
  );
}
