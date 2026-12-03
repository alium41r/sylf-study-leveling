import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import {
  LOADING_DELAY_MS,
  LOADING_MIN_SHOW_MS,
  LOADING_SLOW_MS,
  useDeferredLoading,
} from "@/app/hooks/useDeferredLoading";
import {
  CardGridSkeleton,
  DashboardSkeleton,
  ListSkeleton,
  SkeletonBlock,
  SlowLoadHint,
  StaleRefreshPill,
} from "@/app/components/ui/DeferredLoading";
import RouteLoading from "@/app/components/RouteLoading";

function stubReducedMotion(matches: boolean) {
  const listeners = new Set<() => void>();
  const mql = {
    matches,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addEventListener: vi.fn((_event: string, cb: () => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_event: string, cb: () => void) => {
      listeners.delete(cb);
    }),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  vi.stubGlobal("matchMedia", vi.fn(() => mql));
  return mql;
}

describe("useDeferredLoading & anti-flicker loading UX", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubReducedMotion(false);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.getElementById("sylf-deferred-skeleton-styles")?.remove();
  });

  it("never shows a skeleton when loading resolves before 150 ms", () => {
    const { result, rerender } = renderHook(
      ({ isLoading }: { isLoading: boolean }) => useDeferredLoading(isLoading),
      { initialProps: { isLoading: true } }
    );

    expect(result.current.phase).toBe("idle");
    expect(result.current.showSkeleton).toBe(false);
    expect(result.current.showContent).toBe(false);

    act(() => {
      vi.advanceTimersByTime(LOADING_DELAY_MS - 1);
    });

    expect(result.current.phase).toBe("idle");
    expect(result.current.showSkeleton).toBe(false);
    expect(result.current.showContent).toBe(false);

    rerender({ isLoading: false });

    expect(result.current.phase).toBe("ready");
    expect(result.current.showSkeleton).toBe(false);
    expect(result.current.showContent).toBe(true);
    expect(result.current.slow).toBe(false);
  });

  it("shows skeleton at >=150 ms and holds it visible for at least 300 ms", () => {
    const { result, rerender } = renderHook(
      ({ isLoading }: { isLoading: boolean }) => useDeferredLoading(isLoading),
      { initialProps: { isLoading: true } }
    );

    act(() => {
      vi.advanceTimersByTime(LOADING_DELAY_MS);
    });

    expect(result.current.phase).toBe("skeleton");
    expect(result.current.showSkeleton).toBe(true);
    expect(result.current.showContent).toBe(false);

    // Loading completes 50 ms after skeleton appeared — must hold for remaining 250 ms.
    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender({ isLoading: false });

    expect(result.current.phase).toBe("skeleton");
    expect(result.current.showSkeleton).toBe(true);
    expect(result.current.showContent).toBe(false);

    act(() => {
      vi.advanceTimersByTime(LOADING_MIN_SHOW_MS - 51);
    });
    expect(result.current.showSkeleton).toBe(true);
    expect(result.current.showContent).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phase).toBe("ready");
    expect(result.current.showSkeleton).toBe(false);
    expect(result.current.showContent).toBe(true);
  });

  it("transitions to slow = true at >=1500 ms and exposes SlowLoadHint with Retry", () => {
    const { result } = renderHook(() => useDeferredLoading(true));

    act(() => {
      vi.advanceTimersByTime(LOADING_SLOW_MS - 1);
    });
    expect(result.current.showSkeleton).toBe(true);
    expect(result.current.slow).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.slow).toBe(true);

    const onRetry = vi.fn();
    render(<SlowLoadHint visible={result.current.slow} onRetry={onRetry} />);
    const hint = screen.getByTestId("slow-load-hint");
    expect(hint).toHaveTextContent(/Taking a little longer/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows content immediately with 0 delay when hasData = true and tracks isRefreshing", () => {
    const { result, rerender } = renderHook(
      ({ isLoading, hasData }: { isLoading: boolean; hasData: boolean }) =>
        useDeferredLoading(isLoading, { hasData }),
      { initialProps: { isLoading: true, hasData: true } }
    );

    expect(result.current.phase).toBe("ready");
    expect(result.current.showSkeleton).toBe(false);
    expect(result.current.showContent).toBe(true);
    expect(result.current.isRefreshing).toBe(true);
    expect(result.current.slow).toBe(false);

    act(() => {
      vi.advanceTimersByTime(LOADING_SLOW_MS + 500);
    });
    expect(result.current.showSkeleton).toBe(false);
    expect(result.current.slow).toBe(false);

    const { rerender: rerenderPill } = render(
      <StaleRefreshPill isRefreshing={result.current.isRefreshing} />
    );
    expect(screen.getByTestId("stale-refresh-pill")).toHaveTextContent("Updating");

    rerender({ isLoading: false, hasData: true });
    expect(result.current.isRefreshing).toBe(false);

    rerenderPill(<StaleRefreshPill isRefreshing={false} />);
    expect(screen.queryByTestId("stale-refresh-pill")).not.toBeInTheDocument();
  });

  it("cleans up all pending timers on unmount without errors", () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    const { unmount } = renderHook(() => useDeferredLoading(true));

    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(LOADING_SLOW_MS * 2);
    });
  });

  it("RouteLoading stays idle <150 ms, renders skeleton >=150 ms, and respects prefers-reduced-motion", () => {
    stubReducedMotion(true);

    const { unmount } = render(<RouteLoading label="Loading Dashboard..." />);

    // < 150 ms: idle placeholder only, no spinner or shimmer stylesheet mounted.
    expect(screen.getByTestId("route-loading-idle")).toBeInTheDocument();
    expect(screen.queryByTestId("route-loading-skeleton")).not.toBeInTheDocument();
    expect(document.getElementById("sylf-deferred-skeleton-styles")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(LOADING_DELAY_MS);
    });

    expect(screen.queryByTestId("route-loading-idle")).not.toBeInTheDocument();
    const skeleton = screen.getByTestId("route-loading-skeleton");
    expect(skeleton).toBeInTheDocument();
    expect(skeleton).toHaveAttribute("aria-label", "Loading Dashboard...");

    // Shimmer CSS exists while mounted, and reduced motion disables shimmer class.
    const styleEl = document.getElementById("sylf-deferred-skeleton-styles");
    expect(styleEl).not.toBeNull();
    expect(styleEl?.textContent).toContain("prefers-reduced-motion: reduce");

    const blocks = skeleton.querySelectorAll("[data-reduced-motion]");
    expect(blocks.length).toBeGreaterThan(0);
    blocks.forEach((block) => {
      expect(block).toHaveAttribute("data-reduced-motion", "true");
      expect(block.className).not.toContain("sylf-skeleton-shimmer");
    });

    unmount();
    expect(document.getElementById("sylf-deferred-skeleton-styles")).toBeNull();
  });

  it("mounts shimmer stylesheet only while skeletons are mounted when motion is allowed", () => {
    stubReducedMotion(false);
    const { unmount } = render(
      <div>
        <SkeletonBlock width={120} height={20} data-testid="single-block" />
        <DashboardSkeleton />
        <ListSkeleton rows={2} />
        <CardGridSkeleton cards={2} />
      </div>
    );

    const block = screen.getByTestId("single-block");
    expect(block).toHaveAttribute("data-reduced-motion", "false");
    expect(block.className).toContain("sylf-skeleton-shimmer");
    expect(document.getElementById("sylf-deferred-skeleton-styles")).not.toBeNull();

    unmount();
    expect(document.getElementById("sylf-deferred-skeleton-styles")).toBeNull();
  });
});
