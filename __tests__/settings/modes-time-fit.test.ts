import { describe, expect, it } from "vitest";
import { fitPlan, suggestMode, type FitPlan } from "@/app/settings/modes/components/time-fit";

const rounds = (focus: number, rest: number, count: number) => Array.from({ length: count }, () => ({ focus, rest }));
const plans: FitPlan[] = [
  { id: "pomodoro", rounds: rounds(25, 5, 4) },
  { id: "sprint", rounds: rounds(10, 2, 6) },
  { id: "deepwork", rounds: rounds(90, 20, 1) },
];

describe("time fit", () => {
  it("counts complete focus+break rounds, capped by the plan", () => {
    expect(fitPlan(65, plans[0])).toEqual({ id: "pomodoro", rounds: 2, leftover: 5 });
    expect(fitPlan(500, plans[0]).rounds).toBe(4);
    expect(fitPlan(29, plans[0]).rounds).toBe(0);
  });
  it("suggests the least leftover, then more rounds, then earlier plan", () => {
    expect(suggestMode(90, plans)?.id).toBe("pomodoro");
    expect(suggestMode(60, plans)?.id).toBe("sprint");
    expect(suggestMode(72, plans)?.id).toBe("sprint");
    expect(suggestMode(110, plans)?.id).toBe("deepwork");
    expect(suggestMode(24, [{ id: "a", rounds: rounds(10, 2, 3) }, { id: "b", rounds: rounds(12, 0, 3) }])?.id).toBe("a");
    expect(suggestMode(24, [{ id: "a", rounds: rounds(12, 0, 3) }, { id: "b", rounds: rounds(10, 2, 3) }])?.id).toBe("a");
  });
  it("suggests nothing when no full round fits", () => {
    expect(suggestMode(5, plans)).toBeNull();
    expect(suggestMode(60, [])).toBeNull();
  });
});
