import { describe, expect, it } from "vitest";
import { decidePartyTimerAction } from "@/app/social/components/focus-party/useFocusPartyTimerBridge";
import type { FocusTimerBridgeEvent } from "@/app/focus/focus-screen-contract";

const ev = (over: Partial<FocusTimerBridgeEvent>): FocusTimerBridgeEvent => ({
  type: "start",
  phase: "focus",
  isPaused: false,
  focusSeconds: 0,
  ...over,
});

describe("decidePartyTimerAction", () => {
  it("starts the party timer when focus begins", () => {
    expect(decidePartyTimerAction(ev({}), "NOT_STARTED")).toBe("start");
    expect(decidePartyTimerAction(ev({}), "LEFT")).toBe("start");
  });
  it("resumes a paused party timer", () => {
    expect(decidePartyTimerAction(ev({ type: "resume" }), "PAUSED")).toBe("resume");
  });
  it("is idempotent while already focusing", () => {
    expect(decidePartyTimerAction(ev({ type: "resume" }), "FOCUSING")).toBeNull();
  });
  it("pauses on pause, break phase and end, but never when not focusing", () => {
    expect(decidePartyTimerAction(ev({ type: "pause", isPaused: true }), "FOCUSING")).toBe("pause");
    expect(decidePartyTimerAction(ev({ type: "phase", phase: "break" }), "FOCUSING")).toBe("pause");
    expect(decidePartyTimerAction(ev({ type: "end", isPaused: true }), "FOCUSING")).toBe("pause");
    expect(decidePartyTimerAction(ev({ type: "pause", isPaused: true }), "PAUSED")).toBeNull();
    expect(decidePartyTimerAction(ev({ type: "end" }), "NOT_STARTED")).toBeNull();
  });
  it("resumes after a break returns to focus", () => {
    expect(decidePartyTimerAction(ev({ type: "phase" }), "PAUSED")).toBe("resume");
  });
  it("a restored paused session does not start the party timer", () => {
    expect(decidePartyTimerAction(ev({ type: "start", isPaused: true }), "NOT_STARTED")).toBeNull();
  });
});
