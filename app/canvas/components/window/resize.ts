// Pure resize math for a free window's eight handles. Mirrors native's WorkspaceWindow resize handles: the dragged edge moves,
// the opposite edge stays put, and the size stays inside the tool's min/max and inside the world.
import { WORLD, clamp, type Rect, type Size } from "@/lib/workspace/canvas";

export type ResizeHandle = "n" | "s" | "w" | "e" | "nw" | "ne" | "sw" | "se";
export const RESIZE_HANDLES: readonly ResizeHandle[] = ["n", "s", "w", "e", "nw", "ne", "sw", "se"];
/** Handle thickness in CSS px (mouse / pen). */
export const HANDLE_SIZE = 14;
/** Handle thickness for a touch pointer. */
export const HANDLE_SIZE_TOUCH = 28;

export const CURSORS: Record<ResizeHandle, string> = { n: "ns-resize", s: "ns-resize", w: "ew-resize", e: "ew-resize", nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize" };

/** One axis: `dir` -1 moves the low edge, +1 the high edge. Returns the new origin and length. */
function axis(origin: number, length: number, delta: number, dir: -1 | 1, min: number, max: number, world: number) {
  if (dir === 1) {
    const next = clamp(length + delta, min, Math.max(min, Math.min(max, world - origin)));
    return { origin, length: next };
  }
  const next = clamp(length - delta, min, Math.max(min, Math.min(max, origin + length)));
  return { origin: origin + length - next, length: next };
}

/** `dx`/`dy` are in world units (screen delta already divided by zoom). */
export function resizeRect(start: Rect, handle: ResizeHandle, dx: number, dy: number, min: Size, max: Size, world: Size = WORLD): Rect {
  let { x, y, width, height } = start;
  if (handle.includes("e")) ({ origin: x, length: width } = axis(start.x, start.width, dx, 1, min.width, max.width, world.width));
  if (handle.includes("w")) ({ origin: x, length: width } = axis(start.x, start.width, dx, -1, min.width, max.width, world.width));
  if (handle.includes("s")) ({ origin: y, length: height } = axis(start.y, start.height, dy, 1, min.height, max.height, world.height));
  if (handle.includes("n")) ({ origin: y, length: height } = axis(start.y, start.height, dy, -1, min.height, max.height, world.height));
  return { x, y, width, height };
}
