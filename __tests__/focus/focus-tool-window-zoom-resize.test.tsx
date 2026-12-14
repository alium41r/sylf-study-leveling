/**
 * @vitest-environment jsdom
 *
 * Focus tool windows: per-tool text size (content zoom), drag-resize handles,
 * keyboard window sizing, persistence across remounts, and the timer size
 * control in the session bar.
 */
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { FocusToolsProvider, useFocusTools } from "@/app/focus/components/FocusToolsContext";
import FocusToolWindow from "@/app/focus/components/FocusToolWindow";
import { FocusSessionBar } from "@/app/focus/components/FocusSessionBar";
import { FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY } from "@/lib/focus-tool-window-preference";

vi.mock("@/app/components/AcousticsContext", () => ({
  useAcoustics: () => ({
    tracks: [],
    activeTrack: null,
    isPlaying: false,
    masterVolume: 75,
    layerVolumes: {},
    frequencyData: [],
    playTrack: vi.fn(),
    togglePlay: vi.fn(),
    setMasterVolume: vi.fn(),
    setLayerVolume: vi.fn(),
    playNextTrack: vi.fn(),
    playPreviousTrack: vi.fn(),
  }),
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ token: "mock-token", user: { id: 1, name: "Test", email: "test@example.com" } }),
  useOptionalUser: () => ({ id: 1, name: "Test", email: "test@example.com", resources: "approved" }),
}));

vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => null,
}));

const NOTES = "FOCUS SCRATCHPAD";

function Harness() {
  const { openTool, toggleMaximizeTool } = useFocusTools();
  return (
    <div data-focus-workspace="true">
      <button onClick={() => openTool("notes")}>Open Notes</button>
      <button onClick={() => toggleMaximizeTool("notes")}>Toggle Max Notes</button>
      <FocusToolWindow />
    </div>
  );
}

function renderHarness() {
  const utils = render(
    <FocusToolsProvider>
      <Harness />
    </FocusToolsProvider>
  );
  fireEvent.click(screen.getByText("Open Notes"));
  return utils;
}

function positioner(): HTMLElement {
  const el = document.querySelector<HTMLElement>(`div[role="dialog"][aria-label="${NOTES}"]`);
  if (!el) throw new Error("notes window not open");
  return el;
}

function translate(el: HTMLElement) {
  const m = el.style.transform.match(/translate3d\(([^,]+)px,\s*([^,]+)px/);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: NaN, y: NaN };
}

function storedPrefs() {
  return JSON.parse(localStorage.getItem(FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY) || "{}");
}

function resizeDrag(handle: HTMLElement, dx: number, dy: number) {
  handle.setPointerCapture = vi.fn();
  handle.releasePointerCapture = vi.fn();
  fireEvent.pointerDown(handle, { clientX: 500, clientY: 500, button: 0, pointerId: 7 });
  fireEvent.pointerMove(handle, { clientX: 500 + dx, clientY: 500 + dy, pointerId: 7 });
  fireEvent.pointerUp(handle, { clientX: 500 + dx, clientY: 500 + dy, pointerId: 7 });
}

describe("Focus tool window text size and resizing", () => {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true, writable: true });
    // jsdom has no layout: give the workspace the viewport's size.
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.dataset.focusWorkspace === "true") {
        return { left: 0, top: 0, right: 1440, bottom: 900, width: 1440, height: 900, x: 0, y: 0, toJSON() {} } as DOMRect;
      }
      return originalRect.call(this);
    };
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: originalHeight, configurable: true, writable: true });
  });

  it("zooms only the content, persists per tool and resets to 100%", () => {
    renderHarness();
    const content = screen.getByTestId("tool-content-notes");
    expect(content.style.zoom).toBe("");

    fireEvent.click(screen.getByRole("button", { name: `${NOTES} view settings` }));
    fireEvent.click(screen.getByRole("button", { name: "Larger text" }));
    fireEvent.click(screen.getByRole("button", { name: "Larger text" }));

    expect(content.style.zoom).toBe("1.2");
    expect(content.style.getPropertyValue("--focus-tool-text-scale")).toBe("1.2");
    expect(screen.getByTestId("tool-text-notes-value").textContent).toBe("120%");
    expect(storedPrefs()).toEqual({ notes: { textScale: 1.2 } });
    // The header (window chrome) is outside the zoomed element.
    expect(content.contains(screen.getByRole("button", { name: `Close ${NOTES} Window` }))).toBe(false);

    // Survives a remount (reload).
    cleanup();
    renderHarness();
    expect(screen.getByTestId("tool-content-notes").style.zoom).toBe("1.2");

    fireEvent.click(screen.getByRole("button", { name: `${NOTES} view settings` }));
    fireEvent.click(screen.getByRole("button", { name: /Text size: 120%\. Reset to 100%/ }));
    expect(screen.getByTestId("tool-content-notes").style.zoom).toBe("");
    expect(storedPrefs()).toEqual({});
  });

  it("stops at 85% and 160%", () => {
    renderHarness();
    fireEvent.click(screen.getByRole("button", { name: `${NOTES} view settings` }));
    const larger = screen.getByRole("button", { name: "Larger text" });
    for (let i = 0; i < 10; i++) fireEvent.click(larger);
    expect(screen.getByTestId("tool-text-notes-value").textContent).toBe("160%");
    expect(larger).toBeDisabled();
    const smaller = screen.getByRole("button", { name: "Smaller text" });
    for (let i = 0; i < 12; i++) fireEvent.click(smaller);
    expect(screen.getByTestId("tool-text-notes-value").textContent).toBe("85%");
    expect(smaller).toBeDisabled();
  });

  it("closes the view menu on Escape and returns focus to its button", () => {
    renderHarness();
    const trigger = screen.getByRole("button", { name: `${NOTES} view settings` });
    fireEvent.click(trigger);
    const panel = screen.getByTestId("tool-view-notes-panel");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByTestId("tool-view-notes-panel")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("resizes from the corner handle and persists the size", () => {
    renderHarness();
    const win = positioner();
    expect(win.style.width).toBe("420px");
    expect(win.style.height).toBe("600px");

    // The default window is docked right, so grow it from the bottom-left.
    resizeDrag(screen.getByTestId("tool-resize-notes-sw"), -80, 40);

    expect(win.style.width).toBe("500px");
    expect(win.style.height).toBe("640px");
    expect(storedPrefs()).toEqual({ notes: { width: 500, height: 640 } });

    cleanup();
    renderHarness();
    expect(positioner().style.width).toBe("500px");
    expect(positioner().style.height).toBe("640px");
  });

  it("stops east growth at the workspace edge", () => {
    renderHarness();
    const win = positioner();
    const { x } = translate(win);
    resizeDrag(screen.getByTestId("tool-resize-notes-se"), 5000, 5000);
    expect(x + parseFloat(win.style.width)).toBe(1440 - 16);
    expect(translate(win).y + parseFloat(win.style.height)).toBe(900 - 16);
  });

  it("moves the left edge on a west resize and keeps the right edge fixed", () => {
    renderHarness();
    const win = positioner();
    const before = translate(win);
    const right = before.x + 420;

    resizeDrag(screen.getByTestId("tool-resize-notes-w"), -150, 0);

    const after = translate(win);
    expect(win.style.width).toBe("570px");
    expect(after.x).toBe(before.x - 150);
    expect(after.x + 570).toBe(right);
  });

  it("sizes from the keyboard menu and resets to the default size", () => {
    renderHarness();
    const win = positioner();
    fireEvent.click(screen.getByRole("button", { name: `${NOTES} view settings` }));
    expect(screen.getByRole("button", { name: "Reset size" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Larger window" }));
    expect(win.style.width).toBe("468px");
    expect(win.style.height).toBe("648px");
    // Docked against the right edge, so it moved left to grow.
    expect(translate(win).x + 468).toBeLessThanOrEqual(1440 - 16);

    fireEvent.click(screen.getByRole("button", { name: "Reset size" }));
    expect(win.style.width).toBe("420px");
    expect(win.style.height).toBe("600px");
    expect(storedPrefs()).toEqual({});
  });

  it("hides resize handles while maximized and restores the custom size after", () => {
    renderHarness();
    resizeDrag(screen.getByTestId("tool-resize-notes-w"), -60, 0);
    expect(positioner().style.width).toBe("480px");

    fireEvent.click(screen.getByText("Toggle Max Notes"));
    expect(screen.queryByTestId("tool-resize-notes-se")).toBeNull();
    expect(positioner().style.width).toBe("1440px");
    expect(positioner().style.height).toBe("900px");
    expect(translate(positioner())).toEqual({ x: 0, y: 0 });

    fireEvent.click(screen.getByText("Toggle Max Notes"));
    expect(screen.getByTestId("tool-resize-notes-se")).toBeInTheDocument();
    expect(positioner().style.width).toBe("480px");
  });

  it("has no resize handles on mobile widths but keeps the text size control", () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true, writable: true });
    renderHarness();
    expect(screen.queryByTestId("tool-resize-notes-se")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `${NOTES} view settings` }));
    expect(screen.getByRole("button", { name: "Larger text" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Larger window" })).toBeNull();
  });
});

describe("Focus session bar timer size", () => {
  afterEach(() => cleanup());

  const baseProps = {
    phaseLabel: "FOCUS 1/2",
    modeDisplayName: "Pomodoro",
    subjectName: "Physics",
    questData: null,
    isPaused: false,
    background: null,
  } as unknown as React.ComponentProps<typeof FocusSessionBar>;

  it("steps the timer size through its handler", () => {
    const onChange = vi.fn();
    render(<FocusSessionBar {...baseProps} timerScale={1} onTimerScaleChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Timer size" }));
    fireEvent.click(screen.getByRole("button", { name: "Larger timer" }));
    expect(onChange).toHaveBeenCalledWith(1.1);
    fireEvent.click(screen.getByRole("button", { name: "Smaller timer" }));
    expect(onChange).toHaveBeenLastCalledWith(0.9);
  });

  it("hides the control when no handler is given (previews)", () => {
    render(<FocusSessionBar {...baseProps} />);
    expect(screen.queryByRole("button", { name: "Timer size" })).toBeNull();
  });
});
