/** @vitest-environment jsdom */
import React, { memo } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";

const testMocks = vi.hoisted(() => ({
  pathname: "/dashboard" as string | null,
  ownerId: 1 as number | null,
  user: {
    id: 1,
    username: "jinwoo",
    sylph: 250,
    streakDays: 3,
    todayStudySeconds: 600,
    completedTodaySeconds: 600,
    activeSessionId: null,
    activeSessionSubjectId: null,
    activeSessionQuestId: null,
    activeSessionStudySeconds: 0,
    timezone: "UTC",
  } as Record<string, unknown> | null,
  listAudio: vi.fn(async () => [
    {
      id: "track-1",
      title: "Study Theme",
      originalFilename: "theme.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: 1024,
      duration: 120,
      dateAdded: "2026-12-01T00:00:00.000Z",
    },
  ]),
  getPlaybackUrl: vi.fn(async (id: string) => `blob:mock-${id}`),
  revokePlaybackUrl: vi.fn(),
  revokeAllPlaybackUrls: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => testMocks.pathname,
  useRouter: () => ({ replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: testMocks.user,
    refreshStats: vi.fn(),
  }),
}));

vi.mock("@/app/components/SettingsContext", () => ({
  useSettings: () => ({ isOpen: false }),
}));

vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => <button type="button">Immersive</button>,
}));

vi.mock("@/lib/client-data-cache", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client-data-cache")>(
    "@/lib/client-data-cache"
  );
  return {
    ...actual,
    getClientCacheOwner: () => testMocks.ownerId,
  };
});

vi.mock("@/lib/acoustics/custom-audio-store", () => ({
  listAudio: () => testMocks.listAudio(),
  getPlaybackUrl: (id: string) => testMocks.getPlaybackUrl(id),
  revokePlaybackUrl: (id: string) => testMocks.revokePlaybackUrl(id),
  revokeAllPlaybackUrls: () => testMocks.revokeAllPlaybackUrls(),
  renameAudio: vi.fn(async () => true),
  removeAudio: vi.fn(async () => true),
  importAudio: vi.fn(async () => ({ success: true })),
}));

vi.mock("@/lib/acoustics/audio-engine", () => ({
  audioEngine: {
    playTrack: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    getIsPlaying: () => false,
    getActiveTrackUrl: () => null,
    setMasterVolume: vi.fn(),
    setLayerVolume: vi.fn(),
    playSystemChime: vi.fn(),
    getFrequencyData: () => new Uint8Array(64).fill(80),
  },
}));

import {
  FocusClockProvider,
  createFocusClockStore,
} from "@/app/focus/components/FocusClockContext";
import { FocusTimerLayoutRouter } from "@/app/focus/components/FocusTimerLayoutRouter";
import type { FocusTimerLayoutProps } from "@/app/focus/components/FocusTimerLayoutProps";
import {
  CustomAudioProvider,
  useCustomAudio,
} from "@/app/components/CustomAudioContext";
import {
  AcousticsProvider,
  useAcoustics,
} from "@/app/components/AcousticsContext";
import TopRightBar from "@/app/components/TopRightBar";
import { VirtualList } from "@/app/components/ui/VirtualList";
import { ClassicTimerLayout } from "@/app/focus/components/layouts/ClassicTimerLayout";
import { AnimeTimerLayout } from "@/app/focus/components/layouts/AnimeTimerLayout";
import { LandscapeTimerLayout } from "@/app/focus/components/layouts/LandscapeTimerLayout";
import { FocusScreen } from "@/app/focus/components/FocusScreen";
import { getTimerSync } from "@/lib/timer-sync";

function makeBaseFocusProps(
  overrides: Partial<FocusTimerLayoutProps> = {}
): FocusTimerLayoutProps {
  return {
    formattedDisplayTime: "00:00:00",
    elapsedSeconds: 0,
    todayElapsedSeconds: 0,
    breakSeconds: 0,
    remainingSeconds: null,
    isCountdown: false,
    isBreak: false,
    phase: "focus",
    phaseColor: "#7c3aed",
    phaseLabel: "FREE FLOW",
    modeDisplayName: "Free Flow",
    subjectName: "Physics",
    questData: null,
    initialSubjectSeconds: 0,
    initialTotalSeconds: 0,
    currentSession: 1,
    totalSessions: 1,
    showSessionDots: false,
    isPaused: false,
    pauseReason: "manual",
    isEnding: false,
    endError: null,
    flowNudge: false,
    onTogglePause: vi.fn(),
    onEndSession: vi.fn(),
    background: null,
    category: {
      id: 4,
      slug: "fantasy",
      name: "Scholar Sanctums",
      layoutKey: "fantasy",
      sortOrder: 3,
      isActive: true,
      backgrounds: [],
    },
    layoutKey: "fantasy",
    formatTime: (sec: number) => {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(
        2,
        "0"
      )}:${String(s).padStart(2, "0")}`;
    },
    ...overrides,
  };
}

class MockHtmlAudio {
  src = "";
  currentTime = 0;
  duration = 120;
  volume = 1;
  loop = false;
  paused = true;
  preload = "auto";
  onplay: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onended: (() => void) | null = null;
  onloadedmetadata: (() => void) | null = null;
  onerror: (() => void) | null = null;
  async play() {
    this.paused = false;
    this.onloadedmetadata?.();
    this.onplay?.();
  }
  pause() {
    this.paused = true;
    this.onpause?.();
  }
}

describe("Phase 5 Render, GPU & Lifecycle Optimizations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    testMocks.pathname = "/dashboard";
    testMocks.ownerId = 1;
    testMocks.user = {
      id: 1,
      username: "jinwoo",
      sylph: 250,
      streakDays: 3,
      todayStudySeconds: 600,
      completedTodaySeconds: 600,
      activeSessionId: null,
      activeSessionSubjectId: null,
      activeSessionQuestId: null,
      activeSessionStudySeconds: 0,
      timezone: "UTC",
    };
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    (globalThis as Record<string, unknown>).Audio = MockHtmlAudio;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("data-tab-hidden");
  });

  it("1 Hz FocusClockStore updates clock readout without re-rendering FocusTimerLayoutRouter or Fantasy layout container", () => {
    const store = createFocusClockStore({
      elapsedSeconds: 0,
      breakSeconds: 0,
      remainingSeconds: null,
      todayElapsedSeconds: 0,
    });
    let parentRenders = 0;
    const props = makeBaseFocusProps({ layoutKey: "fantasy" });

    const ParentHarness = memo(function ParentHarness() {
      parentRenders++;
      return (
        <FocusClockProvider store={store}>
          <FocusTimerLayoutRouter {...props} />
        </FocusClockProvider>
      );
    });

    render(<ParentHarness />);
    expect(parentRenders).toBe(1);
    expect(screen.getByTestId("my-live-timer")).toHaveTextContent("00:00:00");

    // Advance 5 individual 1 Hz ticks
    for (let s = 1; s <= 5; s++) {
      act(() => {
        store.setSnapshot({
          elapsedSeconds: s,
          breakSeconds: 0,
          remainingSeconds: null,
          todayElapsedSeconds: s,
        });
      });
    }

    expect(screen.getByTestId("my-live-timer")).toHaveTextContent("00:00:05");
    expect(parentRenders).toBe(1);
  });

  it("FocusScreen pauses 500ms timer when hidden, avoids idle hidden /api/sessions calls, and skips duplicate /api/user/stats on mount", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(
      "study_mode_config",
      JSON.stringify({
        modes: [{ id: "freeflow", name: "Free Flow", isActive: true, settings: [] }],
      })
    );

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/subjects")) {
        return new Response(JSON.stringify([{ id: 1, todaySeconds: 300 }]));
      }
      return new Response(JSON.stringify({}));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<FocusScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    // Mounted with AuthProvider stats already present -> no duplicate /api/user/stats
    const fetchedUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(fetchedUrls.some((u) => u.includes("/api/subjects"))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes("/api/user/stats"))).toBe(false);

    // Advance 3s while visible
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId("my-live-timer")).toHaveTextContent("00:00:03");

    // Hide tab before 15s lazy session threshold
    let hidden = true;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    // No durable journal/session created while idle (<15s) and hidden
    expect(getTimerSync(1).status().pending).toBe(0);
    expect(document.documentElement.getAttribute("data-tab-hidden")).toBe("true");
    // Clock DOM didn't tick while hidden
    expect(screen.getByTestId("my-live-timer")).toHaveTextContent("00:00:03");

    // Return to visible -> epoch math catches up immediately (+5s = 8s)
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(document.documentElement.getAttribute("data-tab-hidden")).toBeNull();
    expect(screen.getByTestId("my-live-timer")).toHaveTextContent("00:00:08");
    getTimerSync(1).stop();
  });

  it("CustomAudioContext stops rAF on document.hidden or unsubscribe and skips eager IDB on unauthenticated /", async () => {
    testMocks.pathname = "/";
    testMocks.ownerId = null;

    const rafCallbacks = new Map<number, FrameRequestCallback>();
    let nextRafId = 0;
    const cancelSpy = vi.fn((id: number) => {
      rafCallbacks.delete(id);
    });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = ++nextRafId;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", cancelSpy);

    let audioCtrl!: ReturnType<typeof useCustomAudio>;
    function Probe() {
      audioCtrl = useCustomAudio();
      return null;
    }

    render(
      <CustomAudioProvider>
        <Probe />
      </CustomAudioProvider>
    );
    await act(async () => {
      await Promise.resolve();
    });

    // Unauthenticated `/` must not eagerly open IndexedDB custom-audio
    expect(testMocks.listAudio).not.toHaveBeenCalled();

    // Play track WITHOUT subscribers -> 0 rAF frames scheduled
    await act(async () => {
      await audioCtrl.playTrack("track-1");
    });
    expect(rafCallbacks.size).toBe(0);

    // Add a time subscriber while visible -> starts rAF
    const subscriber = vi.fn();
    let unsub!: () => void;
    act(() => {
      unsub = audioCtrl.subscribeToTime(subscriber);
    });
    expect(rafCallbacks.size).toBe(1);

    // Hide document -> cancels rAF immediately
    let hidden = true;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(cancelSpy).toHaveBeenCalled();
    expect(rafCallbacks.size).toBe(0);

    // Become visible -> resumes rAF
    hidden = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(rafCallbacks.size).toBe(1);

    // Unsubscribe -> stops rAF immediately
    act(() => {
      unsub();
    });
    expect(rafCallbacks.size).toBe(0);
  });

  it("AcousticsContext uses /icons/icon-192.png & /icons/icon-512.png and skips eager /api/acoustics on unauthenticated /login", async () => {
    testMocks.pathname = "/login";
    testMocks.ownerId = null;

    const mockTracks = [
      {
        id: 1,
        title: "Rainy Library",
        category: "AMBIENT",
        frequency: "432Hz",
        audioUrl: "/audio/rain.mp3",
        duration: 300,
        defaultVolume: 0.7,
        description: null,
        tags: [],
        isPreset: true,
        orderIndex: 0,
      },
    ];
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ tracks: mockTracks }))
    );
    vi.stubGlobal("fetch", fetchMock);

    const mediaMetadataSpy = vi.fn(function (init: unknown) {
      return init;
    });
    vi.stubGlobal("MediaMetadata", mediaMetadataSpy);
    const setActionHandler = vi.fn();
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: {
        metadata: null,
        playbackState: "none",
        setActionHandler,
      },
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});

    let acousticsCtrl!: ReturnType<typeof useAcoustics>;
    function Probe() {
      acousticsCtrl = useAcoustics();
      return null;
    }

    const { unmount } = render(
      <AcousticsProvider>
        <Probe />
      </AcousticsProvider>
    );
    await act(async () => {
      await Promise.resolve();
    });

    // Unauthenticated /login skips eager /api/acoustics
    expect(fetchMock).not.toHaveBeenCalled();

    // User starts audio -> lazily fetches /api/acoustics and sets MediaSession artwork
    await act(async () => {
      acousticsCtrl.togglePlay();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/acoustics");
    expect(mediaMetadataSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        artwork: [
          expect.objectContaining({ src: "/icons/icon-192.png" }),
          expect.objectContaining({ src: "/icons/icon-512.png" }),
        ],
      })
    );

    unmount();
    expect(setActionHandler).toHaveBeenCalledWith("play", null);
  });

  it("TopRightBar renders the SVG SylphIcon on /dashboard and drops /home", () => {
    testMocks.pathname = "/dashboard";
    const { container, rerender } = render(<TopRightBar />);
    const icon = container.querySelector('svg[data-sylph-icon="true"]');
    expect(icon).toBeInTheDocument();
    expect(icon).toHaveAttribute("viewBox", "0 0 24 24");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByAltText("Sylph")).toBeNull();

    testMocks.pathname = "/home";
    rerender(<TopRightBar />);
    expect(container.querySelector('svg[data-sylph-icon="true"]')).toBeNull();
  });

  it("VirtualList renders all items when <= 40 and windows items when > 40", () => {
    const small = Array.from({ length: 15 }, (_, i) => `Item ${i}`);
    const { rerender } = render(
      <VirtualList
        items={small}
        threshold={40}
        getKey={(item) => item}
        renderItem={(item) => <div data-testid="v-item">{item}</div>}
      />
    );
    expect(screen.getAllByTestId("v-item")).toHaveLength(15);

    const large = Array.from({ length: 120 }, (_, i) => `Row ${i}`);
    rerender(
      <VirtualList
        items={large}
        threshold={40}
        estimateItemHeight={80}
        gap={10}
        overscan={3}
        fallbackViewportHeight={450}
        data-testid="v-list"
        getKey={(item) => item}
        renderItem={(item) => <div data-testid="v-item">{item}</div>}
      />
    );
    const listEl = screen.getByTestId("v-list");
    expect(listEl).toHaveAttribute("data-virtualized", "true");
    const renderedCount = screen.getAllByTestId("v-item").length;
    expect(renderedCount).toBeGreaterThan(0);
    expect(renderedCount).toBeLessThan(30);
  });

  it("Focus docks adapt to surface tokens when no scenic backdrop is active", () => {
    const classicProps = makeBaseFocusProps({
      layoutKey: "classic",
      background: null,
    });
    const { container: c1 } = render(<ClassicTimerLayout {...classicProps} />);
    expect(c1.querySelector(".bg-black\\/40")).toBeNull();

    const animeProps = makeBaseFocusProps({
      layoutKey: "anime",
      background: null,
    });
    const { container: c2 } = render(<AnimeTimerLayout {...animeProps} />);
    expect(c2.querySelector(".bg-black\\/35")).toBeNull();

    const landscapeProps = makeBaseFocusProps({
      layoutKey: "landscape",
      background: null,
    });
    const { container: c3 } = render(<LandscapeTimerLayout {...landscapeProps} />);
    expect(c3.querySelector(".bg-black\\/30")).toBeNull();
  });
});
