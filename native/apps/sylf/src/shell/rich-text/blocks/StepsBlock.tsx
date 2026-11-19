// A worked example from a checked ```steps payload, shown one step at a time so the student can try the next step before seeing it, with
// the answer last. Which steps are showing lives only on screen; nothing is saved.
import { useState } from "react";
import { View } from "react-native";
import { Button, Text, useTheme } from "@sylf/design-system";
import type { WorkedSteps } from "../payloads";
import { parseInline } from "../parse";
import { Spans } from "../Spans";

export function StepsBlock({ steps }: { steps: WorkedSteps }) {
  const { color, shape, space } = useTheme();
  const count = steps.steps.length;
  const [shown, setShown] = useState(1);
  const answered = !steps.answer || shown > count;
  const done = shown >= count && answered;
  return (
    <View testID="sylvie-steps" style={{ gap: space.sm }}>
      {steps.title ? <Spans spans={parseInline(steps.title)} style={{ fontWeight: "700" }} /> : null}
      {steps.steps.slice(0, shown).map((step, index) => (
        <View key={index} testID="sylvie-step-shown" style={{ flexDirection: "row", gap: space.sm }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: color.accent.line, backgroundColor: color.accent.wash, alignItems: "center", justifyContent: "center" }}>
            <Text variant="caption" tone="accent" style={{ fontWeight: "700" }}>{index + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 2, paddingTop: 1 }}>
            {step.title ? <Spans spans={parseInline(step.title)} style={{ fontWeight: "700" }} /> : null}
            <Spans spans={parseInline(step.body)} />
          </View>
        </View>
      ))}
      {steps.answer && shown > count ? (
        <View testID="sylvie-steps-answer" style={{ padding: space.sm, borderRadius: shape.radius.sm, borderWidth: 1, borderColor: color.positive.mark, backgroundColor: color.positive.wash, gap: 2 }}>
          <Text variant="caption" tone="positive" style={{ fontWeight: "700" }}>Answer</Text>
          <Spans spans={parseInline(steps.answer)} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        {done
          ? <Button title="Start again" size="small" variant="ghost" testID="sylvie-steps-again" onPress={() => setShown(1)} />
          : <>
            <Button title={shown < count ? "Next step" : "Show the answer"} size="small" testID="sylvie-steps-next" onPress={() => setShown((now) => now + 1)} />
            <Button title="Show all" size="small" variant="ghost" testID="sylvie-steps-all" onPress={() => setShown(count + 1)} />
          </>}
        <Text variant="caption" tone="soft" style={{ flex: 1 }} align="right">{Math.min(shown, count)} of {count}</Text>
      </View>
    </View>
  );
}
