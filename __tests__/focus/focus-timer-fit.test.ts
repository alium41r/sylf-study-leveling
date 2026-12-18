import { describe, expect, it } from "vitest";
import { fitTimerScale, MIN_FIT_SCALE } from "@/lib/focus-timer-fit";

describe("fitTimerScale", () => {
  it("keeps the requested scale when the timer fits", () => {
    expect(fitTimerScale({ requestedScale: 1.2, availableHeight: 600, naturalHeight: 250 })).toBe(1.2);
  });

  it("caps an oversized request to the available height", () => {
    expect(fitTimerScale({ requestedScale: 1.35, availableHeight: 300, naturalHeight: 250 })).toBe(1.2);
  });

  it("accounts for the placement scale applied inside the shell", () => {
    expect(
      fitTimerScale({ requestedScale: 1.35, placementScale: 1.2, availableHeight: 300, naturalHeight: 250 })
    ).toBe(1);
  });

  it("never shrinks below the floor and ignores unmeasured input", () => {
    expect(fitTimerScale({ requestedScale: 1, availableHeight: 40, naturalHeight: 250 })).toBe(MIN_FIT_SCALE);
    expect(fitTimerScale({ requestedScale: 1.1, availableHeight: 0, naturalHeight: 0 })).toBe(1.1);
  });
});
