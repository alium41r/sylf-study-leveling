import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const authState = vi.hoisted(() => ({
  user: {
    id: 42,
    username: "scholar",
    name: "Scholar",
    hunterRank: "B",
    level: 10,
    avatarUrl: null,
    isAdmin: false,
  } as {
    id: number;
    username: string;
    name: string;
    hunterRank: string;
    level: number;
    avatarUrl: string | null;
    isAdmin: boolean;
  } | null,
  refreshStats: vi.fn(),
  logout: vi.fn(),
}));

const timerSyncMock = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  wake: vi.fn(),
  drain: vi.fn(async () => {}),
  status: { pending: 0, error: null as string | null },
  listeners: new Set<() => void>(),
  emitChange() {
    this.listeners.forEach((cb) => cb());
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => authState,
}));

vi.mock("@/app/components/SettingsContext", () => ({
  useSettings: () => ({
    openSettings: vi.fn(),
  }),
}));

vi.mock("@/app/components/ProfileModalContext", () => ({
  useProfileModal: () => ({
    openProfile: vi.fn(),
  }),
}));

vi.mock("@/app/components/system/SystemAIProvider", () => ({
  useSystemAI: () => ({
    companionVisible: false,
    toggleCompanion: vi.fn(),
  }),
}));

vi.mock("@/lib/api-transport", () => ({
  apiFetch: vi.fn(),
  resolveApiUrl: (path: string) => path,
  fetchWithTimeout: (
    fetcher: typeof fetch,
    path: string,
    options: RequestInit
  ) => fetcher(path, options),
}));

vi.mock("@/lib/timer-sync", () => ({
  getTimerSync: () => ({
    start: timerSyncMock.start,
    stop: timerSyncMock.stop,
    wake: timerSyncMock.wake,
    drain: timerSyncMock.drain,
    status: () => timerSyncMock.status,
    subscribe: (cb: () => void) => {
      timerSyncMock.listeners.add(cb);
      return () => {
        timerSyncMock.listeners.delete(cb);
      };
    },
    onAccepted: () => vi.fn(),
  }),
}));

vi.mock("@/lib/realtime-status", () => ({
  getRealtimeStatus: () => ({ connected: false }),
  subscribeRealtimeStatus: () => () => {},
}));

vi.mock("@/app/calendar/components/SharedCalendars", () => ({
  default: () => null,
}));

vi.mock("@/app/calendar/components/CalendarConnections", () => ({
  default: () => null,
}));

import CalendarReminderAgent, {
  WEB_BROWSER_REMINDERS_KEY,
} from "@/app/calendar/components/CalendarReminderAgent";
import CalendarSettings from "@/app/calendar/components/CalendarSettings";
import { ImmersiveModeProvider } from "@/app/components/ImmersiveModeContext";
import TimerSyncWorker from "@/app/components/TimerSyncWorker";
import { SessionInviteToast } from "@/app/components/SessionInviteToast";
import { useHeartbeat } from "@/app/hooks/useHeartbeat";
import Sidebar from "@/app/components/Sidebar";
import { apiFetch } from "@/lib/api-transport";
import { defaultCalendarPreferences } from "@/lib/calendar/preferences";
import { clearClientCache } from "@/lib/client-data-cache";

let visibilityState: DocumentVisibilityState = "visible";

function setVisibility(state: DocumentVisibilityState, dispatch = false) {
  visibilityState = state;
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibilityState,
  });
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => visibilityState === "hidden",
  });
  if (dispatch) {
    document.dispatchEvent(new Event("visibilitychange"));
  }
}

function HeartbeatHarness() {
  useHeartbeat();
  return null;
}

const originalServiceWorker = Object.getOwnPropertyDescriptor(
  navigator,
  "serviceWorker"
);
const originalMatchMedia = window.matchMedia;

beforeEach(() => {
  clearClientCache();
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  setVisibility("visible");
  authState.user = {
    id: 42,
    username: "scholar",
    name: "Scholar",
    hunterRank: "B",
    level: 10,
    avatarUrl: null,
    isAdmin: false,
  };
  timerSyncMock.status = { pending: 0, error: null };
  timerSyncMock.listeners.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.matchMedia = originalMatchMedia;
  if (originalServiceWorker) {
    Object.defineProperty(navigator, "serviceWorker", originalServiceWorker);
  } else {
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
});

describe("web background hygiene", () => {
  describe("CalendarReminderAgent", () => {
    const reminder = {
      id: "rem-1",
      title: "Linear Algebra",
      date: "2026-12-02",
      time: "10:00 AM – 11:00 AM",
      minutes: 15,
    };

    it("does not poll while hidden and pauses 60s interval when tab hides", async () => {
      vi.mocked(apiFetch).mockImplementation(
        async () => new Response(JSON.stringify({ reminders: [] }))
      );

      setVisibility("hidden");
      render(<CalendarReminderAgent />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(180_000);
        window.dispatchEvent(new Event("online"));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(apiFetch).not.toHaveBeenCalled();

      // Returning to visible triggers an immediate check
      await act(async () => {
        setVisibility("visible", true);
        await Promise.resolve();
      });
      expect(apiFetch).toHaveBeenCalledTimes(1);

      // Switching back to hidden stops polling completely (no hidden visibilitychange poll either)
      await act(async () => {
        setVisibility("hidden", true);
        await vi.advanceTimersByTimeAsync(180_000);
      });
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    it("never fires OS Notification or SW showNotification without explicit opt-in even if permission is granted", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce(
        new Response(JSON.stringify({ reminders: [reminder] }))
      );

      const notificationCtor = vi.fn();
      const showNotification = vi.fn(async () => {});
      vi.stubGlobal(
        "Notification",
        Object.assign(notificationCtor, { permission: "granted" })
      );
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          getRegistration: vi.fn(async () => ({
            active: true,
            showNotification,
          })),
        },
      });

      render(<CalendarReminderAgent />);

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByRole("status", { name: "Calendar reminders" })).toHaveTextContent(
        "Linear Algebra"
      );
      expect(notificationCtor).not.toHaveBeenCalled();
      expect(showNotification).not.toHaveBeenCalled();
    });

    it("fires OS notification only when sylf.web.browserReminders is explicitly '1'", async () => {
      localStorage.setItem(WEB_BROWSER_REMINDERS_KEY, "1");
      vi.mocked(apiFetch).mockResolvedValueOnce(
        new Response(JSON.stringify({ reminders: [reminder] }))
      );

      const showNotification = vi.fn(async () => {});
      vi.stubGlobal("Notification", { permission: "granted" });
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          getRegistration: vi.fn(async () => ({
            active: true,
            showNotification,
          })),
        },
      });

      render(<CalendarReminderAgent />);

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(showNotification).toHaveBeenCalledTimes(1);
    });
  });

  describe("ImmersiveModeProvider & CalendarSettings SW registration", () => {
    it("does not register /sw.js on a regular web load without opt-in or standalone PWA mode", () => {
      const register = vi.fn(async () => ({}));
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: { register },
      });
      window.matchMedia = vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as typeof window.matchMedia;

      render(
        <ImmersiveModeProvider>
          <div>app</div>
        </ImmersiveModeProvider>
      );

      expect(register).not.toHaveBeenCalled();
    });

    it("registers /sw.js when sylf.web.browserReminders is '1' or in standalone PWA display mode", () => {
      const register = vi.fn(async () => ({}));
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: { register },
      });
      window.matchMedia = vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as typeof window.matchMedia;

      localStorage.setItem(WEB_BROWSER_REMINDERS_KEY, "1");
      const { unmount } = render(
        <ImmersiveModeProvider>
          <div>app</div>
        </ImmersiveModeProvider>
      );
      expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
      unmount();

      register.mockClear();
      localStorage.clear();
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query === "(display-mode: standalone)",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })) as unknown as typeof window.matchMedia;

      render(
        <ImmersiveModeProvider>
          <div>app</div>
        </ImmersiveModeProvider>
      );
      expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    });

    it("sets sylf.web.browserReminders to '1' on enable and '0' (+ unregisters SW) on disable in CalendarSettings", async () => {
      const register = vi.fn(async () => ({}));
      const unregister = vi.fn(async () => true);
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          register,
          getRegistration: vi.fn(async () => ({ unregister })),
        },
      });
      window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
      vi.stubGlobal("isSecureContext", true);
      vi.stubGlobal("Notification", {
        permission: "default",
        requestPermission: vi.fn(async () => "granted"),
      });

      render(
        <CalendarSettings
          owner={42}
          settings={defaultCalendarPreferences}
          loaded
          onChange={vi.fn()}
          onClose={vi.fn()}
          onStudySettings={vi.fn()}
        />
      );

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Enable browser alerts" }));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(localStorage.getItem(WEB_BROWSER_REMINDERS_KEY)).toBe("1");
      expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Browser alerts on" }));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(localStorage.getItem(WEB_BROWSER_REMINDERS_KEY)).toBe("0");
      expect(unregister).toHaveBeenCalledTimes(1);
    });
  });

  describe("TimerSyncWorker", () => {
    it("does not run 2-second wakeups when pending is 0", async () => {
      timerSyncMock.status = { pending: 0, error: null };
      render(<TimerSyncWorker />);

      expect(timerSyncMock.start).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(timerSyncMock.drain).not.toHaveBeenCalled();
    });

    it("pauses 2-second polling when hidden and drains promptly when pending > 0 and visible", async () => {
      timerSyncMock.status = { pending: 1, error: null };
      setVisibility("hidden");
      render(<TimerSyncWorker />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(timerSyncMock.start).not.toHaveBeenCalled();
      expect(timerSyncMock.drain).not.toHaveBeenCalled();

      // Becoming visible starts sync and runs the 2s retry loop while pending > 0
      await act(async () => {
        setVisibility("visible", true);
        await vi.advanceTimersByTimeAsync(4_000);
      });
      expect(timerSyncMock.start).toHaveBeenCalledTimes(1);
      expect(timerSyncMock.drain).toHaveBeenCalledTimes(2);

      // Once pending reaches 0, the 2s retry interval stops completely
      timerSyncMock.status = { pending: 0, error: null };
      act(() => {
        timerSyncMock.emitChange();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(timerSyncMock.drain).toHaveBeenCalledTimes(2);

      // New pending work restarts the 2s loop, and hiding pauses it again
      timerSyncMock.status = { pending: 1, error: null };
      act(() => {
        timerSyncMock.emitChange();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
      expect(timerSyncMock.drain).toHaveBeenCalledTimes(3);

      await act(async () => {
        setVisibility("hidden", true);
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(timerSyncMock.drain).toHaveBeenCalledTimes(3);
    });
  });

  describe("useHeartbeat", () => {
    it("skips POST /api/user/heartbeat while hidden and resumes cleanly on visibility return", async () => {
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      setVisibility("hidden");
      render(<HeartbeatHarness />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(180_000);
      });
      expect(fetchMock).not.toHaveBeenCalled();

      // Becoming visible sends a heartbeat immediately and starts 60s cadence
      await act(async () => {
        setVisibility("visible", true);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith("/api/user/heartbeat", {
        method: "POST",
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Hiding pauses all further heartbeats
      await act(async () => {
        setVisibility("hidden", true);
        await vi.advanceTimersByTimeAsync(180_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("SessionInviteToast", () => {
    it("skips polling /api/invites while hidden and checks cleanly on visibility return", async () => {
      const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      setVisibility("hidden");
      render(<SessionInviteToast />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(fetchMock).not.toHaveBeenCalled();

      await act(async () => {
        setVisibility("visible", true);
        await vi.advanceTimersByTimeAsync(4_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((fetchMock.mock.calls as unknown[][])[0]?.[0]).toBe("/api/invites");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(26_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);

      await act(async () => {
        setVisibility("hidden", true);
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("Sidebar notifications polling", () => {
    it("pauses /api/notifications polling while hidden and resumes when visible", async () => {
      const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      setVisibility("hidden");
      render(<Sidebar isCollapsed={false} setIsCollapsed={vi.fn()} />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(fetchMock).not.toHaveBeenCalled();

      await act(async () => {
        setVisibility("visible", true);
        await vi.advanceTimersByTimeAsync(4_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(26_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);

      await act(async () => {
        setVisibility("hidden", true);
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
