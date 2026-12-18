import type { Rect } from "@/lib/workspace/canvas";
import type { DockZone } from "@/lib/workspace/windows";

export interface DropZoneHit { target: string; zone: DockZone; preview: Rect }

/** Which tile a point is over, and which part: the middle third swaps, otherwise the nearest edge docks. Port of native dropZone. */
export function dropZone(panes: Record<string, Rect>, movingId: string, clientX: number, clientY: number): DropZoneHit | null {
  const hit = Object.entries(panes).find(([id, t]) => id !== movingId && clientX >= t.x && clientX < t.x + t.width && clientY >= t.y && clientY < t.y + t.height);
  if (!hit) return null;
  const [target, t] = hit;
  const fx = (clientX - t.x) / t.width, fy = (clientY - t.y) / t.height;
  if (fx > 1 / 3 && fx < 2 / 3 && fy > 1 / 3 && fy < 2 / 3) return { target, zone: "center", preview: t };
  const edges: [DockZone, number][] = [["left", fx], ["right", 1 - fx], ["top", fy], ["bottom", 1 - fy]];
  const zone = edges.sort((a, b) => a[1] - b[1])[0][0];
  const preview = zone === "left" ? { ...t, width: t.width / 2 } : zone === "right" ? { ...t, x: t.x + t.width / 2, width: t.width / 2 } : zone === "top" ? { ...t, height: t.height / 2 } : { ...t, y: t.y + t.height / 2, height: t.height / 2 };
  return { target, zone, preview };
}
