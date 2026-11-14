// Draws Sylvie's replies. Everything is drawn as Text or as react-native-svg built from a checked tree: nothing the model wrote is run, and a link opens
// only when it is http(s) and the person taps it. Drawings, charts, flashcards and quizzes are drawn only after `parsePayload` accepted them; anything it
// refused arrives here as a code block and is shown as written.
// Maths is read into plain Unicode by `readMath` (fractions, roots, powers, Greek, operators), so a formula is legible on every platform with no web view. A real
// typesetter (KaTeX in an Expo DOM component, loaded only when `hasMath`) is the planned upgrade for the tablet. Unknown LaTeX shows as written.
import { useMemo } from "react";
import { ScrollView, View } from "react-native";
import { Text, useTheme } from "@sylf/design-system";
import { readMath } from "./math";
import { parseRichText, type Block } from "./parse";
import type { Payload, PayloadKind } from "./payloads";
import { plainText, Spans } from "./Spans";
import { Callout } from "./blocks/Callout";
import { ChartBlock } from "./blocks/ChartBlock";
import { Checklist } from "./blocks/Checklist";
import { Flashcards } from "./blocks/Flashcards";
import { Quiz } from "./blocks/Quiz";
import { SvgBlock } from "./blocks/SvgBlock";

const PENDING: Record<PayloadKind, string> = { svg: "Drawing…", chart: "Making a chart…", flashcards: "Making flashcards…", quiz: "Writing a quiz…" };

function PayloadView({ payload }: { payload: Payload }) {
  switch (payload.kind) {
    case "svg": return <SvgBlock svg={payload.svg} />;
    case "chart": return <ChartBlock chart={payload.chart} />;
    case "flashcards": return <Flashcards cards={payload.cards} />;
    case "quiz": return <Quiz questions={payload.questions} />;
    default: return null;
  }
}

function BlockView({ block }: { block: Block }) {
  const { color, shape, space } = useTheme();
  switch (block.kind) {
    case "heading": return <Text variant={block.level === 1 ? "heading" : "subheading"} role="heading" aria-level={block.level + 1}>{plainText(block.spans)}</Text>;
    case "list": return <View style={{ gap: space.xs }}>{block.items.map((item, index) => <View key={index} style={{ flexDirection: "row", gap: space.sm }}><Text variant="small" tone="soft">{block.ordered ? `${index + 1}.` : "•"}</Text><View style={{ flex: 1 }}><Spans spans={item} /></View></View>)}</View>;
    case "checklist": return <Checklist items={block.items} />;
    case "code": return <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ backgroundColor: color.sunken, borderRadius: shape.radius.sm }} contentContainerStyle={{ padding: space.sm }}><Text variant="small" style={{ fontFamily: "monospace" }}>{block.text}</Text></ScrollView>;
    case "math": return <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ backgroundColor: color.sunken, borderRadius: shape.radius.sm }} contentContainerStyle={{ padding: space.sm }}><Text variant="body" accessibilityLabel={readMath(block.text)}>{readMath(block.text)}</Text></ScrollView>;
    case "quote": return <View style={{ borderLeftWidth: 2, borderLeftColor: color.line, paddingLeft: space.sm }}><Spans spans={block.spans} /></View>;
    case "callout": return <Callout tone={block.tone} title={block.title}>{block.blocks.map((inner, index) => <BlockView key={index} block={inner} />)}</Callout>;
    case "table": return (
      <ScrollView horizontal keyboardShouldPersistTaps="handled"><View style={{ borderWidth: 1, borderColor: color.line, borderRadius: shape.radius.sm }}>
        {[block.header, ...block.rows].map((row, rowIndex) => <View key={rowIndex} style={{ flexDirection: "row", borderTopWidth: rowIndex ? 1 : 0, borderTopColor: color.line }}>{row.map((cell, cellIndex) => <View key={cellIndex} style={{ minWidth: 88, padding: space.sm }}>{rowIndex === 0 ? <Text variant="small" style={{ fontWeight: "700" }}>{plainText(cell)}</Text> : <Spans spans={cell} />}</View>)}</View>)}
      </View></ScrollView>
    );
    case "payload": return <PayloadView payload={block.payload} />;
    case "pending": return <View testID="sylvie-pending-block" style={{ padding: space.md, borderRadius: shape.radius.sm, borderWidth: 1, borderStyle: "dashed", borderColor: color.line }}><Text variant="caption" tone="soft">{PENDING[block.payload]}</Text></View>;
    default: return <Spans spans={block.spans} />;
  }
}

/** `live` while the text is still arriving, so a drawing or quiz being written shows a quiet placeholder until its fence closes. */
export function RichText({ text, testID, live = false }: { text: string; testID?: string; live?: boolean }) {
  const { space } = useTheme();
  const blocks = useMemo(() => parseRichText(text, { live }), [text, live]);
  return <View style={{ gap: space.sm }} testID={testID}>{blocks.map((block, index) => <BlockView key={index} block={block} />)}</View>;
}
