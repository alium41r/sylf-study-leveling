/**
 * @vitest-environment jsdom
 *
 * Focus tool edge-docking strips (left/right/bottom + pull-out + multi-tool per side),
 * true complete fullscreen mode, and collapsible topmost tool header bar.
 */
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { FocusToolsProvider, useFocusTools } from "@/app/focus/components/FocusToolsContext";
import FocusToolWindow from "@/app/focus/components/FocusToolWindow";
import FocusToolsDock from "@/app/focus/components/FocusToolsDock";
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
  useAuth: () => ({
    token: "mock-token",
    user: { id: 1, name: "Test", email: "test@example.com" },
  }),
  useOptionalUser: () => ({
    id: 1,
    name: "Test",
    email: "test@example.com",
    resources: "approved",
  }),
}));

function Harness({ withDock = true }: { withDock?: boolean }) {
  const { openTool, toggleMultiToolMode, isMultiToolMode, dockedOrder } = useFocusTools();
  return (
    <div data-focus-workspace="true">
      <button onClick={() => openTool("calculator")}>Open Calc</button>
      <button onClick={() => openTool("notes")}>Open Notes</button>
      <button onClick={() => openTool("ai")}>Open AI</button>
      <button onClick={() => toggleMultiToolMode()}>
        Multi:{isMultiToolMode ? "ON" : "OFF"}
      </button>
      <span data-testid="docked-right">{dockedOrder.right.join(",")}</span>
      <span data-testid="docked-left">{dockedOrder.left.join(",")}</span>
      <span data-testid="docked-bottom">{dockedOrder.bottom.join(",")}</span>
      <FocusToolWindow />
      {withDock && <FocusToolsDock defaultExpanded={true} />}
    </div>
  );
}

function getDialog(title: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`div[role="dialog"][aria-label="${title}"]`);
  if (!el) throw new Error(`Dialog "${title}" not found`);
  return el;
}

function parseTranslate(el: HTMLElement) {
  const m = el.style.transform.match(/translate3d\(([^,]+)px,\s*([^,]+)px/);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: NaN, y: NaN };
}

function dragElement(
  el: HTMLElement,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  steps: { moveOnly?: boolean } = {}
) {
  el.setPointerCapture = vi.fn();
  el.releasePointerCapture = vi.fn();
  fireEvent.pointerDown(el, { clientX: startX, clientY: startY, button: 0, pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: (startX + endX) / 2, clientY: (startY + endY) / 2, pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: endX, clientY: endY, pointerId: 1 });
  if (!steps.moveOnly) {
    fireEvent.pointerUp(el, { clientX: endX, clientY: endY, pointerId: 1 });
  }
}

describe("Focus Tool Edge Docking, Fullscreen & Collapsible Header", () => {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;

  beforeEach(() => {
    localStorage.clear();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ sessions: [], messages: [], unlockedSkills: [] }),
    }) as unknown as typeof fetch;

    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true, writable: true });
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.dataset.focusWorkspace === "true") {
        return {
          left: 0,
          top: 0,
          right: 1440,
          bottom: 900,
          width: 1440,
          height: 900,
          x: 0,
          y: 0,
          toJSON() {},
        } as DOMRect;
      }
      return originalRect.call(this);
    };
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: originalHeight, configurable: true, writable: true });
  });

  describe("1. Edge Docking & Pull-Out Strips", () => {
    it("docks tools to left, right, and bottom via header dock picker and restores on click", () => {
      render(
        <FocusToolsProvider>
          <Harness />
        </FocusToolsProvider>
      );

      fireEvent.click(screen.getByText("Open Calc"));
      expect(getDialog("SYSTEM CALCULATOR").style.display).toBe("flex");

      // Dock Calculator to left via header dock picker
      fireEvent.click(screen.getByTestId("tool-dock-menu-calculator"));
      fireEvent.click(screen.getByTestId("tool-dock-calculator-left"));

      expect(getDialog("SYSTEM CALCULATOR").style.display).toBe("none");
      expect(screen.getByTestId("edge-dock-strip-left")).toBeInTheDocument();
      expect(screen.getByTestId("edge-dock-tab-calculator")).toHaveAttribute("data-dock-edge", "left");

      // Tool Island shows LEFT badge for docked calculator
      const dockCalcBtn = screen.getByRole("button", { name: "Calculator" });
      expect(within(dockCalcBtn).getByText("left")).toBeInTheDocument();

      // Click the left edge tab to pull it back out
      fireEvent.click(screen.getByTestId("edge-dock-tab-calculator"));
      expect(getDialog("SYSTEM CALCULATOR").style.display).toBe("flex");
      expect(screen.queryByTestId("edge-dock-strip-left")).toBeNull();
    });

    it("snaps a window to bottom or right edge when dragged to workspace edge and shows drop preview", () => {
      render(
        <FocusToolsProvider>
          <Harness />
        </FocusToolsProvider>
      );

      fireEvent.click(screen.getByText("Open Notes"));
      const notesDialog = getDialog("FOCUS SCRATCHPAD");
      const handle = notesDialog.querySelector('[title="Drag to reposition window"]') as HTMLElement;

      // Drag near the bottom edge (y = 880) — drop preview appears before pointerup
      dragElement(handle, 1100, 300, 720, 885, { moveOnly: true });
      expect(screen.getByTestId("edge-drop-zone-bottom")).toBeInTheDocument();

      fireEvent.pointerUp(handle, { clientX: 720, clientY: 885, pointerId: 1 });
      expect(screen.queryByTestId("edge-drop-zone-bottom")).toBeNull();
      expect(screen.getByTestId("edge-dock-strip-bottom")).toBeInTheDocument();
      expect(screen.getByTestId("edge-dock-tab-notes")).toHaveAttribute("data-dock-edge", "bottom");
      expect(getDialog("FOCUS SCRATCHPAD").style.display).toBe("none");
    });

    it("supports multiple tools on a single edge, preserves state, smart-swaps in single mode, pulls out via drag, re-docks across edges, and pulls all", () => {
      render(
        <FocusToolsProvider>
          <Harness />
        </FocusToolsProvider>
      );

      // Open Notes, type text, dock to right
      fireEvent.click(screen.getByText("Open Notes"));
      const textarea = screen.getByPlaceholderText(/Jot down quick thoughts/i) as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: "Maxwell equations integral form" } });

      fireEvent.click(screen.getByTestId("tool-dock-menu-notes"));
      fireEvent.click(screen.getByTestId("tool-dock-notes-right"));

      // Open Calculator, dock to right too (now 2 tools share the right edge)
      fireEvent.click(screen.getByText("Open Calc"));
      fireEvent.click(screen.getByTestId("tool-dock-menu-calculator"));
      fireEvent.click(screen.getByTestId("tool-dock-calculator-right"));

      const rightStrip = screen.getByTestId("edge-dock-strip-right");
      expect(within(rightStrip).getByTestId("edge-dock-tab-notes")).toBeInTheDocument();
      expect(within(rightStrip).getByTestId("edge-dock-tab-calculator")).toBeInTheDocument();
      expect(screen.getByTestId("edge-pull-all-right")).toBeInTheDocument();

      // Pull Notes out by dragging inward from the right strip (>= 28px)
      const notesTab = screen.getByTestId("edge-dock-tab-notes");
      fireEvent.pointerDown(notesTab, { clientX: 1430, clientY: 440, button: 0, pointerId: 2 });
      fireEvent.pointerMove(window, { clientX: 1360, clientY: 420, pointerId: 2 });
      // Notes is now floating and its typed text is preserved!
      expect(getDialog("FOCUS SCRATCHPAD").style.display).toBe("flex");
      expect((screen.getByPlaceholderText(/Jot down quick thoughts/i) as HTMLTextAreaElement).value).toBe(
        "Maxwell equations integral form"
      );

      // Continue dragging across to the left edge to re-dock Notes onto the left strip
      fireEvent.pointerMove(window, { clientX: 12, clientY: 420, pointerId: 2 });
      expect(screen.getByTestId("edge-drop-zone-left")).toBeInTheDocument();
      fireEvent.pointerUp(window, { clientX: 12, clientY: 420, pointerId: 2 });

      expect(screen.getByTestId("edge-dock-tab-notes")).toHaveAttribute("data-dock-edge", "left");
      expect(screen.getByTestId("edge-dock-tab-calculator")).toHaveAttribute("data-dock-edge", "right");

      // Smart swap in single-tool mode: open Notes from left, then open Calc via dock -> Calc stays, wait:
      // Let's pull Notes out, then click Calc on right -> in single mode, Notes auto-tucks onto right!
      fireEvent.click(screen.getByTestId("edge-dock-tab-notes"));
      expect(getDialog("FOCUS SCRATCHPAD").style.display).toBe("flex");
      fireEvent.click(screen.getByTestId("edge-dock-tab-calculator"));
      expect(getDialog("SYSTEM CALCULATOR").style.display).toBe("flex");
      expect(screen.getByTestId("edge-dock-tab-notes")).toHaveAttribute("data-dock-edge", "right");

      // Dock Calc back to right so both are on right, then click "Pull all"
      fireEvent.click(screen.getByTestId("tool-dock-menu-calculator"));
      fireEvent.click(screen.getByTestId("tool-dock-calculator-right"));
      fireEvent.click(screen.getByTestId("edge-pull-all-right"));

      expect(screen.getByText("Multi:ON")).toBeInTheDocument();
      expect(getDialog("FOCUS SCRATCHPAD").style.display).toBe("flex");
      expect(getDialog("SYSTEM CALCULATOR").style.display).toBe("flex");
      expect((screen.getByPlaceholderText(/Jot down quick thoughts/i) as HTMLTextAreaElement).value).toBe(
        "Maxwell equations integral form"
      );
    });
  });

  describe("2. True Complete Fullscreen Mode", () => {
    it("expands to 100% opaque full viewport, hides edge strips, and toggles back to container mode", () => {
      render(
        <FocusToolsProvider>
          <Harness />
        </FocusToolsProvider>
      );

      // Dock Calc to left edge, open Notes
      fireEvent.click(screen.getByText("Open Calc"));
      fireEvent.click(screen.getByTestId("tool-dock-menu-calculator"));
      fireEvent.click(screen.getByTestId("tool-dock-calculator-left"));

      fireEvent.click(screen.getByText("Open Notes"));
      const notesDialog = getDialog("FOCUS SCRATCHPAD");
      const containerPos = parseTranslate(notesDialog);
      expect(notesDialog.style.width).toBe("420px");

      // Enter fullscreen via button
      fireEvent.click(screen.getByRole("button", { name: "Maximize FOCUS SCRATCHPAD" }));
      expect(parseTranslate(notesDialog)).toEqual({ x: 0, y: 0 });
      expect(notesDialog.style.width).toBe("1440px");
      expect(notesDialog.style.height).toBe("900px");

      // Inner surface is solid opaque (no /95 translucency) and borderless
      const innerCard = notesDialog.firstElementChild as HTMLElement;
      expect(innerCard.className).toContain("rounded-none");
      expect(innerCard.className).toContain("bg-bg-abyss");
      expect(innerCard.className).not.toContain("bg-bg-abyss/95");

      // Edge strip is hidden while fullscreen is active
      expect(screen.queryByTestId("edge-dock-strip-left")).toBeNull();

      // Escape exits fullscreen back to container mode without closing Notes
      fireEvent.keyDown(window, { key: "Escape" });
      expect(getDialog("FOCUS SCRATCHPAD")).toBeInTheDocument();
      expect(notesDialog.style.width).toBe("420px");
      expect(parseTranslate(notesDialog)).toEqual(containerPos);
      expect(screen.getByTestId("edge-dock-strip-left")).toBeInTheDocument();
    });

    it("supports complete fullscreen on mobile viewports too", () => {
      Object.defineProperty(window, "innerWidth", { value: 390, configurable: true, writable: true });
      Object.defineProperty(window, "innerHeight", { value: 844, configurable: true, writable: true });

      render(
        <FocusToolsProvider>
          <Harness />
        </FocusToolsProvider>
      );

      fireEvent.click(screen.getByText("Open Notes"));
      expect(screen.getByTestId("tool-sheet-notes")).toBeInTheDocument();

      // On phones a tool opens as a bottom sheet; maximizing swaps it for the full-screen window.
      fireEvent.click(screen.getByRole("button", { name: "Maximize FOCUS SCRATCHPAD" }));
      const fullDialog = getDialog("FOCUS SCRATCHPAD");
      expect(parseTranslate(fullDialog)).toEqual({ x: 0, y: 0 });
      expect(fullDialog.style.width).toBe("390px");
      expect(fullDialog.style.height).toBe("844px");
    });
  });

  describe("3. Collapsible Topmost Tool Header Bar & Tiny Strip", () => {
    it("collapses the topmost toolbar to a tiny horizontal strip, reveals quick menu, switches tools, restores toolbar, and persists", () => {
      render(
        <FocusToolsProvider>
          <Harness />
        </FocusToolsProvider>
      );

      fireEvent.click(screen.getByText("Open Calc"));
      const calcDialog = getDialog("SYSTEM CALCULATOR");
      const header = calcDialog.querySelector('[title="Drag to reposition window"]') as HTMLElement;
      expect(header.className).not.toContain("hidden");

      // Hide topmost toolbar
      fireEvent.click(screen.getByTestId("tool-hide-header-calculator"));
      expect(header.className).toContain("hidden");

      // Tiny horizontal strip appears
      const strip = screen.getByTestId("tool-collapsed-strip-calculator");
      expect(strip).toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY) || "{}")).toEqual({
        calculator: { headerCollapsed: true },
      });

      // Clicking tiny strip reveals quick options menu
      fireEvent.click(strip);
      const menu = screen.getByTestId("tool-collapsed-menu-calculator");
      expect(menu).toBeInTheDocument();

      // Switch to Fullscreen from collapsed menu
      fireEvent.click(screen.getByTestId("tool-collapsed-fullscreen-calculator"));
      expect(calcDialog.style.width).toBe("1440px");
      expect(calcDialog.style.height).toBe("900px");

      // Switch to Notes from collapsed menu
      fireEvent.click(strip);
      fireEvent.click(within(screen.getByTestId("tool-collapsed-menu-calculator")).getByRole("button", {
        name: "Open or switch to FOCUS SCRATCHPAD",
      }));
      expect(getDialog("FOCUS SCRATCHPAD")).toBeInTheDocument();

      // Switch back to Calc (still collapsed from persisted state!) and restore normal toolbar
      fireEvent.click(screen.getByText("Open Calc"));
      fireEvent.click(screen.getByTestId("tool-collapsed-strip-calculator"));
      fireEvent.click(screen.getByTestId("tool-show-header-calculator"));

      const restoredHeader = getDialog("SYSTEM CALCULATOR").querySelector(
        '[title="Drag to reposition window"]'
      ) as HTMLElement;
      expect(restoredHeader.className).not.toContain("hidden");
      expect(screen.queryByTestId("tool-collapsed-strip-calculator")).toBeNull();
      expect(localStorage.getItem(FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY)).toBe("{}");
    });

    it("keeps ToolHeaderSlot mounted for Sylvie so no duplicate fallback header appears when collapsed", () => {
      render(
        <FocusToolsProvider>
          <Harness withDock={false} />
        </FocusToolsProvider>
      );

      fireEvent.click(screen.getByText("Open AI"));
      expect(document.querySelector("header")).toBeNull();

      fireEvent.click(screen.getByTestId("tool-hide-header-ai"));
      expect(screen.getByTestId("tool-collapsed-strip-ai")).toBeInTheDocument();
      // ToolHeaderSlot remains alive inside the hidden bar, so Sylvie never mounts its fallback <header>
      expect(document.querySelector("header")).toBeNull();
    });
  });
});
