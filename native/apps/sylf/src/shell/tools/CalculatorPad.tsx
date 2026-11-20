import { useMemo, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { FocusRing, Press, Segmented, Text, useControlHeight, useInputFormat, useInputMode, useTheme } from "@sylf/design-system";
import { calculator } from "@sylf/shared";

export type AngleMode = "DEG" | "RAD";

const KEYS = [
  ["sin(", "cos(", "tan(", "√("],
  ["(", ")", "^", "÷"],
  ["7", "8", "9", "×"],
  ["4", "5", "6", "−"],
  ["1", "2", "3", "+"],
  ["0", ".", "π", "="],
];
const INSERT: Record<string, string> = { "√(": "sqrt(", "÷": "/", "×": "*", "−": "-", "π": "pi" };
const NAMES: Record<string, string> = {
  "÷": "Divide",
  "×": "Multiply",
  "−": "Minus",
  "+": "Plus",
  "=": "Equals",
  "√(": "Square root",
  "^": "Power",
  "(": "Open bracket",
  ")": "Close bracket",
  ".": "Point",
  "π": "Pi",
};
const HISTORY_LIMIT = 4;

export interface CalculatorPadProps {
  expression: string;
  angle: AngleMode;
  ans: number;
  history: string[];
  onChange: (patch: { expression?: string; angle?: AngleMode; ans?: number; history?: string[] }) => void;
  testIDPrefix?: string;
  /** The readout's test ids, when a caller keeps its own names (Workspace's calculator keeps `calculator-expression-<window>`, which its checks use). */
  readoutTestIDs?: { expression: string; result: string };
  compact?: boolean;
}

export function CalculatorPad({
  expression,
  angle,
  ans,
  history,
  onChange,
  testIDPrefix = "calc",
  readoutTestIDs,
  compact = false,
}: CalculatorPadProps) {
  const { color, shape, space } = useTheme();
  const inputMode = useInputMode();
  const format = useInputFormat();
  const control = useControlHeight();
  const keyHeight = compact ? 38 : format === "touch" ? Math.max(control, 44) : Math.round(control * 0.82);
  const [focused, setFocused] = useState(false);

  const preview = useMemo(() => (expression ? calculator.evaluateMath(expression, angle, ans) : null), [expression, angle, ans]);

  const equals = () => {
    if (!expression || !preview?.success) return;
    onChange({
      expression: preview.result,
      ans: preview.numericValue ?? 0,
      history: [`${expression} = ${preview.result}`, ...history].slice(0, HISTORY_LIMIT),
    });
  };

  const press = (key: string) => {
    if (key === "=") equals();
    else onChange({ expression: expression + (INSERT[key] ?? key) });
  };

  const onKeyDown = (event: { key: string; preventDefault(): void; metaKey: boolean; ctrlKey: boolean; altKey: boolean }) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter" || event.key === "=") {
      event.preventDefault();
      equals();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      onChange({ expression: expression.slice(0, -1) });
    } else if (event.key === "Delete") {
      event.preventDefault();
      onChange({ expression: "" });
    } else if (/^[0-9.+\-*/^()]$/.test(event.key)) {
      event.preventDefault();
      onChange({ expression: expression + event.key });
    }
  };

  return (
    <View
      testID={testIDPrefix}
      {...(Platform.OS === "web" ? { onKeyDown, tabIndex: 0, onFocus: () => setFocused(true), onBlur: () => setFocused(false) } as object : {})}
      style={[{ flex: 1 }, Platform.select({ web: { outlineStyle: "none" } as object, default: {} })]}
    >
      {focused && inputMode === "keyboard" ? <FocusRing radius={shape.radius.sm} inset={4} /> : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        contentContainerStyle={{
          flexGrow: 1,
          width: "100%",
          maxWidth: 560,
          alignSelf: "center",
          justifyContent: compact ? "flex-start" : "center",
          padding: compact ? space.xs : space.sm,
          gap: space.xs,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
          <Segmented
            label="Angle unit"
            value={angle}
            onChange={(next) => onChange({ angle: next })}
            options={[{ value: "DEG", label: "Deg" }, { value: "RAD", label: "Rad" }]}
          />
          <Press
            label="Clear"
            radius={shape.radius.sm}
            height={32}
            onPress={() => onChange({ expression: "" })}
            bodyStyle={{ paddingHorizontal: space.md, height: 32, justifyContent: "center" }}
          >
            <Text variant="small" tone="soft">Clear</Text>
          </Press>
        </View>
        {history.length ? (
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, maxHeight: 56 }} showsVerticalScrollIndicator={false}>
            {history.slice().reverse().map((line, index) => (
              <Text key={`${line}${index}`} variant="micro" tone="soft" align="right" numberOfLines={1}>{line}</Text>
            ))}
          </ScrollView>
        ) : null}
        <View
          accessible
          aria-label={`Expression ${expression || "empty"}. Result ${preview?.result ?? "none"}`}
          style={{ minHeight: space.xxl, justifyContent: "flex-end", alignItems: "flex-end", gap: space.hair }}
        >
          <Text variant="readout" numberOfLines={1} ellipsizeMode="head" testID={readoutTestIDs?.expression ?? `${testIDPrefix}-expression`}>
            {expression || "0"}
          </Text>
          <Text variant="small" tone={preview && !preview.success ? "critical" : "soft"} numberOfLines={1} testID={readoutTestIDs?.result ?? `${testIDPrefix}-result`}>
            {preview ? preview.result : " "}
          </Text>
        </View>
        <View style={{ flexGrow: 1, minHeight: KEYS.length * keyHeight + (KEYS.length - 1) * space.xs, maxHeight: 440, gap: space.xs }}>
          {KEYS.map((row) => (
            <View key={row[0]} style={{ flex: 1, flexDirection: "row", gap: space.xs }}>
              {row.map((key) => (
                <Press
                  key={key}
                  testID={`calc-key-${key}`}
                  label={NAMES[key] ?? key.replace("(", "")}
                  radius={shape.radius.sm}
                  onPress={() => press(key)}
                  style={{ flex: 1 }}
                  bodyStyle={{
                    flex: 1,
                    minHeight: keyHeight,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: key === "=" ? color.emphasis.fill : color.selected,
                  }}
                >
                  <Text variant="small" numberOfLines={1} style={key === "=" ? { color: color.emphasis.on } : undefined}>
                    {key.replace("(", key.length > 2 ? "" : "(")}
                  </Text>
                </Press>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
