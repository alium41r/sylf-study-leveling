import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  FOCUS_TIMER_CUSTOMIZATION_EVENT,
  FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY,
  applyPresetOverride,
  getTimerHeightClasses,
  loadFocusTimerCustomization,
  normalizeFocusTimerCustomization,
  resolveTimerPlacement,
  saveFocusTimerCustomization,
  subscribeFocusTimerCustomization,
  withPresetOverride,
  withSurfaceSettings,
  type FocusTimerCustomization,
} from "@/lib/focus-timer-customization";
import { ClassicTimerLayout } from "@/app/focus/components/layouts/ClassicTimerLayout";
import { FocusBackgroundRenderer } from "@/app/focus/components/FocusBackgroundRenderer";
import type { FocusTimerLayoutProps } from "@/app/focus/components/FocusTimerLayoutProps";
import { FocusPartyTimerLayoutRouter } from "@/app/social/components/focus-party/FocusPartyTimerLayoutRouter";
import { TimerAdjust } from "@/app/settings/focus-backgrounds/components/TimerAdjust";
import { PlacementGrid } from "@/app/settings/focus-backgrounds/components/PlacementGrid";
import { PresetEditor } from "@/app/settings/focus-backgrounds/components/PresetEditor";
import type { UseFocusBackgroundReturn } from "@/app/focus/hooks/useFocusBackground";
import type { FocusBackgroundClient } from "@/lib/focus-background-client";

const scenic: FocusBackgroundClient = {
  id: 9,
  categoryId: 2,
  name: "Quiet forest",
  storagePath: "forest.webp",
  width: 1920,
  height: 1080,
  aspectRatio: 16 / 9,
  focalX: 0.7,
  focalY: 0.4,
  timerPosition: "auto",
  sortOrder: 0,
  isActive: true,
  publicUrl: "/forest.webp",
};

function layoutProps(overrides: Partial<FocusTimerLayoutProps> = {}): FocusTimerLayoutProps {
  return {
    formattedDisplayTime: "25:00",
    elapsedSeconds: 300,
    breakSeconds: 0,
    remainingSeconds: 1200,
    isCountdown: true,
    isBreak: false,
    phase: "focus",
    phaseColor: "#ef4444",
    phaseLabel: "FOCUS",
    modeDisplayName: "Pomodoro",
    subjectName: "Linear Algebra",
    questData: null,
    initialSubjectSeconds: 1800,
    initialTotalSeconds: 3600,
    currentSession: 2,
    totalSessions: 4,
    showSessionDots: true,
    isPaused: false,
    pauseReason: "manual",
    isEnding: false,
    endError: null,
    flowNudge: false,
    onTogglePause: vi.fn(),
    onEndSession: vi.fn(),
    background: scenic,
    category: {
      id: 2,
      slug: "landscape",
      name: "Landscapes",
      layoutKey: "classic",
      sortOrder: 0,
      isActive: true,
      backgrounds: [],
    },
    layoutKey: "classic",
    formatTime: (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("focus timer customisation model", () => {
  it("falls back to defaults: Solo follows the backdrop, the room docks bottom centre", () => {
    expect(normalizeFocusTimerCustomization(null)).toEqual(DEFAULT_FOCUS_TIMER_CUSTOMIZATION);
    expect(DEFAULT_FOCUS_TIMER_CUSTOMIZATION.solo).toMatchObject({
      align: "backdrop",
      height: "backdrop",
      size: 1,
    });
    expect(DEFAULT_FOCUS_TIMER_CUSTOMIZATION.room).toMatchObject({ align: "center", height: "bottom" });
  });

  it("clamps numbers, rejects unknown choices and keeps only valid keys", () => {
    const normalized = normalizeFocusTimerCustomization({
      solo: { style: "fantasy", align: "left", height: "sideways", size: 9, dim: -1, blur: 99, backdrop: "official:3" },
      room: { backdrop: "official:abc", density: "compact" },
      presets: {
        "official:4": { style: "fantasy", focalX: 2, position: "nowhere" },
        "custom:5": { style: "anime" },
        "official:6": { style: "landscape", position: "left" },
        classic: {},
      },
    });
    expect(normalized.solo).toMatchObject({
      align: "left",
      height: "backdrop",
      size: 1.3,
      dim: 0,
      blur: 16,
      // Only the room has a backdrop of its own.
      backdrop: "same",
    });
    expect(normalized.room).toMatchObject({ backdrop: "same", density: "compact", height: "bottom" });
    // The retired per-preset "style" is dropped; the rest of the override survives.
    expect(normalized.presets).toEqual({
      "official:4": { focalX: 1 },
      "official:6": { position: "left" },
    });
    expect(normalized.solo).not.toHaveProperty("style");
  });

  it("lets surface settings win over the preset, and the preset over the backdrop", () => {
    const composition = applyPresetOverride(
      { layoutKey: "landscape", position: "auto", focalX: 0.7, focalY: 0.4 },
      { position: "right" }
    );
    // Any stored layout key resolves to the one framing, Classic.
    expect(composition).toEqual({ layoutKey: "classic", position: "right", focalX: 0.7, focalY: 0.4 });

    const followed = resolveTimerPlacement(DEFAULT_FOCUS_TIMER_CUSTOMIZATION.solo, {
      layoutKey: "landscape",
      position: "auto",
      focalX: 0.7,
    });
    // Classic sits low; focalX 0.7 means the subject is right, so the timer docks left.
    expect(followed).toMatchObject({ layoutKey: "classic", align: "left", height: "bottom" });

    const chosen = resolveTimerPlacement(
      { ...DEFAULT_FOCUS_TIMER_CUSTOMIZATION.solo, align: "right", height: "top", size: 1.2 },
      { layoutKey: "anime", position: "left", focalX: 0.7 }
    );
    expect(chosen).toMatchObject({ layoutKey: "classic", align: "right", height: "top", size: 1.2 });
    expect(getTimerHeightClasses("top")).toContain("mb-auto");
    expect(getTimerHeightClasses("bottom")).toContain("mt-auto");
  });

  it("saves on the device, notifies listeners and returns a stable snapshot", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeFocusTimerCustomization(onChange);
    const next = withPresetOverride(
      withSurfaceSettings(DEFAULT_FOCUS_TIMER_CUSTOMIZATION, "room", { align: "left", backdrop: "classic" }),
      "official:9",
      { position: "right" }
    );
    saveFocusTimerCustomization(next);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY)!).room.align).toBe("left");
    const first = loadFocusTimerCustomization();
    expect(first.room).toMatchObject({ align: "left", backdrop: "classic" });
    expect(first.presets["official:9"]).toEqual({ position: "right" });
    expect(loadFocusTimerCustomization()).toBe(first);

    window.dispatchEvent(
      new StorageEvent("storage", { key: FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY })
    );
    expect(onChange).toHaveBeenCalledTimes(2);
    unsubscribe();
    window.dispatchEvent(new Event(FOCUS_TIMER_CUSTOMIZATION_EVENT));
    expect(onChange).toHaveBeenCalledTimes(2);

    const cleared = withPresetOverride(first, "official:9", null);
    expect(cleared.presets).toEqual({});
  });
});

describe("Solo layouts honour the person's placement", () => {
  it("sits low in the frame when no placement is given", () => {
    render(<ClassicTimerLayout {...layoutProps()} />);
    expect(screen.getByTestId("solo-timer-dock-classic").closest("[data-timer-height]")).toHaveAttribute(
      "data-timer-height",
      "bottom"
    );
  });

  it("docks at the chosen side, height and size", () => {
    render(
      <ClassicTimerLayout
        {...layoutProps({
          placement: { align: "right", height: "top", size: 1.2, density: "compact" },
        })}
      />
    );
    const wrapper = screen.getByTestId("solo-timer-dock-classic").closest("[data-timer-height]") as HTMLElement;
    expect(wrapper).toHaveAttribute("data-timer-height", "top");
    expect(wrapper.className).toContain("mb-auto");
    expect(wrapper.className).toContain("md:self-end");
    expect(wrapper.style.zoom).toBe("1.2");
  });

  it("docks Classic to a side even on the Classic Sylf backdrop", () => {
    render(
      <ClassicTimerLayout
        {...layoutProps({ background: null, layoutKey: "classic", placement: { align: "left", height: "bottom" } })}
      />
    );
    expect(screen.getByTestId("solo-timer-dock-classic")).toBeInTheDocument();
    const core = screen.getByTestId("solo-timer-dock-classic").closest("[data-timer-height]") as HTMLElement;
    expect(core).toHaveAttribute("data-timer-height", "bottom");
    expect(core.className).toContain("md:self-start");
  });
});

describe("Focus Room dock and backdrop", () => {
  const roomProps = {
    myTimerState: "FOCUSING" as const,
    myLiveSeconds: 90,
    isActionLoading: false,
    onAction: async () => {},
    layoutKey: "anime", // a stored legacy key still renders as Classic
  };

  it("docks bottom centre by default and follows the member's placement", () => {
    const { rerender } = render(<FocusPartyTimerLayoutRouter {...roomProps} />);
    const router = screen.getByTestId("focus-party-timer-router");
    expect(router).toHaveAttribute("data-timer-position", "bottom-center");
    rerender(
      <FocusPartyTimerLayoutRouter
        {...roomProps}
        placement={{ align: "left", height: "top", size: 0.9, density: "compact" }}
      />
    );
    expect(router).toHaveAttribute("data-timer-position", "top-left");
    expect(router.className).toContain("md:self-start");
    expect(router.className).toContain("mb-auto");
    expect(router.style.zoom).toBe("0.9");
  });

  it("dims and blurs image backdrops only when asked", () => {
    const { rerender } = render(
      <FocusBackgroundRenderer activeBackground={scenic} isClassic={false} phase="focus" />
    );
    expect(screen.queryByTestId("focus-bg-dim")).toBeNull();
    rerender(
      <FocusBackgroundRenderer activeBackground={scenic} isClassic={false} phase="focus" dim={0.4} blur={6} />
    );
    expect(screen.getByTestId("focus-bg-dim").style.background).toContain("0.4");
    expect(screen.getByRole("img", { hidden: true }).style.filter).toBe("blur(6px)");
    expect(screen.getByTestId("focus-bg-image")).toHaveAttribute("data-blur", "6");
  });
});

describe("System Hub → Backdrops controls", () => {
  function Harness({ onChange }: { onChange: (value: FocusTimerCustomization) => void }) {
    const [customization, setCustomization] = useState(DEFAULT_FOCUS_TIMER_CUSTOMIZATION);
    const [surface, setSurface] = useState<"solo" | "room">("solo");
    const settings = customization[surface];
    const change = (next: FocusTimerCustomization) => {
      setCustomization(next);
      onChange(next);
    };
    const placement = resolveTimerPlacement(settings, { layoutKey: "classic", position: "left", focalX: 0.7 });
    return (
      <div>
        <button onClick={() => setSurface("room")}>Room surface</button>
        <output data-testid="placement" data-align={placement.align} data-height={placement.height} />
        <PlacementGrid
          align={placement.align}
          height={placement.height}
          onPlace={(align, height) => change(withSurfaceSettings(customization, surface, { align, height }))}
        />
        <TimerAdjust
          surface={surface}
          settings={settings}
          roomOwnKey="official:9"
          onChange={(patch) => change(withSurfaceSettings(customization, surface, patch))}
          onReset={() => change({ ...customization, [surface]: surface === "room" ? DEFAULT_FOCUS_TIMER_CUSTOMIZATION.room : DEFAULT_FOCUS_TIMER_CUSTOMIZATION.solo })}
        />
      </div>
    );
  }

  it("edits the Focus timer and the Focus Room separately and resets each", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const placement = screen.getByTestId("placement");
    expect(placement).toHaveAttribute("data-align", "left");

    fireEvent.click(screen.getByRole("radio", { name: "Middle right" }));
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "1.15" } });
    fireEvent.change(screen.getByLabelText("Dim"), { target: { value: "0.3" } });
    let latest = onChange.mock.lastCall![0] as FocusTimerCustomization;
    expect(latest.solo).toMatchObject({ align: "right", height: "middle", size: 1.15, dim: 0.3 });
    expect(latest.solo).not.toHaveProperty("style");
    expect(latest.room).toEqual(DEFAULT_FOCUS_TIMER_CUSTOMIZATION.room);
    expect(placement).toHaveAttribute("data-align", "right");

    fireEvent.click(screen.getByRole("button", { name: "Room surface" }));
    expect(placement).toHaveAttribute("data-height", "bottom");
    fireEvent.click(screen.getByRole("radio", { name: "Own" }));
    fireEvent.keyDown(screen.getByRole("radio", { name: "Bottom centre" }), { key: "ArrowUp" });
    latest = onChange.mock.lastCall![0] as FocusTimerCustomization;
    expect(latest.room).toMatchObject({ backdrop: "official:9", height: "middle" });

    fireEvent.click(screen.getByRole("button", { name: "Reset Focus Room" }));
    latest = onChange.mock.lastCall![0] as FocusTimerCustomization;
    expect(latest.room).toEqual(DEFAULT_FOCUS_TIMER_CUSTOMIZATION.room);
    expect(latest.solo.align).toBe("right");
  });

  it("customises a preset locally, saving only what differs from Sylf's original", () => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value() {
        this.setAttribute("open", "");
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value() {
        this.removeAttribute("open");
      },
    });
    const onSave = vi.fn();
    const original = { layoutKey: "classic" as const, position: "auto" as const, focalX: 0.7, focalY: 0.4 };
    const { unmount } = render(
      <PresetEditor
        preset={{ key: "official:9", name: "Quiet forest", url: "/forest.webp", original, current: original, customised: false }}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    expect(screen.queryByRole("button", { name: "Restore original" })).toBeNull();
    // Framing is no longer a choice: only the timer position is offered.
    expect(screen.queryByText("Timer style")).toBeNull();
    for (const name of ["Classic", "Anime", "Landscape", "Fantasy"]) {
      expect(screen.queryByRole("radio", { name })).toBeNull();
    }
    expect(screen.getByRole("radiogroup", { name: "Timer position" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Right" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ position: "right" });
    unmount();

    render(
      <PresetEditor
        preset={{
          key: "official:9",
          name: "Quiet forest",
          url: "/forest.webp",
          original,
          current: { ...original, position: "left" as const },
          customised: true,
        }}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Restore original" }));
    expect(onSave).toHaveBeenLastCalledWith(null);
  });
});
