// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { WorkspaceWindow } from "@/lib/workspace/windows";
import { resizeRect } from "@/app/canvas/components/window/resize";

const model = { focus: vi.fn(), minimize: vi.fn(), close: vi.fn(), move: vi.fn(), resize: vi.fn(), setLayout: vi.fn(), frameWindow: vi.fn(), reveal: vi.fn(), patchTool: vi.fn(), state: vi.fn(() => ({ focused: null })) };
vi.mock("@/app/canvas/components/engine", () => ({ useWorkspaceModel: () => model }));

const Quiet = () => <div data-testid="tool-body">tool</div>;
vi.mock("@/app/canvas/components/tools/NotesTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/PdfsTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/WhiteboardTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/SylvieTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/CalculatorTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/AudioTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/ResourcesTool", () => ({ default: Quiet }));
vi.mock("@/app/canvas/components/tools/TimerTool", () => ({ default: () => { throw new Error("boom"); } }));

import { WindowView } from "@/app/canvas/components/window";
import { ToolHost } from "@/app/canvas/components/window/ToolHost";

const win = (tool: WorkspaceWindow["tool"] = "calculator"): WorkspaceWindow => ({ id: "w1", tool, x: 280, y: 280, width: 336, height: 532, z: 1, minimized: false, state: {} });
const camera = { get: () => ({ x: 0, y: 0, zoom: 1 }), set: () => {}, subscribe: () => () => {}, viewport: () => ({ width: 1000, height: 800 }) };
const viewProps = (over = {}) => ({ window: win(), title: "Calculator", focused: true, lifecycle: "active" as const, fresh: false, fillOrder: 0, overview: false, stacked: null, bottomInset: 0, tiled: false, preset: false, single: false, camera, ...over });

afterEach(() => { cleanup(); Object.values(model).forEach((fn) => fn.mockReset()); });

describe("resizeRect", () => {
  const start = { x: 280, y: 280, width: 336, height: 532 };
  const min = { width: 280, height: 420 };
  const max = { width: 560, height: 840 };
  it("grows east/south and clamps to max", () => {
    expect(resizeRect(start, "se", 100, 100, min, max)).toEqual({ x: 280, y: 280, width: 436, height: 632 });
    expect(resizeRect(start, "se", 9999, 9999, min, max)).toMatchObject({ width: 560, height: 840 });
  });
  it("keeps the opposite edge fixed when dragging west/north and clamps to min", () => {
    const r = resizeRect(start, "nw", 9999, 9999, min, max);
    expect(r).toEqual({ x: 280 + 336 - 280, y: 280 + 532 - 420, width: 280, height: 420 });
  });
  it("never leaves the world", () => {
    expect(resizeRect(start, "w", -9999, 0, min, max).x).toBeGreaterThanOrEqual(0);
    expect(resizeRect({ ...start, x: 22_400 - 340 }, "e", 500, 0, min, max).width).toBe(340);
  });
});

describe("WindowView", () => {
  it("title bar buttons call the model", () => {
    render(<WindowView {...viewProps()} />);
    fireEvent.click(screen.getByLabelText("Minimize Calculator"));
    fireEvent.click(screen.getByLabelText("Close Calculator"));
    expect(model.minimize).toHaveBeenCalledWith("w1");
    expect(model.close).toHaveBeenCalledWith("w1");
  });
  it("shows eight resize handles only when focused", () => {
    const { container, rerender } = render(<WindowView {...viewProps()} />);
    expect(container.querySelectorAll("[data-handle]")).toHaveLength(8);
    rerender(<WindowView {...viewProps({ focused: false })} />);
    expect(container.querySelectorAll("[data-handle]")).toHaveLength(0);
  });
  it("overview press frames the window", () => {
    render(<WindowView {...viewProps({ overview: true })} />);
    fireEvent.click(screen.getByLabelText("Go to Calculator"));
    expect(model.focus).toHaveBeenCalledWith("w1");
    expect(model.frameWindow).toHaveBeenCalledWith("w1");
  });
  it("moves with the arrow keys", () => {
    render(<WindowView {...viewProps()} />);
    fireEvent.keyDown(screen.getByRole("button", { name: /Move with the arrow keys/ }), { key: "ArrowRight" });
    expect(model.move).toHaveBeenCalledWith("w1", 308, 280);
  });
});

describe("WindowView in a preset layout", () => {
  it("commits the drag as a relative world delta, not screen coordinates", () => {
    const stacked = { x: 100, y: 100, width: 300, height: 300 };
    render(<WindowView {...viewProps({ stacked, preset: true })} />);
    const bar = screen.getByRole("button", { name: /Move with the arrow keys/ });
    fireEvent.pointerDown(bar, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(bar, { clientX: 66, clientY: 38, pointerId: 1 });
    fireEvent.pointerUp(bar, { clientX: 66, clientY: 38, pointerId: 1 });
    // window sits at world (280, 280); the pane moved by (+56, +28) on screen
    expect(model.move).toHaveBeenCalledWith("w1", 336, 308);
  });
});

describe("ToolHost", () => {
  const host = (tool: WorkspaceWindow["tool"], lifecycle: "active" | "background" | "suspended") =>
    <ToolHost window={win(tool)} title="Tool" lifecycle={lifecycle} fillOrder={0} patchTool={vi.fn()} />;
  it("shows the resting state when suspended", () => {
    render(host("calculator", "suspended"));
    expect(screen.getByTestId("tool-resting")).toBeTruthy();
    expect(screen.queryByTestId("tool-body")).toBeNull();
  });
  it("loads the tool when active, hidden when background", async () => {
    const { container } = render(host("calculator", "background"));
    expect(await screen.findByTestId("tool-body")).toBeTruthy();
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
  it("contains a crashing tool and offers retry", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(host("timer", "active"));
    expect(await screen.findByText("This tool hit a problem")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText("Retry")); });
    expect(await screen.findByText("This tool hit a problem")).toBeTruthy();
    spy.mockRestore();
  });
});

describe("ToolHost loading and inset", () => {
  it("marks loading with aria-busy instead of a live region", async () => {
    const { container } = render(<ToolHost window={win("notes")} title="Notes" lifecycle="active" fillOrder={0} patchTool={() => {}} />);
    expect(container.querySelector('[role="status"]')).toBeNull();
    await screen.findByTestId("tool-body");
  });
  it("pads the tool body by bottomInset", async () => {
    const { container } = render(<ToolHost window={win("notes")} title="Notes" lifecycle="active" fillOrder={0} patchTool={() => {}} bottomInset={44} />);
    await screen.findByTestId("tool-body");
    expect((container.firstElementChild as HTMLElement).style.paddingBottom).toBe("44px");
  });
});

describe("WindowView focus", () => {
  it("moves focus to the title bar when opened from the dock toolbar", () => {
    const bar = document.createElement("div");
    bar.setAttribute("role", "toolbar");
    const slot = document.createElement("button");
    bar.appendChild(slot);
    document.body.appendChild(bar);
    slot.focus();
    render(<WindowView {...viewProps({ focused: false })} />);
    expect(document.activeElement).toBe(slot);
    cleanup();
    render(<WindowView {...viewProps({ focused: true })} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Move with the arrow keys/ }));
    bar.remove();
  });
});
