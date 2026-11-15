// One reply from Sylvie, as a window shows it. Her `:::card` directives (see `cards.ts`) become titled sections in the order she wrote them, and the text
// around them is drawn as it always was, so a reply written for the canvas reads naturally in a window and a plain reply looks exactly as before. While she
// is still writing (`live`), the open card says so and a drawing or quiz still being written waits as a placeholder.
//
// A reply she wrote on the canvas can carry the steps she showed and the question she ended on. In a window they read inline: her steps as a
// short list above her words, and her question after them, with its choices while it can still be answered here. The pages she found and
// read on the web (Stage 5) are listed under the step they were for, and pages for no step after her words.
import { useMemo } from "react";
import { View } from "react-native";
import { Button, Icon, Text, useTheme, type IconName } from "@sylf/design-system";
import type { SylvieQuestion, SylvieSource, SylvieStep } from "@sylf/backend";
import { parseInline } from "../rich-text/parse";
import { RichText } from "../rich-text/RichText";
import { plainText, Spans } from "../rich-text/Spans";
import { splitCards, type CardSegment } from "./cards";
import { SourceList } from "./SourceList";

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

const STEP_ICON: Record<SylvieStep["status"], IconName> = { pending: "circle", searching: "search", reading: "paper", thinking: "sylvie", done: "check", failed: "warning" };
const STEP_WORDS: Record<SylvieStep["status"], string> = { pending: "To do", searching: "Searching", reading: "Reading", thinking: "Thinking", done: "Done", failed: "Didn't work" };

function Steps({ steps, sources = [], onRetry }: { steps: readonly SylvieStep[]; sources?: readonly SylvieSource[]; onRetry?: (step: SylvieStep) => void }) {
  const { color, space } = useTheme();
  return (
    <View role="list" aria-label="Sylvie's steps" style={{ gap: space.xs }}>
      {steps.map((step) => (
        <View key={step.id} role="listitem" testID={`sylvie-step-${step.id}`} style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Icon name={STEP_ICON[step.status]} size={14} color={step.status === "failed" ? color.critical.ink : step.status === "pending" ? color.inkFaint : color.accent.ink} />
            <Spans spans={parseInline(step.title)} variant="small" style={{ flex: 1 }} />
            <Text variant="caption" tone={step.status === "failed" ? "critical" : "soft"}>{STEP_WORDS[step.status]}</Text>
          </View>
          {step.note ? <Text variant="caption" tone="soft" style={{ marginLeft: 22 }}>{step.note}</Text> : null}
          {sources.some((source) => source.step === step.id) ? <View style={{ marginLeft: 22, marginTop: 2 }}><SourceList sources={sources.filter((source) => source.step === step.id)} testID={`sylvie-step-pages-${step.id}`} /></View> : null}
          {step.status === "failed" && onRetry ? <View style={{ flexDirection: "row", marginLeft: 14 }}><Button title="Try again" size="small" variant="ghost" icon="reset" accessibilityLabel={`Try the step ${step.title} again`} testID={`sylvie-step-retry-${step.id}`} onPress={() => onRetry(step)} /></View> : null}
        </View>
      ))}
    </View>
  );
}

function Question({ question, onAnswer }: { question: SylvieQuestion; onAnswer?: (words: string) => void }) {
  const { color, shape, space } = useTheme();
  return (
    <View testID={`sylvie-question-${question.id}`} style={{ gap: space.sm, padding: space.md, borderRadius: shape.radius.md, borderWidth: 1, borderColor: color.line }}>
      <Text variant="caption" tone="soft">Sylvie asks</Text>
      <Spans spans={parseInline(question.text)} variant="body" />
      {onAnswer && question.choices.length ? (
        <View role="group" aria-label="Choices" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {question.choices.map((choice, index) => <Button key={choice} title={choice} size="small" testID={`sylvie-question-choice-${index}`} onPress={() => onAnswer(choice)} />)}
        </View>
      ) : null}
      {onAnswer && question.allowFree ? <Text variant="caption" tone="soft">Or answer in your own words below.</Text> : null}
      {question.answer ? <Text variant="small" tone="soft">You answered: {question.answer}</Text> : null}
    </View>
  );
}

export interface SylvieMessageProps {
  text: string;
  live?: boolean;
  testID?: string;
  /** Steps she showed on the canvas, read back with her reply. */
  steps?: readonly SylvieStep[];
  /** The question she ended on, read back with her reply. */
  question?: SylvieQuestion;
  /** Pages she found and read on the web, read back with her reply. */
  sources?: readonly SylvieSource[];
  /** Present while her question can be answered here: sends one of its choices as the answer. */
  onAnswer?: (words: string) => void;
  /** Asks her to try a step that did not work again. */
  onRetry?: (step: SylvieStep) => void;
}

export function SylvieMessage({ text, live = false, testID, steps, question, sources, onAnswer, onRetry }: SylvieMessageProps) {
  const { space } = useTheme();
  const split = useMemo(() => splitCards(text, { live }), [text, live]);
  // A reply that is only her question has its words in the question already.
  const words = question && split.answer.trim() === question.text.trim() && !split.cards.length ? null : split;
  const stepIds = new Set((steps ?? []).map((step) => step.id));
  const loose = (sources ?? []).filter((source) => !source.step || !stepIds.has(source.step));
  if (!steps?.length && !question && !sources?.length && words && !words.cards.length) return <RichText text={words.answer} live={live} testID={testID} />;
  const last = (words?.segments.length ?? 0) - 1;
  return (
    <View style={{ gap: space.md }} testID={testID}>
      {steps?.length ? <Steps steps={steps} sources={sources} onRetry={onRetry} /> : null}
      {words ? (words.cards.length ? words.segments.map((segment, index) => (segment.kind === "card"
        ? <CardSection key={`card-${segment.id}`} card={segment} live={live} />
        : <RichText key={`text-${index}`} text={segment.body} live={live && index === last} />)) : <RichText text={words.answer} live={live} />) : null}
      {loose.length ? <View style={{ gap: space.xs }}><Text variant="caption" tone="soft">Pages Sylvie found</Text><SourceList sources={loose} first={3} testID="sylvie-pages" /></View> : null}
      {question ? <Question question={question} onAnswer={onAnswer} /> : null}
    </View>
  );
}
