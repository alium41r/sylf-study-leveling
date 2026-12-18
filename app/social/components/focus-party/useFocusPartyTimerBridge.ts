"use client";

import { useCallback, useEffect, useRef } from "react";
import type { FocusTimerBridgeEvent } from "@/app/focus/focus-screen-contract";
import type { FocusTimerState } from "@/lib/focus-party-types";
import { useFocusParty } from "./FocusPartyContext";

export type PartyTimerAction = "start" | "pause" | "resume";

/** Rapid toggles collapse into the last event inside this window. */
const BRIDGE_DEBOUNCE_MS = 250;

/**
 * Pure decision: what should the party ledger do so it matches the solo timer?
 * The party only counts running FOCUS time, so a break, a pause and the end of
 * a session all read as "not running". The member stays in the room (never
 * "leave"). Idempotent: it compares against the member's current party state.
 */
export function decidePartyTimerAction(
  event: FocusTimerBridgeEvent,
  myTimerState: FocusTimerState,
): PartyTimerAction | null {
  const wantRunning = event.type !== "end" && event.phase === "focus" && !event.isPaused;
  if (wantRunning) {
    if (myTimerState === "NOT_STARTED" || myTimerState === "LEFT") return "start";
    if (myTimerState === "PAUSED") return "resume";
    return null;
  }
  return myTimerState === "FOCUSING" ? "pause" : null;
}

/**
 * Returns an `onTimerEvent` handler for FocusScreen that mirrors the solo timer
 * into the party. Fire-and-forget: failures are logged, never thrown. Because
 * FocusScreen emits its restored state once on mount, a reload mid-session
 * re-syncs the party without extra code here.
 */
export function useFocusPartyTimerBridge(): (event: FocusTimerBridgeEvent) => void {
  const { myTimerState, startTimer, pauseTimer, resumeTimer } = useFocusParty({
    subscribeClock: false,
  });
  const stateRef = useRef(myTimerState);
  const actionsRef = useRef({ startTimer, pauseTimer, resumeTimer });
  const pendingRef = useRef<FocusTimerBridgeEvent | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    stateRef.current = myTimerState;
    actionsRef.current = { startTimer, pauseTimer, resumeTimer };
  });

  const flushRef = useRef<() => Promise<void>>(async () => {});
  const flush = useCallback(async () => {
    timerRef.current = null;
    if (inFlightRef.current) {
      // Let the running request settle first; the latest event is re-evaluated after.
      timerRef.current = setTimeout(() => void flushRef.current(), BRIDGE_DEBOUNCE_MS);
      return;
    }
    const event = pendingRef.current;
    pendingRef.current = null;
    if (!event) return;
    const action = decidePartyTimerAction(event, stateRef.current);
    if (!action) return;
    inFlightRef.current = true;
    try {
      const result = await actionsRef.current[`${action}Timer` as const]();
      if (!result.success) console.warn("[focus-party-bridge]", action, result.error);
    } catch (error) {
      console.warn("[focus-party-bridge]", action, error);
    } finally {
      inFlightRef.current = false;
    }
  }, []);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return useCallback(
    (event: FocusTimerBridgeEvent) => {
      pendingRef.current = event;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flushRef.current(), BRIDGE_DEBOUNCE_MS);
    },
    [],
  );
}
