/**
 * Keeps the timer card inside the room it is given. CSS `zoom` multiplies the
 * card's layout size, so a "larger timer" preference (or a short landscape
 * phone) would otherwise push it past the visible viewport.
 */

/** Smallest scale the fit logic will shrink the timer to. */
export const MIN_FIT_SCALE = 0.55;

export interface TimerFitInput {
  /** Scale the user asked for (session-bar size step). */
  requestedScale: number;
  /** Scale already applied by the placement setting (applied inside the shell). */
  placementScale?: number;
  /** Height the timer may occupy, in unscaled CSS px. */
  availableHeight: number;
  /** Height of the dock at scale 1, in CSS px. */
  naturalHeight: number;
}

/** The shell scale to apply: the request, capped so dock height * scales fits. */
export function fitTimerScale({
  requestedScale,
  placementScale = 1,
  availableHeight,
  naturalHeight,
}: TimerFitInput): number {
  const requested = Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 1;
  const placement = Number.isFinite(placementScale) && placementScale > 0 ? placementScale : 1;
  if (!(availableHeight > 0) || !(naturalHeight > 0)) return requested;
  const maxTotal = Math.max(MIN_FIT_SCALE, availableHeight / naturalHeight);
  const maxShell = Math.max(MIN_FIT_SCALE / placement, maxTotal / placement);
  return Math.round(Math.min(requested, maxShell) * 100) / 100;
}
