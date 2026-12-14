/**
 * @vitest-environment jsdom
 *
 * Focus tool window preferences: text/timer scale steps, resize geometry,
 * and sanitised localStorage persistence.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  EDGE_PULL_THRESHOLD,
  EDGE_SNAP_THRESHOLD,
  FOCUS_TIMER_SCALE_STORAGE_KEY,
  FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY,
  TIMER_SCALE_STEPS,
  TOOL_WINDOW_MIN_HEIGHT,
  TOOL_WINDOW_MIN_WIDTH,
  TOOL_WINDOW_SIZE_STEP,
  canStepScale,
  clampScale,
  clampWindowSize,
  computePullOutPosition,
  computeResizedBox,
  detectDockEdge,
  formatScalePercent,
  getNearestDockEdge,
  loadTimerScale,
  loadToolWindowPreferences,
  sanitizeToolWindowPreferences,
  saveTimerScale,
  saveToolWindowPreference,
  stepScale,
  stepWindowBox,
} from "@/lib/focus-tool-window-preference";

const area = { left: 16, top: 70, right: 1424, bottom: 884 };

describe("scale steps", () => {
  it("clamps into the 85%–160% text range and rejects non-numbers", () => {
    expect(clampScale(0.5)).toBe(0.85);
    expect(clampScale(3)).toBe(1.6);
    expect(clampScale(1.2)).toBe(1.2);
    expect(clampScale("big")).toBe(1);
    expect(clampScale(Number.NaN)).toBe(1);
  });

  it("steps up and down through the list and stops at the ends", () => {
    expect(stepScale(1, 1)).toBe(1.1);
    expect(stepScale(1, -1)).toBe(0.9);
    expect(stepScale(1.6, 1)).toBe(1.6);
    expect(stepScale(0.85, -1)).toBe(0.85);
    expect(canStepScale(1.6, 1)).toBe(false);
    expect(canStepScale(0.85, -1)).toBe(false);
    expect(canStepScale(1, 1)).toBe(true);
  });

  it("moves an off-step value to the nearest step in that direction", () => {
    expect(stepScale(1.05, 1)).toBe(1.1);
    expect(stepScale(1.05, -1)).toBe(1);
  });

  it("uses the timer step list when given", () => {
    expect(clampScale(2, TIMER_SCALE_STEPS)).toBe(1.35);
    expect(stepScale(1, 1, TIMER_SCALE_STEPS)).toBe(1.1);
    expect(stepScale(0.8, -1, TIMER_SCALE_STEPS)).toBe(0.8);
  });

  it("formats as a whole percent", () => {
    expect(formatScalePercent(1.45)).toBe("145%");
    expect(formatScalePercent(0.85)).toBe("85%");
  });
});

describe("window size clamping", () => {
  it("keeps sizes between the minimum and the maximum", () => {
    expect(clampWindowSize({ width: 100, height: 100 }, { width: 900, height: 700 })).toEqual({
      width: TOOL_WINDOW_MIN_WIDTH,
      height: TOOL_WINDOW_MIN_HEIGHT,
    });
    expect(clampWindowSize({ width: 2000, height: 2000 }, { width: 900, height: 700 })).toEqual({
      width: 900,
      height: 700,
    });
  });

  it("never returns a maximum below the minimum", () => {
    expect(clampWindowSize({ width: 900, height: 900 }, { width: 200, height: 100 })).toEqual({
      width: TOOL_WINDOW_MIN_WIDTH,
      height: TOOL_WINDOW_MIN_HEIGHT,
    });
  });

  it("grows a window by one step in place when there is room", () => {
    const box = { x: 500, y: 100, width: 380, height: 500 };
    expect(stepWindowBox(box, 1, area)).toEqual({
      x: 500,
      y: 100,
      width: 380 + TOOL_WINDOW_SIZE_STEP,
      height: 500 + TOOL_WINDOW_SIZE_STEP,
    });
  });

  it("moves a window docked at the right/bottom edge so it can still grow", () => {
    // Right edge at area.right (1424), bottom at area.bottom (884).
    const docked = { x: 1004, y: 384, width: 420, height: 500 };
    const grown = stepWindowBox(docked, 1, area);
    expect(grown.width).toBe(420 + TOOL_WINDOW_SIZE_STEP);
    expect(grown.height).toBe(500 + TOOL_WINDOW_SIZE_STEP);
    expect(grown.x + grown.width).toBe(area.right);
    expect(grown.y + grown.height).toBe(area.bottom);
  });

  it("caps growth at the area and shrinking at the minimum", () => {
    const huge = stepWindowBox({ x: 16, y: 70, width: 1400, height: 810 }, 1, area);
    expect(huge).toEqual({ x: 16, y: 70, width: area.right - area.left, height: area.bottom - area.top });
    expect(stepWindowBox({ x: 500, y: 100, width: 330, height: 250 }, -1, area)).toEqual({
      x: 500,
      y: 100,
      width: TOOL_WINDOW_MIN_WIDTH,
      height: TOOL_WINDOW_MIN_HEIGHT,
    });
  });
});

describe("computeResizedBox", () => {
  const start = { x: 900, y: 200, width: 420, height: 500 };

  it("grows east and south from the corner", () => {
    expect(computeResizedBox(start, "se", 50, 80, area)).toEqual({
      x: 900,
      y: 200,
      width: 470,
      height: 580,
    });
  });

  it("clamps east and south growth to the area", () => {
    const box = computeResizedBox(start, "se", 5000, 5000, area);
    expect(box.x + box.width).toBe(area.right);
    expect(box.y + box.height).toBe(area.bottom);
  });

  it("moves the left side on west drags and keeps the right side fixed", () => {
    const box = computeResizedBox(start, "w", -200, 0, area);
    expect(box).toEqual({ x: 700, y: 200, width: 620, height: 500 });
    expect(box.x + box.width).toBe(start.x + start.width);
  });

  it("stops west growth at the area's left edge", () => {
    const box = computeResizedBox(start, "sw", -5000, 0, area);
    expect(box.x).toBe(area.left);
    expect(box.x + box.width).toBe(start.x + start.width);
  });

  it("never shrinks below the minimum size", () => {
    const east = computeResizedBox(start, "se", -5000, -5000, area);
    expect(east.width).toBe(TOOL_WINDOW_MIN_WIDTH);
    expect(east.height).toBe(TOOL_WINDOW_MIN_HEIGHT);
    const west = computeResizedBox(start, "w", 5000, 0, area);
    expect(west.width).toBe(TOOL_WINDOW_MIN_WIDTH);
    expect(west.x + west.width).toBe(start.x + start.width);
  });

  it("only changes height on a south drag", () => {
    expect(computeResizedBox(start, "s", 300, 40, area)).toEqual({ ...start, height: 540 });
  });
});

describe("persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("drops malformed entries when sanitising", () => {
    expect(
      sanitizeToolWindowPreferences({
        ai: { textScale: 9, width: 500, height: 600 },
        audio: { width: 500 },
        notes: "nope",
        calculator: { textScale: "x", width: 10, height: 10 },
      })
    ).toEqual({
      ai: { textScale: 1.6, width: 500, height: 600 },
      calculator: { width: TOOL_WINDOW_MIN_WIDTH, height: TOOL_WINDOW_MIN_HEIGHT },
    });
    expect(sanitizeToolWindowPreferences(null)).toEqual({});
    expect(sanitizeToolWindowPreferences([1, 2])).toEqual({});
  });

  it("saves per tool, merges patches and removes cleared fields", () => {
    saveToolWindowPreference("ai", { textScale: 1.3 });
    saveToolWindowPreference("ai", { width: 600, height: 700 });
    saveToolWindowPreference("audio", { textScale: 0.9 });
    expect(loadToolWindowPreferences()).toEqual({
      ai: { textScale: 1.3, width: 600, height: 700 },
      audio: { textScale: 0.9 },
    });

    saveToolWindowPreference("ai", { width: undefined, height: undefined });
    saveToolWindowPreference("audio", { textScale: 1 });
    expect(loadToolWindowPreferences()).toEqual({ ai: { textScale: 1.3 } });
  });

  it("survives corrupt JSON", () => {
    window.localStorage.setItem(FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY, "{not json");
    expect(loadToolWindowPreferences()).toEqual({});
  });

  it("stores the timer scale and clears it at 100%", () => {
    expect(loadTimerScale()).toBe(1);
    saveTimerScale(1.2);
    expect(window.localStorage.getItem(FOCUS_TIMER_SCALE_STORAGE_KEY)).toBe("1.2");
    expect(loadTimerScale()).toBe(1.2);
    saveTimerScale(1);
    expect(window.localStorage.getItem(FOCUS_TIMER_SCALE_STORAGE_KEY)).toBeNull();
    window.localStorage.setItem(FOCUS_TIMER_SCALE_STORAGE_KEY, "garbage");
    expect(loadTimerScale()).toBe(1);
  });

  it("persists headerCollapsed only when true and removes it when false", () => {
    expect(sanitizeToolWindowPreferences({
      notes: { headerCollapsed: true },
      ai: { headerCollapsed: false },
      audio: { headerCollapsed: "yes" },
    })).toEqual({
      notes: { headerCollapsed: true },
    });

    saveToolWindowPreference("notes", { headerCollapsed: true });
    expect(loadToolWindowPreferences()).toEqual({ notes: { headerCollapsed: true } });

    saveToolWindowPreference("notes", { headerCollapsed: false });
    expect(loadToolWindowPreferences()).toEqual({});
  });
});

describe("edge docking geometry", () => {
  const workspace = { left: 0, top: 0, width: 1440, height: 900 };

  it("detects left, right, and bottom edges within snap threshold", () => {
    expect(detectDockEdge(20, 450, workspace)).toBe("left");
    expect(detectDockEdge(1440 - EDGE_SNAP_THRESHOLD + 2, 450, workspace)).toBe("right");
    expect(detectDockEdge(720, 900 - 10, workspace)).toBe("bottom");
    expect(detectDockEdge(-30, 450, workspace)).toBe("left");
    expect(detectDockEdge(720, 450, workspace)).toBeNull();
    expect(detectDockEdge(720, 10, workspace)).toBeNull();
  });

  it("picks the nearest edge from window center", () => {
    expect(getNearestDockEdge({ x: 20, y: 200, width: 400, height: 400 }, workspace)).toBe("left");
    expect(getNearestDockEdge({ x: 1000, y: 200, width: 400, height: 400 }, workspace)).toBe("right");
    expect(getNearestDockEdge({ x: 520, y: 480, width: 400, height: 400 }, workspace)).toBe("bottom");
  });

  it("computes clamped pull-out coordinates from each edge", () => {
    const bounds = { minX: 16, maxX: 1004, minY: 70, maxY: 768 };
    const size = { width: 420, height: 500 };

    const fromLeft = computePullOutPosition("left", 10 + EDGE_PULL_THRESHOLD, 300, size, bounds);
    expect(fromLeft.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(fromLeft.y).toBe(278);

    const fromRight = computePullOutPosition("right", 1380, 300, size, bounds);
    expect(fromRight.x).toBe(1000);
    expect(fromRight.y).toBe(278);

    const fromBottom = computePullOutPosition("bottom", 700, 820, size, bounds);
    expect(fromBottom.x).toBe(490);
    expect(fromBottom.y).toBe(344);
  });
});
