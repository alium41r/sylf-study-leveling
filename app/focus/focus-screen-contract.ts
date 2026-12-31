/**
 * Optional props that let the normal Focus page run inside a study room.
 *
 * With no props FocusScreen behaves exactly as it does on /focus. The study
 * room screen (/focus-party/[id]/focus) renders it as page 1 with
 * `variant="room"` and `embedded`, layers the room's social pieces on top via
 * `roomOverlay`, and mirrors the solo timer into the party through
 * `onTimerEvent` (the party ledger is display-only; rewards still come from the
 * solo StudySession, so nothing is counted twice).
 */
import type { ReactNode } from "react";
import type { FocusTimerLayoutProps } from "./components/FocusTimerLayoutProps";

export type FocusTimerBridgeEventType = "start" | "pause" | "resume" | "phase" | "end";

export interface FocusTimerBridgeEvent {
  type: FocusTimerBridgeEventType;
  /** Current phase after the event. */
  phase: "focus" | "break";
  isPaused: boolean;
  /** Focus seconds of the current session at the moment of the event. */
  focusSeconds: number;
}

export interface FocusScreenProps {
  /** "room" adapts copy/redirects for a study room. Default "solo". */
  variant?: "solo" | "room";
  /**
   * Fill the parent container (height: 100%) instead of the viewport, and skip
   * viewport-level side effects: auto-fullscreen and the /timer prefetch.
   */
  embedded?: boolean;
  /** Rendered above the timer and below tool windows (room chat, avatars, room bar). */
  roomOverlay?: ReactNode;
  /** Called on every timer transition so a room can mirror it. Must not throw. */
  onTimerEvent?: (event: FocusTimerBridgeEvent) => void;
  /**
   * Where to go after a session ends. Undefined keeps the default ("/timer");
   * null stays on the page (the room) and just resets to the ready state.
   */
  endRedirect?: string | null;
  /*
   * The study hologram at a desk in Sylf World (app/world/components/desk). All absent = the behaviour above.
   */
  /** What is being studied, used instead of the address's search params. */
  target?: { subjectId: string | null; subjectName: string; questId: string | null };
  /**
   * Draws the timer instead of the Focus layout, inside FocusClockProvider and the tools provider. The host owns the
   * scene around it, so no backdrop picker, eye-comfort dimming, desk companion or separate error banner is added.
   */
  renderTimer?: (props: FocusTimerLayoutProps) => ReactNode;
  /** Draws the "Session ended" screen instead of the Focus one. */
  renderEnded?: (leave: () => void) => ReactNode;
  /** Called when a session is over (here or on another device) instead of redirecting or resetting. */
  onEnded?: () => void;
  /**
   * The screen puts a synchronous "pause if running" here, and also pauses itself when it unmounts.
   * Closing or hiding the page does not unmount it, so that time still counts.
   */
  pauseHandleRef?: { current: (() => void) | null };
}
