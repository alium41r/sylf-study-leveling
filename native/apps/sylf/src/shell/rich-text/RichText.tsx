// Draws Sylvie's replies. Everything is drawn as Text or as react-native-svg built from a checked tree: nothing the model wrote is run, and a link opens
// only when it is http(s) and the person taps it. Drawings, charts, graphs, worked steps, flashcards and quizzes are drawn only after `parsePayload` accepted them; anything it
// refused arrives here as a code block and is shown as written.
// Maths is typeset by KaTeX in the web build and the desktop app (`MathText.web.tsx`), and read into plain Unicode by `readMath` on the phone and tablet
// (`MathText.tsx`), so a formula is legible everywhere. A typesetter on the tablet is planned with the canvas polish. Unknown LaTeX shows as written.
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { Text, useTheme } from "@sylf/design-system";
import { BlockMath } from "./MathText";
import { parseRichText, type Block, type Span } from "./parse";
import type { Payload, PayloadKind } from "./payloads";
import { plainText, Spans } from "./Spans";
import { Callout } from "./blocks/Callout";
import { ChartBlock } from "./blocks/ChartBlock";
import { Checklist } from "./blocks/Checklist";
import { Flashcards } from "./blocks/Flashcards";
import { PlotBlock } from "./blocks/PlotBlock";
import { Quiz } from "./blocks/Quiz";
import { StepsBlock } from "./blocks/StepsBlock";
import { SvgBlock } from "./blocks/SvgBlock";
import { tableShares, tableWidth } from "./blocks/table-layout";

const PENDING: Record<PayloadKind, string> = { svg: "Drawing…", chart: "Making a chart…", flashcards: "Making flashcards…", quiz: "Writing a quiz…", steps: "Working it out…", plot: "Drawing a graph…" };

function PayloadView({ payload }: { payload: Payload }) {
  switch (payload.kind) {
    case "svg": return <SvgBlock svg={payload.svg} />;
    case "chart": return <ChartBlock chart={payload.chart} />;
    case "flashcards": return <Flashcards cards={payload.cards} />;
    case "quiz": return <Quiz questions={payload.questions} />;
    case "steps": return <StepsBlock steps={payload.steps} />;
    case "plot": return <PlotBlock plot={payload.plot} />;
    default: return null;
  }
}

/**
 * A table laid out by columns: every row has the same column widths (shares of the table's width, by `tableShares`), and a long cell wraps
 * inside its column rather than running past the edge of the card. The table fills the width it is given; only one with more columns than fit
 * is wider, and scrolls sideways.
 */
function TableBlock({ header, rows }: { header: Span[][]; rows: Span[][][] }) {
  const { color, shape, space } = useTheme();
  const [available, setAvailable] = useState(0);
  const all = useMemo(() => [header, ...rows], [header, rows]);
  const shares = useMemo(() => tableShares(all.map((row) => row.map(plainText))), [all]);
  const width = tableWidth(available, shares);
  return (
    <View testID="sylvie-table" onLayout={(event) => setAvailable(event.nativeEvent.layout.width)}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled">
        <View role="table" style={{ width: width || undefined, borderWidth: 1, borderColor: color.line, borderRadius: shape.radius.sm }}>
          {all.map((row, rowIndex) => (
            <View key={rowIndex} role="row" style={{ flexDirection: "row", borderTopWidth: rowIndex ? 1 : 0, borderTopColor: color.line }}>
              {shares.map((share, cellIndex) => (
                <View key={cellIndex} role={rowIndex === 0 ? "columnheader" : "cell"} style={{ flexGrow: share, flexShrink: 1, flexBasis: 0, minWidth: 0, padding: space.sm }}>
                  {row[cellIndex] ? (rowIndex === 0 ? <Spans spans={row[cellIndex]!} style={{ fontWeight: "700" }} /> : <Spans spans={row[cellIndex]!} />) : null}
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function BlockView({ block }: { block: Block }) {
  const { color, shape, space } = useTheme();
  switch (block.kind) {
    case "heading": return <Spans spans={block.spans} variant={block.level === 1 ? "heading" : "subheading"} role="heading" aria-level={block.level + 1} />;
    case "list": return <View style={{ gap: space.xs }}>{block.items.map((item, index) => <View key={index} style={{ flexDirection: "row", gap: space.sm }}><Text variant="small" tone="soft">{block.ordered ? `${index + 1}.` : "•"}</Text><View style={{ flex: 1 }}><Spans spans={item} /></View></View>)}</View>;
    case "checklist": return <Checklist items={block.items} />;
    case "code": return <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ backgroundColor: color.sunken, borderRadius: shape.radius.sm }} contentContainerStyle={{ padding: space.sm }}><Text variant="small" style={{ fontFamily: "monospace" }}>{block.text}</Text></ScrollView>;
    case "math": return <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ backgroundColor: color.sunken, borderRadius: shape.radius.sm }} contentContainerStyle={{ padding: space.sm }}><BlockMath tex={block.text} /></ScrollView>;
    case "quote": return <View style={{ borderLeftWidth: 2, borderLeftColor: color.line, paddingLeft: space.sm }}><Spans spans={block.spans} /></View>;
    case "callout": return <Callout tone={block.tone} title={block.title}>{block.blocks.map((inner, index) => <BlockView key={index} block={inner} />)}</Callout>;
    case "table": return <TableBlock header={block.header} rows={block.rows} />;
    case "payload": return <PayloadView payload={block.payload} />;
    case "rule": return <View role="separator" style={{ height: 1, backgroundColor: color.line, marginVertical: space.xs }} />;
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
