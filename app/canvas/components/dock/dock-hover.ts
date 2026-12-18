// Ported from native/apps/sylf/src/spaces/workspace/dock-hover.ts (+ the magnify maths in CommandCenter.tsx).
// Lets what sits beside the Command Center keep it as it is while the pointer is there. Moving from the tools to Sylvie's ask bar
// would otherwise shrink the tools and slide the ask bar out from under the pointer; arriving at the ask bar from the canvas must
// not grow them either, for the same reason. One Command Center is on screen at a time, so one set of handlers is enough.
interface DockHover { hold(): void; release(): void }

let current: DockHover | null = null;

export function registerDockHover(handlers: DockHover) {
  current = handlers;
  return () => { if (current === handlers) current = null; };
}

export const holdDock = () => current?.hold();
export const releaseDock = () => current?.release();

/** How small the Command Center rests while no pointer is over it: about the height of Sylvie's ask bar beside it. */
export const DOCK_REST_SCALE = 0.66;
/** Long enough to cross from the tools to a menu, or from one end of the dock to the other, without it shrinking on the way. */
export const SHRINK_AFTER_MS = 420;
/** A press that moves farther than this is a drag out of the dock, not a click. */
export const DRAG_THRESHOLD = 6;
/** How far a slot reaches for the pointer, and how much it grows at the pointer. */
export const SLOT_REACH = 76;
export const SLOT_GROWTH = 0.2;

/** The dock's drawn scale: resting small, full while the pointer is near, a menu is open, or magnify is off. */
export const dockScale = (enabled: boolean, grown: boolean) => (!enabled || grown ? 1 : DOCK_REST_SCALE);

/**
 * Only the drawing scales; margins that shrink with it make the room the dock takes in its shelf follow, so whatever sits beside it
 * moves along instead of being covered, and a click always lands on what is drawn.
 */
export function dockFrame(size: { width: number; height: number }, scale: number) {
  const lostX = size.width * (1 - scale);
  const lostY = size.height * (1 - scale);
  return { marginRight: -lostX, marginBottom: -lostY, translateX: -lostX / 2, translateY: -lostY / 2, scale };
}

/** Smooth falloff (0..1) of a slot's lift by its distance from the pointer: 1 under it, 0 at SLOT_REACH and beyond. */
export function slotLift(distance: number, reach = SLOT_REACH) {
  const d = Math.abs(distance);
  if (!Number.isFinite(d) || d >= reach) return 0;
  return (1 + Math.cos((Math.PI * d) / reach)) / 2;
}

export type Lift = "up" | "right" | "left";

/**
 * Whether a press that moved (dx, dy) is lifting a tool out of the dock. Mouse and pen: any movement past the threshold. Touch: only
 * toward the canvas and clearly more than along the row, so a swipe along the row still scrolls it.
 */
export function dragIntent(dx: number, dy: number, lift: Lift, pointerType: string, threshold = DRAG_THRESHOLD) {
  if (Math.hypot(dx, dy) <= threshold) return false;
  if (pointerType !== "touch") return true;
  const toward = lift === "up" ? -dy : lift === "right" ? dx : -dx;
  const along = lift === "up" ? Math.abs(dx) : Math.abs(dy);
  return toward > threshold && toward > along;
}
