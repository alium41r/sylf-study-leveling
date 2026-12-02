import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ReactNode } from "react";

const { platformState, useSharedValueSpy, useAnimatedStyleSpy } = vi.hoisted(() => ({
  platformState: { OS: "android" as "android" | "ios" | "web" },
  useSharedValueSpy: vi.fn((value: number) => ({ value })),
  useAnimatedStyleSpy: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return platformState.OS;
    },
    select: (map: Record<string, unknown>) => map[platformState.OS] ?? map.default,
  },
  Pressable: ({ children }: { children?: ReactNode | ((state: { pressed: boolean }) => ReactNode) }) =>
    createElement("pressable", null, typeof children === "function" ? children({ pressed: false }) : children),
  StyleSheet: { absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } },
  View: ({ children }: { children?: ReactNode }) => createElement("view", null, children),
}));

vi.mock("react-native-reanimated", () => ({
  default: {
    View: ({ children }: { children?: ReactNode }) => createElement("animated-view", null, children),
  },
  useSharedValue: (value: number) => useSharedValueSpy(value),
  useAnimatedStyle: (fn: () => unknown) => useAnimatedStyleSpy(fn),
}));

vi.mock("../theme/context", () => ({
  useTheme: () => ({
    motion: { amount: 1, reduced: false, pressScale: 0.98, fade: { quick: 110, base: 180 } },
    material: { pressDepth: 1 },
    shape: { radius: { md: 10 } },
    color: { press: "rgba(0,0,0,0.08)", focus: "#6366f1" },
  }),
  useInputFormat: () => "touch",
}));

vi.mock("../runtime/motion", () => ({
  fade: (value: number) => value,
  move: (value: number) => value,
}));

vi.mock("../runtime/input-listeners", () => ({
  focusImpliesKeyboard: false,
}));

vi.mock("../runtime/input", () => ({
  setInputMode: vi.fn(),
  useInputMode: () => "pointer",
}));

import { Press } from "./Press";

describe("Press Reanimated overhead guard", () => {
  beforeEach(() => {
    useSharedValueSpy.mockClear();
    useAnimatedStyleSpy.mockClear();
  });

  it("allocates zero Reanimated shared values, worklets, or Animated.Views when feedback='none' on web", () => {
    platformState.OS = "web";
    const markup = renderToStaticMarkup(createElement(Press, { feedback: "none", label: "Static" }, "Open"));
    expect(useSharedValueSpy).not.toHaveBeenCalled();
    expect(useAnimatedStyleSpy).not.toHaveBeenCalled();
    expect(markup).not.toContain("animated-view");
    expect(markup).toContain("pressable");
  });

  it("allocates zero Reanimated shared values, worklets, or Animated.Views on native Android even for feedback='sink'", () => {
    platformState.OS = "android";
    const markup = renderToStaticMarkup(createElement(Press, { feedback: "sink", label: "Tap" }, "Go"));
    expect(useSharedValueSpy).not.toHaveBeenCalled();
    expect(useAnimatedStyleSpy).not.toHaveBeenCalled();
    expect(markup).not.toContain("animated-view");
    expect(markup).toContain("pressable");
  });

  it("keeps desktop Reanimated hover/press animations on web when feedback!='none'", () => {
    platformState.OS = "web";
    const markup = renderToStaticMarkup(createElement(Press, { feedback: "surface", label: "Hover" }, "Click"));
    expect(useSharedValueSpy).toHaveBeenCalledTimes(2);
    expect(useAnimatedStyleSpy).toHaveBeenCalledTimes(2);
    expect(markup).toContain("animated-view");
  });
});
