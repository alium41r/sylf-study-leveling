// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CALM_BUSY_MIN_DWELL_MS,
  CALM_BUSY_SHOW_DELAY_MS,
  createCalmStatusState,
  describeCalmStatus,
  resolveRawCalmKind,
  stepCalmStatus,
} from "@/lib/notes/calm-status";
import { useCalmSaveStatus } from "@/app/notes/hooks/useCalmSaveStatus";

afterEach(() => {
  vi.useRealTimers();
});

describe("calm save/sync status state machine", () => {
  it("never reports error for disconnected Drive or offline state; only genuine local failures trigger error", () => {
    expect(
      resolveRawCalmKind({
        storageMode: "local",
        saveState: "local-durable",
        online: false,
      })
    ).toBe("saved-local");

    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        online: false,
        errorCode: "NETWORK",
      })
    ).toBe("offline");

    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        connectionStatus: "RECONNECT",
        errorCode: "AUTH",
      })
    ).toBe("reconnect");

    expect(
      resolveRawCalmKind({
        storageMode: "local",
        saveState: "failed",
      })
    ).toBe("error");

    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        memoryPending: 1,
      })
    ).toBe("error");
  });

  it("distinguishes synced, saved-local, and active transferring in Google Drive mode", () => {
    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        pending: 0,
        lastSyncedAt: "2026-12-29T00:00:00.000Z",
        transferring: false,
      })
    ).toBe("synced");

    // Silent background poll without transferring stays synced
    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        pending: 0,
        lastSyncedAt: "2026-12-29T00:00:00.000Z",
        transferring: false,
      })
    ).toBe("synced");

    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        pending: 2,
        transferring: true,
      })
    ).toBe("syncing");

    // Local drafts alone still count as synced once verified
    expect(
      resolveRawCalmKind({
        storageMode: "google-drive",
        saveState: "local-durable",
        pending: 1,
        localDrafts: 1,
        verifiedAt: "2026-12-29T00:00:00.000Z",
      })
    ).toBe("synced");
  });

  it("suppresses quick local saves (<1000ms) and enforces 700ms minimum dwell once shown", () => {
    let state = createCalmStatusState("saved-local");

    // Quick save starts at t=100, finishes at t=250 -> never shows "saving"
    let step = stepCalmStatus(state, "saving", 100);
    state = step.state;
    expect(state.displayed).toBe("saved-local");
    expect(step.nextTickInMs).toBe(CALM_BUSY_SHOW_DELAY_MS);

    step = stepCalmStatus(state, "saved-local", 250);
    state = step.state;
    expect(state.displayed).toBe("saved-local");
    expect(step.nextTickInMs).toBeNull();

    // Sustained save starts at t=1000 -> crosses 1000ms threshold at t=2000 -> shows "saving"
    state = stepCalmStatus(state, "saving", 1000).state;
    expect(state.displayed).toBe("saved-local");

    state = stepCalmStatus(state, "saving", 1999).state;
    expect(state.displayed).toBe("saved-local");

    state = stepCalmStatus(state, "saving", 2000).state;
    expect(state.displayed).toBe("saving");

    // Finishes at t=2100 -> must dwell for remaining 600ms (total 700ms dwell)
    step = stepCalmStatus(state, "saved-local", 2100);
    state = step.state;
    expect(state.displayed).toBe("saving");
    expect(step.nextTickInMs).toBe(CALM_BUSY_MIN_DWELL_MS - 100);

    // At t=2700 -> dwell complete -> settles back to "saved-local"
    step = stepCalmStatus(state, "saved-local", 2700);
    state = step.state;
    expect(state.displayed).toBe("saved-local");
    expect(step.nextTickInMs).toBeNull();
  });

  it("surfaces genuine local errors immediately even during delay or dwell", () => {
    let state = createCalmStatusState("saved-local");
    state = stepCalmStatus(state, "saving", 1000).state;
    state = stepCalmStatus(state, "saving", 2000).state;
    expect(state.displayed).toBe("saving");

    const errStep = stepCalmStatus(state, "error", 2050);
    expect(errStep.state.displayed).toBe("error");
    expect(errStep.nextTickInMs).toBeNull();
  });

  it("includes the Google Drive account email in user-facing detail strings", () => {
    expect(describeCalmStatus("synced", "student@gmail.com").detail).toContain(
      "student@gmail.com"
    );
    expect(
      describeCalmStatus("reconnect", "student@gmail.com").detail
    ).toContain("student@gmail.com");
    expect(describeCalmStatus("reconnect").tone).toBe("warning");
    expect(describeCalmStatus("offline").tone).toBe("saved");
    expect(describeCalmStatus("error").tone).toBe("error");
  });

  it("useCalmSaveStatus hook obeys 1000ms delay and 700ms dwell without flickering", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      (props: { saveState: "ready" | "saving" | "local-durable" | "failed" }) =>
        useCalmSaveStatus({
          storageMode: "local",
          saveState: props.saveState,
        }),
      { initialProps: { saveState: "local-durable" } }
    );

    expect(result.current.kind).toBe("saved-local");

    // Fast edit (300ms): never flickers to "saving"
    rerender({ saveState: "saving" });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.kind).toBe("saved-local");
    rerender({ saveState: "local-durable" });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(result.current.kind).toBe("saved-local");

    // Slow save (>1000ms): shows "saving" at 1000ms and dwells 700ms after finishing
    rerender({ saveState: "saving" });
    act(() => {
      vi.advanceTimersByTime(1050);
    });
    expect(result.current.kind).toBe("saving");

    rerender({ saveState: "local-durable" });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.kind).toBe("saving");

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.kind).toBe("saved-local");

    // Local failure appears immediately
    rerender({ saveState: "failed" });
    expect(result.current.kind).toBe("error");
  });
});
