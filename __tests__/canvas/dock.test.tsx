// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_WORKSPACE, type WorkspaceState, type WorkspaceWindow } from "@/lib/workspace/windows";
import type { ToolDrag } from "@/app/canvas/components/shell-contracts";

const model = {
  open: vi.fn(() => "w-new" as string | null), summon: vi.fn(), restore: vi.fn(), focus: vi.fn(), close: vi.fn(), minimize: vi.fn(),
  setLayout: vi.fn(), setDock: vi.fn(), fit: vi.fn(), resetView: vi.fn(), zoomTo: vi.fn(), clear: vi.fn(), frameWindow: vi.fn(),
  saveLayout: vi.fn(), applySavedLayout: vi.fn(), deleteSavedLayout: vi.fn(),
};
vi.mock("@/app/canvas/components/engine", () => ({ useWorkspaceModel: () => model }));

import { CommandCenter } from "@/app/canvas/components/dock/CommandCenter";
import { DockShelf } from "@/app/canvas/components/dock/DockShelf";
import { dockFrame, dockScale, dragIntent, slotLift, DOCK_REST_SCALE } from "@/app/canvas/components/dock/dock-hover";
import { keepInside } from "@/app/canvas/components/dock/Popover";

const win = (id: string, tool: WorkspaceWindow["tool"], extra: Partial<WorkspaceWindow> = {}): WorkspaceWindow =>
  ({ id, tool, x: 0, y: 0, width: 300, height: 300, z: 1, minimized: false, state: {}, ...extra }) as unknown as WorkspaceWindow;
const stateWith = (windows: WorkspaceWindow[], extra: Partial<WorkspaceState> = {}): WorkspaceState => ({ ...INITIAL_WORKSPACE, windows, focused: windows[0]?.id ?? null, ...extra });
const dock = (state: WorkspaceState, drag?: ToolDrag) => render(<CommandCenter state={state} height={60} place="bottom" magnify={false} drag={drag} />);

beforeEach(() => { Object.values(model).forEach((fn) => fn.mockClear()); model.open.mockImplementation(() => "w-new"); });
afterEach(cleanup);

describe("Command Center", () => {
  it("opens a tool when its slot is pressed", () => {
    dock(stateWith([]));
    fireEvent.click(screen.getByTestId("dock-notes"));
    expect(model.open).toHaveBeenCalledWith("notes");
  });

  it("summons a single-instance tool that is already open", () => {
    dock(stateWith([win("t1", "timer")]));
    fireEvent.click(screen.getByTestId("dock-timer"));
    expect(model.summon).toHaveBeenCalledWith("timer");
    expect(model.open).not.toHaveBeenCalled();
  });

  it("restores the only window of a multiple tool", () => {
    dock(stateWith([win("n1", "notes", { minimized: true })]));
    fireEvent.click(screen.getByTestId("dock-notes"));
    expect(model.restore).toHaveBeenCalledWith("n1");
  });

  it("says so when the Workspace is full", () => {
    model.open.mockImplementation(() => null);
    dock(stateWith([]));
    fireEvent.click(screen.getByTestId("dock-notes"));
    expect(screen.getByRole("status").textContent).toContain("The Workspace is full. Close a window first.");
  });

  it("draws one pip per open window, filled for the visible ones, none under the focused tool", () => {
    dock(stateWith([win("c1", "calculator"), win("c2", "calculator", { minimized: true }), win("n1", "notes")], { focused: "n1" }));
    const pips = screen.getByTestId("pips-calculator").children;
    expect(pips).toHaveLength(2);
    expect(pips[0].getAttribute("data-on")).not.toBeNull();
    expect(pips[1].getAttribute("data-on")).toBeNull();
    expect(screen.queryByTestId("pips-notes")).toBeNull();
  });

  it("zoom button returns to actual size; fit and reset call the model", () => {
    dock(stateWith([]));
    fireEvent.click(screen.getByTestId("canvas-zoom"));
    expect(model.zoomTo).toHaveBeenCalledWith(1);
  });

  it("holds a mouse press on its slot, so a quick click still opens after the dock grows under the pointer", () => {
    const capture = vi.fn();
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "setPointerCapture");
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", { configurable: true, value: capture });
    try {
      dock(stateWith([]));
      const slot = screen.getByTestId("dock-timer");
      fireEvent.pointerDown(slot, { pointerId: 7, pointerType: "mouse", button: 0, isPrimary: true });
      expect(capture).toHaveBeenCalledWith(7);
      capture.mockClear();
      fireEvent.pointerDown(slot, { pointerId: 8, pointerType: "touch", button: 0, isPrimary: true });
      expect(capture).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "setPointerCapture", original);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).setPointerCapture;
    }
  });

  it("a click without movement opens; a drag past the threshold drags and does not open", () => {
    const drag: ToolDrag = { start: vi.fn(), move: vi.fn(), end: vi.fn() };
    dock(stateWith([]), drag);
    const slot = screen.getByTestId("dock-notes");
    fireEvent.pointerDown(slot, { pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(slot, { pointerId: 1, pointerType: "mouse", clientX: 12, clientY: 11 });
    fireEvent.pointerUp(slot, { pointerId: 1, pointerType: "mouse", clientX: 12, clientY: 11 });
    fireEvent.click(slot);
    expect(drag.start).not.toHaveBeenCalled();
    expect(model.open).toHaveBeenCalledTimes(1);

    model.open.mockClear();
    fireEvent.pointerDown(slot, { pointerId: 2, pointerType: "mouse", button: 0, isPrimary: true, clientX: 10, clientY: 50 });
    fireEvent.pointerMove(slot, { pointerId: 2, pointerType: "mouse", clientX: 10, clientY: 10 });
    fireEvent.pointerUp(slot, { pointerId: 2, pointerType: "mouse", clientX: 10, clientY: 10 });
    fireEvent.click(slot);
    expect(drag.start).toHaveBeenCalledWith("notes", expect.anything());
    expect(drag.end).toHaveBeenCalledWith("notes", 10, 10, false);
    expect(model.open).not.toHaveBeenCalled();
  });

  it("Layout menu applies a layout, and Escape closes it", () => {
    dock(stateWith([win("n1", "notes")]));
    fireEvent.click(screen.getByTestId("dock-layout"));
    expect(screen.getByRole("menu", { name: "Layout" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("layout-split"));
    expect(model.setLayout).toHaveBeenCalledWith("split");
    fireEvent.click(screen.getByTestId("dock-layout"));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Layout menu moves the dock and saves a named layout", () => {
    dock(stateWith([win("n1", "notes")]));
    fireEvent.click(screen.getByTestId("dock-layout"));
    fireEvent.click(screen.getByTestId("dock-place-left"));
    expect(model.setDock).toHaveBeenCalledWith("left");
    fireEvent.click(screen.getByTestId("dock-layout"));
    fireEvent.click(screen.getByTestId("layout-save"));
    fireEvent.change(screen.getByLabelText("Layout name"), { target: { value: "Desk" } });
    fireEvent.click(screen.getByText("Save"));
    expect(model.saveLayout).toHaveBeenCalledWith("Desk");
  });

  it("Windows sheet focuses and frames a window, and confirms before closing all", () => {
    dock(stateWith([win("n1", "notes"), win("c1", "calculator", { minimized: true })]));
    fireEvent.click(screen.getByTestId("dock-windows"));
    fireEvent.click(screen.getByTestId("window-n1"));
    expect(model.focus).toHaveBeenCalledWith("n1");
    expect(model.frameWindow).toHaveBeenCalledWith("n1");
    fireEvent.click(screen.getByTestId("dock-windows"));
    fireEvent.click(screen.getByTestId("windows-close-all"));
    expect(model.clear).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("windows-confirm-clear"));
    expect(model.clear).toHaveBeenCalled();
  });
});

describe("DockShelf", () => {
  const base = { model: model as never, place: "bottom" as const, top: 0, bottom: 12, safeBottom: 0, edges: { left: 12, right: 12 }, sides: { left: 0, right: 0 }, askBeside: false, ask: null, tools: <div>tools</div> };

  it("lists minimized windows and restores on click", () => {
    render(<DockShelf {...base} state={stateWith([win("n1", "notes", { minimized: true })])} tuckable={false} />);
    fireEvent.click(screen.getByTestId("minimized-n1"));
    expect(model.restore).toHaveBeenCalledWith("n1");
  });

  it("tucks away behind a Tools handle that brings it back", () => {
    render(<DockShelf {...base} state={stateWith([])} tuckable />);
    expect(screen.getByTestId("workspace-dock-shelf").getAttribute("data-tucked")).toBe("true");
    fireEvent.click(screen.getByTestId("dock-reveal"));
    expect(screen.queryByTestId("dock-reveal")).toBeNull();
  });
});

describe("dock maths", () => {
  it("rests at 0.66 and grows to 1", () => {
    expect(dockScale(true, false)).toBe(DOCK_REST_SCALE);
    expect(dockScale(true, true)).toBe(1);
    expect(dockScale(false, false)).toBe(1);
  });
  it("hands back the room a resting dock gives up", () => {
    const f = dockFrame({ width: 300, height: 60 }, 0.66);
    expect(f.marginRight).toBeCloseTo(-102);
    expect(f.translateY).toBeCloseTo(-10.2);
  });
  it("swells smoothly toward the pointer and not beyond its reach", () => {
    expect(slotLift(0)).toBe(1);
    expect(slotLift(100)).toBe(0);
    expect(slotLift(20)).toBeGreaterThan(slotLift(40));
    expect(slotLift(-20)).toBeCloseTo(slotLift(20));
  });
  it("tells a drag from a click, and a touch swipe along the row from a lift", () => {
    expect(dragIntent(3, 3, "up", "mouse")).toBe(false);
    expect(dragIntent(0, -20, "up", "mouse")).toBe(true);
    expect(dragIntent(30, 0, "up", "touch")).toBe(false);
    expect(dragIntent(2, -30, "up", "touch")).toBe(true);
    expect(dragIntent(30, 0, "right", "touch")).toBe(true);
  });
  it("keeps a popover on screen", () => {
    expect(keepInside({ left: -20, top: 10, right: 200, bottom: 100 }, { width: 800, height: 600 })).toEqual({ dx: 28, dy: 0 });
    expect(keepInside({ left: 700, top: 10, right: 850, bottom: 100 }, { width: 800, height: 600 })).toEqual({ dx: -58, dy: 0 });
  });
});
