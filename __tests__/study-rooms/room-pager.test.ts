import { describe, expect, it } from "vitest";
import {
  classifyGesture,
  decideWheelPage,
  dragProgress,
  pageFromHash,
  resolveSwipePage,
} from "@/app/social/components/study-room/useRoomPager";

describe("room pager logic", () => {
  it("classifies gestures by axis", () => {
    expect(classifyGesture(10, 5)).toBe("pending");
    expect(classifyGesture(-40, 10)).toBe("horizontal");
    expect(classifyGesture(40, 40)).toBe("vertical");
    expect(classifyGesture(20, 20)).toBe("pending");
    expect(classifyGesture(5, 60)).toBe("vertical");
  });

  it("commits a swipe by distance or flick", () => {
    expect(resolveSwipePage(0, -120, 400)).toBe(1);
    expect(resolveSwipePage(0, -30, 400)).toBe(0);
    expect(resolveSwipePage(0, -30, 400, -0.8)).toBe(1);
    expect(resolveSwipePage(1, 120, 400)).toBe(0);
    expect(resolveSwipePage(1, -120, 400)).toBe(1);
    expect(resolveSwipePage(0, 200, 400)).toBe(0);
  });

  it("handles wheel threshold, direction and cooldown", () => {
    expect(decideWheelPage(0, 80, 5, 1000, 0)).toBe(1);
    expect(decideWheelPage(1, -80, 5, 1000, 0)).toBe(0);
    expect(decideWheelPage(0, 10, 0, 1000, 0)).toBeNull();
    expect(decideWheelPage(0, 80, 90, 1000, 0)).toBeNull();
    expect(decideWheelPage(0, 80, 5, 1200, 1000)).toBeNull();
    expect(decideWheelPage(0, -80, 5, 1000, 0)).toBeNull();
  });

  it("parses hash and rubber-bands drag progress", () => {
    expect(pageFromHash("#people")).toBe(1);
    expect(pageFromHash("")).toBe(0);
    expect(dragProgress(0, -200, 400)).toBe(0.5);
    expect(dragProgress(0, 100, 400)).toBeLessThan(0);
    expect(dragProgress(1, -100, 400)).toBeGreaterThan(1);
  });
});
