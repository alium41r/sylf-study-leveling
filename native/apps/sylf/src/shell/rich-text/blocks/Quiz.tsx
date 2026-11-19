// A short quiz from a checked ```quiz payload. A question with choices is answered by tapping one, and then says whether it was right and shows the
// explanation; a question without choices hides its answer until "Show answer". The score and the answers live only on screen; "Try again" clears them.
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Icon, Press, Text, useTheme } from "@sylf/design-system";
import type { QuizQuestion } from "../payloads";
import { parseInline } from "../parse";
import { plainText, Spans } from "../Spans";
import { choiceOrder, quizScore } from "./quiz-score";

const LETTERS = "ABCDEF";

function Question({ item, number, picked, onPick }: { item: QuizQuestion; number: number; picked: number | "shown" | undefined; onPick: (choice: number | "shown") => void }) {
  const { color, shape, space } = useTheme();
  const answered = picked !== undefined;
  // Shown shuffled (`choiceOrder`), lettered by where each stands; each keeps its own index for marking.
  const order = useMemo(() => (item.choices ? choiceOrder(item.question, item.choices) : []), [item]);
  return (
    <View testID={`sylvie-quiz-question-${number}`} style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Text variant="small" tone="soft">{number}.</Text>
        <View style={{ flex: 1 }}><Spans spans={parseInline(item.question)} variant="small" /></View>
      </View>
      {item.choices ? (
        <View role="radiogroup" style={{ gap: space.xs }}>
          {order.map((index, position) => {
            const choice = item.choices![index]!;
            const right = answered && index === item.answer;
            const wrong = answered && index === picked && index !== item.answer;
            const spans = parseInline(choice);
            return (
              <Press key={index} role="radio" checked={picked === index} disabled={answered} testID={`sylvie-quiz-choice-${number}-${index}`}
                label={`${LETTERS[position]}: ${plainText(spans)}${right ? ", right answer" : wrong ? ", not right" : ""}`} onPress={() => onPick(index)} radius={shape.radius.sm}
                bodyStyle={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: shape.radius.sm, borderWidth: 1,
                  borderColor: right ? color.positive.mark : wrong ? color.critical.mark : color.line, backgroundColor: right ? color.positive.wash : wrong ? color.critical.wash : color.raised }}>
                <Text variant="caption" tone={right ? "positive" : wrong ? "critical" : "soft"}>{LETTERS[position]}</Text>
                <View style={{ flex: 1 }}><Spans spans={spans} variant="small" /></View>
                {right ? <Icon name="check" size={16} color={color.positive.ink} /> : wrong ? <Icon name="close" size={16} color={color.critical.ink} /> : null}
              </Press>
            );
          })}
        </View>
      ) : answered ? (
        <View style={{ gap: 2, paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: color.accent.line }}>
          <Text variant="caption" tone="accent">Answer</Text>
          <Spans spans={parseInline(item.answer)} variant="small" />
        </View>
      ) : (
        <View style={{ alignSelf: "flex-start" }}><Button title="Show answer" size="small" variant="ghost" testID={`sylvie-quiz-show-${number}`} onPress={() => onPick("shown")} /></View>
      )}
      {answered && item.choices ? <Text variant="caption" tone={picked === item.answer ? "positive" : "critical"}>{picked === item.answer ? "Right." : `Not quite. The answer is ${LETTERS[order.indexOf(item.answer)]}.`}</Text> : null}
      {answered && item.explain ? <Spans spans={parseInline(item.explain)} variant="small" tone="soft" /> : null}
    </View>
  );
}

export function Quiz({ questions }: { questions: QuizQuestion[] }) {
  const { color, shape, space } = useTheme();
  const [picks, setPicks] = useState<Record<number, number | "shown">>({});
  const choosing = questions.filter((item) => item.choices);
  const marked = choosing.filter((item) => picks[questions.indexOf(item)] !== undefined);
  const right = marked.filter((item) => picks[questions.indexOf(item)] === item.answer).length;
  const touched = Object.keys(picks).length > 0;
  return (
    <View testID="sylvie-quiz" style={{ gap: space.lg, padding: space.md, borderRadius: shape.radius.md, borderWidth: 1, borderColor: color.line }}>
      {questions.map((item, index) => <Question key={index} item={item} number={index + 1} picked={picks[index]} onPick={(choice) => setPicks((old) => (old[index] !== undefined ? old : { ...old, [index]: choice }))} />)}
      {touched ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          {choosing.length ? <Text variant="caption" tone="soft" style={{ flex: 1 }} testID="sylvie-quiz-score">{quizScore(right, marked.length, choosing.length)}</Text> : <View style={{ flex: 1 }} />}
          <Button title="Try again" size="small" variant="ghost" icon="reset" testID="sylvie-quiz-reset" onPress={() => setPicks({})} />
        </View>
      ) : null}
    </View>
  );
}
