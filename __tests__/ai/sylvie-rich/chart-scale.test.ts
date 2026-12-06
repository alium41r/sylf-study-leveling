import { describe, expect, it } from "vitest";
import { axisLabels, chartScale } from "@/lib/ai/sylvie/rich/chart-scale";

describe("chart labels", () => {
  it("writes labels that fit under their bars", () => {
    expect(axisLabels(["10°", "20°", "30°"], 8)).toEqual({ axis: ["10°", "20°", "30°"], key: null });
  });
  it("numbers every bar and gives a key when any label would be cut", () => {
    // Stage 6 live run: six kinds of mistake, cut to "Missin", "Wrong", "Forget", "Sign/u", "Roundi".
    const labels = ["Missing force or wrong direction", "Wrong component used", "Forgets friction limit", "Sign/units dropped", "Rounding or algebra slip", "Uses m instead of mg"];
    expect(axisLabels(labels, 6)).toEqual({ axis: ["1", "2", "3", "4", "5", "6"], key: labels });
  });
  it("keeps a scale that includes zero", () => {
    expect(chartScale([7, 6, 5, 4, 3, 2])).toEqual({ low: 0, high: 8, step: 2 });
  });
});
