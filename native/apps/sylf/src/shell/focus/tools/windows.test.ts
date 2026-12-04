import { describe, expect, it } from "vitest";
import {
  EMPTY_TOOL_WINDOWS,
  TOOL_SIZES,
  WINDOW_GAP,
  clampWindows,
  closeWindow,
  createToolWindowsStore,
  displayRect,
  focusWindow,
  keepFront,
  maxOpenWindows,
  minimizeWindow,
  moveWindow,
  openWindow,
  resizeWindow,
  tidyWindows,
  toggleMaximized,
  toggleWindow,
  type ToolBounds,
} from "./windows";

const WIDE: ToolBounds = { left: 16, top: 68, right: 1424, bottom: 820 };

describe("Focus tool windows", () => {
  it("caps open windows: one without multi-window, two or three with it", () => {
    expect(maxOpenWindows(1600, false)).toBe(1);
    expect(maxOpenWindows(1200, true)).toBe(2);
    expect(maxOpenWindows(1440, true)).toBe(3);
  });

  it("opens a tool in the bottom-right corner, then the next beside it rather than on top", () => {
    const one = openWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 3);
    const audio = one.windows[0]!;
    expect(audio).toMatchObject({ id: "audio", x: WIDE.right - TOOL_SIZES.audio.width, y: WIDE.bottom - TOOL_SIZES.audio.height, minimized: false });
    expect(one.focused).toBe("audio");

    const two = openWindow(one, "scratchpad", WIDE, 3);
    const pad = two.windows.find((w) => w.id === "scratchpad")!;
    expect(pad.x + pad.width).toBeLessThanOrEqual(audio.x - WINDOW_GAP + 1);
    expect(two.focused).toBe("scratchpad");
    expect(pad.z).toBeGreaterThan(audio.z);
  });

  it("places a narrower tool clear of a wider one, and a third beside both", () => {
    let state = openWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 3);
    state = openWindow(state, "checklist", WIDE, 3);
    state = openWindow(state, "scratchpad", WIDE, 3);
    const [audio, checklist, pad] = ["audio", "checklist", "scratchpad"].map((id) => state.windows.find((w) => w.id === id)!);
    expect(checklist!.x + checklist!.width).toBe(audio!.x - WINDOW_GAP);
    expect(pad!.x + pad!.width).toBe(checklist!.x - WINDOW_GAP);
  });

  it("closes the window furthest back when the limit is reached", () => {
    let state = openWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 2);
    state = openWindow(state, "checklist", WIDE, 2);
    state = focusWindow(state, "audio");
    state = openWindow(state, "calculator", WIDE, 2);
    expect(state.windows.map((w) => w.id).sort()).toEqual(["audio", "calculator"]);

    const single = openWindow(state, "sylvie", WIDE, 1);
    expect(single.windows.map((w) => w.id)).toEqual(["sylvie"]);
  });

  it("toggles: open, bring forward when behind or minimized, close when in front", () => {
    let state = toggleWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 3);
    state = toggleWindow(state, "quest", WIDE, 3);
    expect(state.focused).toBe("quest");
    state = toggleWindow(state, "audio", WIDE, 3);
    expect(state.focused).toBe("audio");
    expect(state.windows).toHaveLength(2);
    state = toggleWindow(state, "audio", WIDE, 3);
    expect(state.windows.map((w) => w.id)).toEqual(["quest"]);

    state = minimizeWindow(state, "quest");
    expect(state.focused).toBeNull();
    state = toggleWindow(state, "quest", WIDE, 3);
    expect(state.windows[0]).toMatchObject({ id: "quest", minimized: false });
    expect(state.focused).toBe("quest");
  });

  it("minimizing hands focus to the next window in front, closing does too", () => {
    let state = openWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 3);
    state = openWindow(state, "checklist", WIDE, 3);
    state = minimizeWindow(state, "checklist");
    expect(state.focused).toBe("audio");
    state = closeWindow(state, "audio");
    expect(state.focused).toBeNull();
    expect(state.windows.map((w) => w.id)).toEqual(["checklist"]);
  });

  it("maximizes into the whole room and moving or resizing restores it", () => {
    let state = openWindow(EMPTY_TOOL_WINDOWS, "scratchpad", WIDE, 3);
    state = toggleMaximized(state, "scratchpad");
    const window = state.windows[0]!;
    expect(displayRect(window, WIDE)).toEqual({ x: WIDE.left, y: WIDE.top, width: WIDE.right - WIDE.left, height: WIDE.bottom - WIDE.top });
    state = moveWindow(state, "scratchpad", 200, 200, WIDE);
    expect(state.windows[0]).toMatchObject({ x: 200, y: 200, maximized: false });
  });

  it("keeps moves inside the room and resizes above each tool's minimum", () => {
    let state = openWindow(EMPTY_TOOL_WINDOWS, "calculator", WIDE, 3);
    state = moveWindow(state, "calculator", -500, 5000, WIDE);
    const moved = state.windows[0]!;
    expect(moved.x).toBe(WIDE.left);
    expect(moved.y + moved.height).toBe(WIDE.bottom);

    state = resizeWindow(state, "calculator", 10, 10, WIDE);
    expect(state.windows[0]!.width).toBe(TOOL_SIZES.calculator.minWidth);
    expect(state.windows[0]!.height).toBe(TOOL_SIZES.calculator.minHeight);
  });

  it("pulls windows back inside a smaller room", () => {
    const state = openWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 3);
    const narrower = { ...WIDE, right: 1020 };
    const clamped = clampWindows(state, narrower);
    const window = clamped.windows[0]!;
    expect(window.x + window.width).toBeLessThanOrEqual(narrower.right);
    expect(clampWindows(clamped, narrower)).toBe(clamped);
  });

  it("tidies side by side from the right and keeps the front window alone when multi-window turns off", () => {
    let state = openWindow(EMPTY_TOOL_WINDOWS, "audio", WIDE, 3);
    state = openWindow(state, "checklist", WIDE, 3);
    state = moveWindow(state, "checklist", 40, 90, WIDE);
    state = tidyWindows(state, WIDE);
    const [audio, checklist] = ["audio", "checklist"].map((id) => state.windows.find((w) => w.id === id)!);
    // The front window (checklist) takes the right-most slot.
    expect(checklist!.x + checklist!.width).toBe(WIDE.right);
    expect(audio!.x + audio!.width).toBeLessThanOrEqual(checklist!.x - WINDOW_GAP);

    const single = keepFront(state);
    expect(single.windows.map((w) => w.id)).toEqual(["checklist"]);
  });

  it("notifies subscribers only when the arrangement changes", () => {
    const store = createToolWindowsStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.open("audio", WIDE, 2);
    store.focus("audio");
    expect(calls).toBe(1);
    store.closeAll();
    expect(store.state().windows).toHaveLength(0);
    expect(calls).toBe(2);
  });
});
