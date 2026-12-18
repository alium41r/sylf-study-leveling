import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { FocusTimerBridgeEvent } from "@/app/focus/focus-screen-contract";

const leaveParty = vi.fn();

vi.mock("@/app/social/components/focus-party/FocusPartyContext", () => ({
  useFocusParty: () => ({ leaveParty }),
}));

import { useLeaveRoomOnEnd } from "@/app/social/components/study-room/useLeaveRoomOnEnd";
import { roomOriginHref } from "@/app/social/components/study-room/roomOrigin";

const event = (type: FocusTimerBridgeEvent["type"]): FocusTimerBridgeEvent => ({
  type,
  phase: "focus",
  isPaused: false,
  focusSeconds: 120,
});

describe("useLeaveRoomOnEnd", () => {
  beforeEach(() => {
    leaveParty.mockReset();
  });

  it("leaves the room when the session ends", async () => {
    leaveParty.mockResolvedValue({ success: true });
    const bridge = vi.fn();
    const { result } = renderHook(() => useLeaveRoomOnEnd(bridge));
    act(() => result.current(event("end")));
    expect(bridge).toHaveBeenCalledWith(expect.objectContaining({ type: "end" }));
    await waitFor(() => expect(leaveParty).toHaveBeenCalledTimes(1));
  });

  it("does not leave on start, pause, resume or phase changes", () => {
    const bridge = vi.fn();
    const { result } = renderHook(() => useLeaveRoomOnEnd(bridge));
    act(() => {
      for (const type of ["start", "pause", "resume", "phase"] as const) result.current(event(type));
    });
    expect(bridge).toHaveBeenCalledTimes(4);
    expect(leaveParty).not.toHaveBeenCalled();
  });

  it("retries a failed leave once", async () => {
    leaveParty.mockResolvedValueOnce({ success: false, error: "x" }).mockResolvedValueOnce({ success: true });
    const { result } = renderHook(() => useLeaveRoomOnEnd(vi.fn()));
    act(() => result.current(event("end")));
    await waitFor(() => expect(leaveParty).toHaveBeenCalledTimes(2));
  });

  it("leaves only once if end arrives twice", async () => {
    leaveParty.mockResolvedValue({ success: true });
    const { result } = renderHook(() => useLeaveRoomOnEnd(vi.fn()));
    act(() => {
      result.current(event("end"));
      result.current(event("end"));
    });
    await waitFor(() => expect(leaveParty).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(leaveParty).toHaveBeenCalledTimes(1);
  });
});

// StudyRoomScreen passes this as FocusScreen's endRedirect, so End returns to where the room belongs.
describe("room end destination", () => {
  it("goes back to the DM, group, server channel or Focus Room tab", () => {
    expect(roomOriginHref({ kind: "DM", conversationId: 42 })).toBe("/social?chat=42");
    expect(roomOriginHref({ kind: "GROUP", conversationId: 5 })).toBe("/social?chat=5");
    expect(roomOriginHref({ kind: "SERVER", serverId: "srv-1", channelId: "ch-2" })).toBe("/social?server=srv-1&channel=ch-2");
    expect(roomOriginHref({ kind: "PRIVATE" })).toBe("/social?tab=party");
    expect(roomOriginHref(null)).toBe("/social?tab=party");
  });
});
