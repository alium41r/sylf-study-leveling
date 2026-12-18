// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ToolProps } from "@/app/canvas/components/tools/contract";

vi.mock("@/app/components/AuthProvider", () => ({ useOptionalUser: () => ({ id: 7 }) }));
vi.mock("@/lib/timer-sync", () => ({ getTimerSync: () => ({ journal: () => null }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import TimerTool from "@/app/canvas/components/tools/TimerTool";

const NOW = 1_800_000_000_000;
const props = (lifecycle: ToolProps["lifecycle"]): ToolProps => ({
  window: { id: "w", tool: "timer", x: 0, y: 0, width: 320, height: 420, z: 1, minimized: false, state: {} } as unknown as ToolProps["window"],
  lifecycle,
  patch: vi.fn(),
});

function persist(overrides: Record<string, unknown> = {}) {
  localStorage.setItem("runningTimerState_3_none_7", JSON.stringify({
    v: 2, ownerId: 7, focusMs: 60_000, breakMs: 0, runningSinceMs: NOW, isPaused: false, phase: "focus", remainingMs: null, sessionId: 11, timestamp: NOW, ...overrides,
  }));
}

describe("canvas TimerTool", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    localStorage.clear();
    fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("derives the readout from the epoch snapshot and keeps ticking", () => {
    persist();
    render(<TimerTool {...props("active")} />);
    expect(screen.getByTestId("timer-readout").textContent).toBe("01:00");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByTestId("timer-readout").textContent).toBe("01:05");
  });

  it("shows a countdown remaining from the snapshot", () => {
    persist({ focusMs: 0, remainingMs: 120_000, runningSinceMs: NOW - 30_000 });
    render(<TimerTool {...props("visible")} />);
    expect(screen.getByTestId("timer-readout").textContent).toBe("01:30");
  });

  it("stops ticking when the lifecycle is background", () => {
    persist();
    const { rerender } = render(<TimerTool {...props("active")} />);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByTestId("timer-readout").textContent).toBe("01:02");
    rerender(<TimerTool {...props("background")} />);
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByTestId("timer-readout").textContent).toBe("01:02");
  });

  it("is idle with a start link and never calls a session API on mount", () => {
    render(<TimerTool {...props("active")} />);
    expect(screen.getByText("Start a focus session").getAttribute("href")).toBe("/focus");
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not write storage while mirroring", () => {
    persist();
    const before = localStorage.getItem("runningTimerState_3_none_7");
    render(<TimerTool {...props("active")} />);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(localStorage.getItem("runningTimerState_3_none_7")).toBe(before);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
