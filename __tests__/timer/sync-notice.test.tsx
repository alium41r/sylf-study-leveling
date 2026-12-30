import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ ownerId: 7 as number | undefined, refreshStats: vi.fn(), start: vi.fn(), stop: vi.fn(), wake: vi.fn(), drain: vi.fn(),
  status: { pending: 1, error: "Your session is saved on this device. Sync will retry automatically." as string | null, errorCode: undefined as string | null | undefined }, changed: (() => {}) as () => void }));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: mock.ownerId ? { id: mock.ownerId } : null, refreshStats: mock.refreshStats }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/timer" }));
vi.mock("@/lib/timer-sync", () => ({ getTimerSync: () => ({ ...mock, status: () => mock.status, subscribe: (callback: () => void) => { mock.changed = callback; return vi.fn(); }, onAccepted: () => vi.fn() }) }));
import TimerSyncWorker from "@/app/components/TimerSyncWorker";
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); sessionStorage.clear(); mock.ownerId = 7; mock.status = { pending: 1, error: "Your session is saved on this device. Sync will retry automatically.", errorCode: undefined }; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
function failure() { act(() => mock.changed()); }
it("automatically dismisses one error episode without stopping background retries or resetting its timeout", async () => {
  render(<TimerSyncWorker />); failure(); expect(screen.getByRole("status")).toHaveTextContent("update your account automatically");
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); }); failure();
  await act(async () => { await vi.advanceTimersByTimeAsync(2001); }); expect(screen.queryByRole("status")).toBeNull();
  failure(); expect(screen.queryByRole("status")).toBeNull(); expect(mock.drain).toHaveBeenCalledTimes(3); expect(mock.stop).not.toHaveBeenCalled();
});
it("supports dismissal and retry without deleting the saved update", () => {
  render(<TimerSyncWorker />); failure(); fireEvent.click(screen.getByText("Try again")); expect(mock.wake).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText("Dismiss session notification")); failure(); expect(screen.queryByRole("status")).toBeNull(); expect(mock.status.pending).toBe(1); expect(mock.stop).not.toHaveBeenCalled();
});
it("does not re-show a dismissed notice after remounting the worker", () => {
  const first = render(<TimerSyncWorker />); failure();
  fireEvent.click(screen.getByLabelText("Dismiss session notification"));
  first.unmount();
  render(<TimerSyncWorker />); failure();
  expect(screen.queryByRole("status")).toBeNull();
});
it("clears immediately when accepted and shows a later distinct failure episode", () => {
  render(<TimerSyncWorker />); failure(); mock.status = { pending: 0, error: mock.status.error, errorCode: undefined }; failure(); expect(screen.queryByRole("status")).toBeNull();
  mock.status = { pending: 1, error: null, errorCode: undefined }; failure(); mock.status.error = "Sign in to sync your saved timer sessions."; failure();
  expect(screen.getByRole("status")).toHaveTextContent("Sign in"); expect(mock.refreshStats).toHaveBeenCalledOnce();
});
it("does not show a stale previous account's notice", () => {
  const { rerender } = render(<TimerSyncWorker />); failure(); mock.ownerId = 8; rerender(<TimerSyncWorker />); expect(screen.queryByRole("status")).toBeNull();
});
it("keeps PROTECTED_EXECUTION conflict notices visible with a one-click End previous timer & save recovery action", async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true, endedCount: 1 }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  mock.status = {
    pending: 1,
    error: "Resume or end the existing timer before starting another subject.",
    errorCode: "PROTECTED_EXECUTION",
  };
  render(<TimerSyncWorker />);
  failure();
  // Conflict banner must NOT auto-dismiss after 6 seconds.
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(screen.getByRole("status")).toHaveTextContent("existing timer");
  const resolveBtn = screen.getByRole("button", { name: "End previous timer & save" });
  await act(async () => { fireEvent.click(resolveBtn); });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/sessions/end",
    expect.objectContaining({ method: "POST" })
  );
  expect(mock.wake).toHaveBeenCalled();
});
