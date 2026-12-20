"use client";

import { useCallback, useRef } from "react";
import type { FocusTimerBridgeEvent } from "@/app/focus/focus-screen-contract";
import { useFocusParty } from "../focus-party/FocusPartyContext";

/**
 * Ending the session inside a study room leaves the room. FocusScreen settles the solo session, emits `end`, then
 * navigates to its `endRedirect` (the room's origin, see StudyRoomScreen); this leaves the party as that happens, so the
 * person stops showing in the room. Every event still reaches the party timer bridge first.
 *
 * Only the tab that ended the session emits `end` (mirror tabs do not), so another tab of the same user is not pulled out.
 */
export function useLeaveRoomOnEnd(
  onTimerEvent: (event: FocusTimerBridgeEvent) => void
): (event: FocusTimerBridgeEvent) => void {
  const { party, partySummary, leaveParty } = useFocusParty({ subscribeClock: false });
  const leavingRef = useRef(false);
  const partyId = party?.party?.id ?? partySummary?.id ?? null;

  return useCallback(
    (event: FocusTimerBridgeEvent) => {
      onTimerEvent(event);
      if (event.type !== "end" || leavingRef.current) return;
      leavingRef.current = true;
      void (async () => {
        const attempt = async (): Promise<{ success: boolean }> => {
          // Call keepalive leave directly when partyId is known so queued/debounced
          // pauseTimer() requests never block leaving the room on session end.
          if (partyId != null && typeof fetch === "function") {
            try {
              const res = await fetch(`/api/focus-party/${partyId}/leave`, {
                method: "POST",
                keepalive: true,
                credentials: "include",
              });
              if (res.ok || res.status === 403 || res.status === 404) {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("focus-party-state-changed"));
                }
                return { success: true };
              }
              return { success: false };
            } catch {
              return { success: false };
            }
          }
          const result = await leaveParty().catch(() => ({ success: false as const }));
          if (result.success && typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("focus-party-state-changed"));
          }
          return result;
        };
        // One retry: a stale membership would keep showing this person in the room as idle.
        if ((await attempt()).success) return;
        if (!(await attempt()).success) console.warn("[study-room] could not leave the room after ending the session");
      })();
    },
    [onTimerEvent, partyId, leaveParty]
  );
}
