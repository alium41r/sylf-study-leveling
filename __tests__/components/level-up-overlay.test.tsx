import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import LevelUpOverlay from "@/app/components/LevelUpOverlay";

function stubMatchMedia(reduced: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? reduced : false,
      media: query,
      onchange: null,
      addEventListener: (_event: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_event: string, cb: () => void) => listeners.delete(cb),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
  return listeners;
}

beforeEach(() => {
  stubMatchMedia(false);
  document.documentElement.removeAttribute("data-aloft-motion-reduced");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-aloft-motion-reduced");
});

describe("LevelUpOverlay — Meridian Step (Level Up)", () => {
  it("renders nothing when show is false", () => {
    render(<LevelUpOverlay show={false} newLevel={12} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders Level Up composition, progression readout, and XP pill", () => {
    render(
      <LevelUpOverlay
        show
        previousLevel={11}
        newLevel={12}
        xpGained={240}
        onClose={vi.fn()}
      />
    );

    const dlg = screen.getByRole("dialog");
    expect(dlg).toHaveAttribute("aria-modal", "true");
    expect(dlg).toHaveAttribute("aria-label", "Level up. Level 12.");
    expect(dlg).toHaveAttribute("data-variant", "level");
    expect(dlg).toHaveAttribute("data-motion", "full");
    expect(screen.getByRole("heading", { level: 1, name: "Level Up" })).toBeInTheDocument();
    expect(screen.getByText("LV. 11")).toBeInTheDocument();
    expect(screen.getByText("LV. 12")).toBeInTheDocument();
    expect(screen.getByText("+240 XP")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  it("omits previous level arrow when previousLevel is absent or equal, and hides zero XP", () => {
    render(
      <LevelUpOverlay
        show
        previousLevel={8}
        newLevel={8}
        xpGained={0}
        onClose={vi.fn()}
      />
    );

    expect(screen.getAllByText("LV. 8")).toHaveLength(1);
    expect(screen.queryByText(/XP$/)).toBeNull();
  });
});

describe("LevelUpOverlay — Threshold Seal (Rank Up)", () => {
  it("renders Rank Up seal, promotion plaque, and 8 canonical tier crown pips", () => {
    const { container } = render(
      <LevelUpOverlay
        show
        previousLevel={24}
        newLevel={25}
        previousRank="D"
        newRank="C"
        xpGained={500}
        onClose={vi.fn()}
      />
    );

    const dlg = screen.getByRole("dialog");
    expect(dlg).toHaveAttribute("aria-label", "Level up. Level 25, rank C.");
    expect(dlg).toHaveAttribute("data-variant", "rank");
    expect(screen.getByRole("heading", { level: 1, name: "Rank Up" })).toBeInTheDocument();
    expect(screen.getByText("Threshold Reached")).toBeInTheDocument();
    expect(screen.getByText("LV. 24")).toBeInTheDocument();
    expect(screen.getByText("LV. 25")).toBeInTheDocument();
    expect(screen.getByText("Rank Promoted")).toBeInTheDocument();
    expect(screen.getByText("D-Rank → C-Rank")).toBeInTheDocument();
    expect(screen.getByText("+500 XP")).toBeInTheDocument();

    // 8 canonical rank tiers along the crown arc (E..MONARCH).
    const crownGroup = container.querySelector('svg g[class*="crownGroup"]');
    expect(crownGroup?.querySelectorAll("circle")).toHaveLength(8);
  });

  it("handles long rank labels (MONARCH) and missing previousRank cleanly", () => {
    render(
      <LevelUpOverlay
        show
        previousLevel={149}
        newLevel={150}
        newRank="MONARCH"
        didRankUp
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("dialog")).toHaveAttribute(
      "aria-label",
      "Level up. Level 150, rank MONARCH."
    );
    expect(screen.getByText("MONARCH-Rank")).toBeInTheDocument();
  });
});

describe("LevelUpOverlay — dismissal, timers & replay", () => {
  it("dismisses once on Continue button click without bubbling double-fire", () => {
    const onClose = vi.fn();
    render(<LevelUpOverlay show newLevel={5} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("dismisses on backdrop click, Escape, Enter, and Space", () => {
    for (const trigger of [
      () => fireEvent.click(screen.getByRole("dialog")),
      () => fireEvent.keyDown(window, { key: "Escape" }),
      () => fireEvent.keyDown(window, { key: "Enter" }),
      () => fireEvent.keyDown(window, { key: " " }),
    ]) {
      const onClose = vi.fn();
      const { unmount } = render(
        <LevelUpOverlay show newLevel={5} onClose={onClose} />
      );
      trigger();
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it("auto-dismisses after hold duration and restarts timer on runId change", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();

    const { rerender } = render(
      <LevelUpOverlay show newLevel={5} runId={1} onClose={onClose} />
    );

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onClose).not.toHaveBeenCalled();

    // Replay resets the 4200ms Level Up hold countdown.
    rerender(<LevelUpOverlay show newLevel={5} runId={2} onClose={onClose} />);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("holds Rank Up longer than Level Up before auto-dismissing", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();

    render(
      <LevelUpOverlay
        show
        previousLevel={9}
        newLevel={10}
        previousRank="E"
        newRank="D"
        onClose={onClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("restores focus to the previously focused element on unmount", () => {
    const invoker = document.createElement("button");
    invoker.textContent = "invoker";
    document.body.appendChild(invoker);
    invoker.focus();

    const { unmount } = render(
      <LevelUpOverlay show newLevel={6} onClose={vi.fn()} />
    );
    expect(document.activeElement).not.toBe(invoker);

    unmount();
    expect(document.activeElement).toBe(invoker);
    invoker.remove();
  });
});

describe("LevelUpOverlay — reduced motion", () => {
  it("switches to reduced static state when OS prefers-reduced-motion matches", () => {
    stubMatchMedia(true);
    const { container } = render(
      <LevelUpOverlay
        show
        previousLevel={11}
        newLevel={12}
        previousRank="D"
        newRank="C"
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("dialog")).toHaveAttribute("data-motion", "reduced");
    // Departing previous monogram is omitted so only the settled new rank paints.
    expect(container.querySelector('[class*="monogramPrev"]')).toBeNull();
  });

  it("switches to reduced static state when Aloft sets data-aloft-motion-reduced=true", () => {
    document.documentElement.setAttribute("data-aloft-motion-reduced", "true");
    const { container } = render(
      <LevelUpOverlay show previousLevel={11} newLevel={12} onClose={vi.fn()} />
    );

    expect(screen.getByRole("dialog")).toHaveAttribute("data-motion", "reduced");
    expect(container.querySelector('[class*="numeralPrev"]')).toBeNull();
  });
});
