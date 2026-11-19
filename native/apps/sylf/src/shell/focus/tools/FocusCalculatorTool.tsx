import { useState } from "react";
import { Stack, Text } from "@sylf/design-system";
import { CalculatorPad, type AngleMode } from "../../tools/CalculatorPad";

export function FocusCalculatorTool() {
  const [state, setState] = useState<{ expression: string; angle: AngleMode; ans: number; history: string[] }>({
    expression: "",
    angle: "DEG",
    ans: 0,
    history: [],
  });

  return (
    <Stack gap="sm" flex={1} testID="focus-calculator-tool">
      <Text variant="caption" tone="soft">Scientific calculator (DEG/RAD, ans, math expressions)</Text>
      <CalculatorPad
        expression={state.expression}
        angle={state.angle}
        ans={state.ans}
        history={state.history}
        compact
        testIDPrefix="focus-calc"
        onChange={(patch) => setState((prev) => ({ ...prev, ...patch }))}
      />
    </Stack>
  );
}
