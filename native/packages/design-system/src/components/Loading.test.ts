import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "web", select: (map: Record<string, unknown>) => map.web ?? map.default },
  View: "View",
}));

vi.mock("react-native-reanimated", () => ({
  default: { View: "Animated.View" },
  Easing: { inOut: (fn: unknown) => fn, out: (fn: unknown) => fn, sin: () => 0, quad: () => 0 },
  ReduceMotion: { Never: "never" },
  cancelAnimation: vi.fn(),
  useAnimatedStyle: (fn: () => unknown) => fn(),
  useSharedValue: (value: number) => ({ value }),
  withDelay: (_ms: number, value: number) => value,
  withRepeat: (value: number) => value,
  withSequence: (value: number) => value,
  withTiming: (value: number) => value,
}));

vi.mock("../primitives/Marker", () => ({ Marker: "Marker" }));
vi.mock("../primitives/Plane", () => ({ Plane: "Plane" }));
vi.mock("../primitives/Text", () => ({ Text: "Text" }));
vi.mock("../theme/context", () => ({
  useTheme: () => ({
    color: { line: "#ccc", accent: { mote: "#6366f1" } },
    motion: { reduced: false, amount: 1, fade: { quick: 110, base: 180 }, enterTravel: 8 },
    shape: { radius: { xs: 4, sm: 7, md: 10, lg: 14, xl: 20, full: 999 } },
    space: { hair: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, air: 48, sky: 72 },
  }),
}));

import {
  LOADING_DELAY_MS,
  LOADING_LONG_WAIT_MS,
  LOADING_MIN_SHOW_MS,
  createDeferredLoadingController,
} from "./Loading";

describe("Loading timing constants", () => {
  it("exports the expected perceived-speed defaults", () => {
    expect(LOADING_DELAY_MS).toBe(150);
    expect(LOADING_MIN_SHOW_MS).toBe(300);
    expect(LOADING_LONG_WAIT_MS).toBe(1500);
  });
});

describe("createDeferredLoadingController (useDeferredLoading engine)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-25T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("never sets visible = true for a fast load (<150 ms) and adds 0 ms wait", () => {
    const controller = createDeferredLoadingController();
    const seen: boolean[] = [];
    controller.subscribe(() => seen.push(controller.getSnapshot().visible));

    controller.update(true);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });

    vi.advanceTimersByTime(100);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });

    // Load finishes at 100 ms (< 150 ms delay).
    controller.update(false);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });

    // Even after advancing well past delay + min-hold, loader never appears.
    vi.advanceTimersByTime(1000);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });
    expect(seen).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    controller.dispose();
  });

  it("sets visible = true at exactly 150 ms for loads >= 150 ms", () => {
    const controller = createDeferredLoadingController();
    controller.update(true);

    vi.advanceTimersByTime(149);
    expect(controller.getSnapshot().visible).toBe(false);

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({ visible: true, slow: false });

    controller.dispose();
  });

  it("holds visible = true until 450 ms (150 + 300 ms min-hold) when load ends at 220 ms", () => {
    const controller = createDeferredLoadingController();
    controller.update(true);

    // Shown at t = 150 ms.
    vi.advanceTimersByTime(150);
    expect(controller.getSnapshot().visible).toBe(true);

    // Load ends at t = 220 ms (only 70 ms shown so far; 230 ms remaining in min-hold).
    vi.advanceTimersByTime(70);
    controller.update(false);
    expect(controller.getSnapshot().visible).toBe(true);

    // Still visible at t = 449 ms.
    vi.advanceTimersByTime(229);
    expect(controller.getSnapshot().visible).toBe(true);

    // Turns false at t = 450 ms.
    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });
    expect(vi.getTimerCount()).toBe(0);

    controller.dispose();
  });

  it("turns visible = false immediately at 600 ms when load ends past min-hold", () => {
    const controller = createDeferredLoadingController();
    controller.update(true);

    vi.advanceTimersByTime(150);
    expect(controller.getSnapshot().visible).toBe(true);

    // Advance to t = 600 ms (450 ms shown > 300 ms min-hold).
    vi.advanceTimersByTime(450);
    controller.update(false);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });
    expect(vi.getTimerCount()).toBe(0);

    controller.dispose();
  });

  it("keeps visible = false whenever hasData is true", () => {
    const controller = createDeferredLoadingController();
    controller.update(true, { hasData: true });

    vi.advanceTimersByTime(2000);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });
    expect(vi.getTimerCount()).toBe(0);

    // Even if a loader was visible, arriving data (hasData: true) clears it immediately with 0 ms wait.
    controller.update(true, { hasData: false });
    vi.advanceTimersByTime(150);
    expect(controller.getSnapshot().visible).toBe(true);

    controller.update(true, { hasData: true });
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });
    expect(vi.getTimerCount()).toBe(0);

    controller.dispose();
  });

  it("flips slow = true after longWaitMs and resets slow = false when loading ends", () => {
    const controller = createDeferredLoadingController();
    controller.update(true);

    vi.advanceTimersByTime(LOADING_LONG_WAIT_MS - 1);
    expect(controller.getSnapshot()).toEqual({ visible: true, slow: false });

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({ visible: true, slow: true });

    controller.update(false);
    expect(controller.getSnapshot()).toEqual({ visible: false, slow: false });
    expect(vi.getTimerCount()).toBe(0);

    // Custom longWaitMs is respected.
    controller.update(true, { delayMs: 50, minShowMs: 100, longWaitMs: 400 });
    vi.advanceTimersByTime(50);
    expect(controller.getSnapshot()).toEqual({ visible: true, slow: false });
    vi.advanceTimersByTime(350);
    expect(controller.getSnapshot()).toEqual({ visible: true, slow: true });

    controller.dispose();
  });

  it("cancels pending min-hold hide if loading restarts before min-hold expires", () => {
    const controller = createDeferredLoadingController();
    controller.update(true);
    vi.advanceTimersByTime(150);
    expect(controller.getSnapshot().visible).toBe(true);

    // Stop at 200 ms -> hold timer scheduled for 450 ms.
    vi.advanceTimersByTime(50);
    controller.update(false);
    expect(controller.getSnapshot().visible).toBe(true);

    // Restart loading at 300 ms -> cancels hold timer and remains visible past 450 ms.
    vi.advanceTimersByTime(100);
    controller.update(true);
    vi.advanceTimersByTime(300);
    expect(controller.getSnapshot().visible).toBe(true);

    controller.dispose();
  });

  it("leaks zero timers on unmount/dispose across delay, min-hold, and slow phases", () => {
    // Phase 1: dispose during initial delay window
    const c1 = createDeferredLoadingController();
    const listener1 = vi.fn();
    c1.subscribe(listener1);
    c1.update(true);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    c1.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(listener1).not.toHaveBeenCalled();

    // Phase 2: dispose during min-hold window
    const c2 = createDeferredLoadingController();
    const listener2 = vi.fn();
    c2.subscribe(listener2);
    c2.update(true);
    vi.advanceTimersByTime(150);
    expect(listener2).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(50);
    c2.update(false);
    expect(vi.getTimerCount()).toBe(1);
    c2.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(listener2).toHaveBeenCalledTimes(1);
  });
});
