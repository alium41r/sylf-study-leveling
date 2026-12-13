import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  refreshStats: vi.fn(),
  accepted: (() => {}) as () => void,
  invalidateClientCache: vi.fn(),
  invalidateClientKeys: vi.fn(),
}));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 7 }, refreshStats: mock.refreshStats }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/focus" }));
vi.mock("@/lib/client-data-cache", () => ({ invalidateClientCache: mock.invalidateClientCache, invalidateClientKeys: mock.invalidateClientKeys }));
vi.mock("@/lib/timer-sync", () => ({
  getTimerSync: () => ({
    start: vi.fn(), stop: vi.fn(), wake: vi.fn(), drain: vi.fn(),
    status: () => ({ pending: 0, error: null }),
    subscribe: () => vi.fn(),
    onAccepted: (callback: () => void) => { mock.accepted = callback; return vi.fn(); },
  }),
}));
import TimerSyncWorker from "@/app/components/TimerSyncWorker";

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("drops the cached dashboard bootstrap when a session is accepted, so today's study time is not replayed stale", async () => {
  render(<TimerSyncWorker />);
  act(() => mock.accepted());
  expect(mock.invalidateClientCache).toHaveBeenCalledWith("/api/user/stats");
  expect(mock.invalidateClientKeys).toHaveBeenCalledWith(["/api/dashboard/bootstrap", "dashboard_bootstrap:7"]);
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(mock.refreshStats).toHaveBeenCalledOnce();
});
