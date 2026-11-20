// The real Calculator: Sylf's own math engine, used in place through @sylf/shared, so results match the web app's.
// Each window keeps its own expression, angle mode and recent answers.
import { CalculatorPad, type AngleMode } from "../../../shell/tools/CalculatorPad";
import type { ToolProps } from "./shared";

export default function CalculatorTool({ window, patch }: ToolProps) {
  const expression = typeof window.state.expression === "string" ? window.state.expression : "";
  const angle: AngleMode = window.state.angle === "RAD" ? "RAD" : "DEG";
  const ans = typeof window.state.ans === "number" ? window.state.ans : 0;
  const history = Array.isArray(window.state.history) ? window.state.history.map(String) : [];

  return (
    <CalculatorPad
      expression={expression}
      angle={angle}
      ans={ans}
      history={history}
      testIDPrefix={`calculator-${window.id}`}
      readoutTestIDs={{ expression: `calculator-expression-${window.id}`, result: `calculator-result-${window.id}` }}
      onChange={(next) => patch(next)}
    />
  );
}
