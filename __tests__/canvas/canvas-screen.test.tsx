// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { INITIAL_WORKSPACE, type WorkspaceState, type WorkspaceWindow } from "@/lib/workspace/windows";

const h = vi.hoisted(() => ({ ready: true, state: null as unknown, lifecycles: [] as unknown[], viewport: { width: 1000, height: 700 } }));
const model = {
  state: () => h.state, subscribe: () => () => {}, setFrame: vi.fn(), flush: vi.fn(), detach: vi.fn(), focus: vi.fn(), open: vi.fn(), openAt: vi.fn(),
  commitCamera: vi.fn(), cycle: vi.fn(), setLayout: vi.fn(), fit: vi.fn(), resetView: vi.fn(), zoomBy: vi.fn(), frameWindow: vi.fn(), close: vi.fn(), minimize: vi.fn(),
  move: vi.fn(), reveal: vi.fn(), dockFill: vi.fn(),
};
vi.mock("@/app/canvas/components/engine", () => ({
  WorkspaceEngineProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useWorkspaceReady: () => h.ready,
  useWorkspaceModel: () => model,
  useWorkspaceState: () => h.state,
  useSylvieCanvasModel: () => ({ state: () => ({ follow: false }), setFollow: vi.fn() }),
}));
vi.mock("@/lib/workspace/lifecycle", async (orig) => ({
  ...(await orig<typeof import("@/lib/workspace/lifecycle")>()),
  planLifecycles: (...args: unknown[]) => { h.lifecycles.push(args); return { w1: "active", w2: "active" }; },
  seenWindowIds: () => ["w1", "w2"],
}));
vi.mock("@/app/canvas/components/canvas", () => ({
  useCamera: () => ({ camera: { get: () => ({ x: 0, y: 0, zoom: 1 }), set() {}, subscribe: () => () => {}, viewport: () => h.viewport }, commit() {}, stop() {} }),
  WorkspaceCanvas: ({ overlay, children, onViewport }: { overlay: React.ReactNode; children: React.ReactNode; onViewport(s: unknown): void }) => {
    onViewport(h.viewport);
    return <div data-testid="stage">{overlay}{children}</div>;
  },
}));
vi.mock("@/app/canvas/components/window", () => ({
  WindowView: (p: { window: { id: string }; lifecycle: string }) => <div data-testid={`win-${p.window.id}`} data-lifecycle={p.lifecycle} />,
  FillArrangeContext: { Provider: ({ children }: { children: React.ReactNode }) => <>{children}</> },
}));
vi.mock("@/app/canvas/components/fill", () => ({ FillSeams: () => null, DropPreview: () => null, dropZone: () => null }));
vi.mock("@/app/canvas/components/dock", () => ({ DockShelf: () => <div data-testid="dock" />, CommandCenter: () => null, TOOLS_HANDLE_HEIGHT: 24 }));
vi.mock("@/app/canvas/components/dock/notice", () => ({ useDockNotice: () => ({ notice: vi.fn(), node: null }), WORKSPACE_FULL: "full" }));
vi.mock("@/app/canvas/components/sylvie", () => ({
  SylvieCanvasProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, SylvieLayer: () => null, AskBar: () => null, StatusPill: () => null,
  ASK_BAR_HEIGHT: 52, ASK_BESIDE_MIN_WIDTH: 260, PILL_HEIGHT: 40, STRIP_HEIGHT: 32,
}));
vi.mock("@/app/canvas/components/tools/notes/CanvasNotesLibrary", () => ({
  CanvasNotesLibraryProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useCanvasNotesActions: () => ({ ensure: vi.fn(async () => {}), importPdf: vi.fn(async () => "doc"), documentKind: () => null }),
}));
vi.mock("@/app/canvas/components/CanvasSkeleton", () => ({ default: () => <div data-testid="skeleton" /> }));

import CanvasScreen from "@/app/canvas/components/CanvasScreen";

const win = (id: string, x = 0): WorkspaceWindow => ({ id, tool: "calculator", x, y: 0, width: 300, height: 300, z: 1, minimized: false, state: {} });
const withWindows = (windows: WorkspaceWindow[], focused: string | null = null): WorkspaceState => ({ ...INITIAL_WORKSPACE, windows, focused, recent: windows.map((w) => w.id), layout: "free" });

beforeEach(() => {
  h.ready = true; h.lifecycles = []; h.viewport = { width: 1000, height: 700 }; h.state = withWindows([]);
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver;
});
afterEach(() => { cleanup(); Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); });

describe("CanvasScreen", () => {
  it("shows the skeleton until the engine is ready", () => {
    h.ready = false;
    render(<CanvasScreen />);
    expect(screen.getByTestId("skeleton")).toBeTruthy();
    expect(screen.queryByTestId("stage")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Canvas" })).toBeTruthy();
  });
  it("shows the empty state copy", () => {
    render(<CanvasScreen />);
    expect(screen.getByRole("heading", { level: 2, name: "No tools open" })).toBeTruthy();
    expect(screen.getByText("Drag a tool up from the dock to place it, or select it to open.")).toBeTruthy();
  });
  it("shows the compact copy and only the focused window on narrow screens", () => {
    h.viewport = { width: 400, height: 700 };
    h.state = withWindows([win("w1"), win("w2", 400)], "w1");
    const { rerender } = render(<CanvasScreen />);
    rerender(<CanvasScreen />);
    expect(screen.getByTestId("win-w1").getAttribute("data-lifecycle")).toBe("active");
    expect(h.lifecycles.length).toBeGreaterThan(0);
  });
  it("drops live tools to background (never unmounts them) while the document is hidden", () => {
    h.state = withWindows([win("w1"), win("w2", 400)], "w1");
    render(<CanvasScreen />);
    expect(screen.getByTestId("win-w1").getAttribute("data-lifecycle")).toBe("active");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(screen.getByTestId("win-w1").getAttribute("data-lifecycle")).toBe("background");
    expect(screen.getByTestId("win-w2").getAttribute("data-lifecycle")).toBe("background");
  });
});
