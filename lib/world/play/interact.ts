/** Which nearby thing the prompt is about. */
import type { Interactable, Vec3 } from "../contracts";

/** The thing already offered is held onto a little longer and a little harder, so the prompt never flickers. */
const KEEP_REACH = 1.15;
const KEEP_BONUS = 0.4;
/** How much looking away from a thing counts against it: among close seats, the one in front should win. */
const FACING = 0.7;

export function pickInteractable(list: readonly Interactable[], at: Vec3, yaw: number, currentId: string | null): Interactable | null {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let best: Interactable | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const dx = item.x - at.x;
    const dz = item.z - at.z;
    const distance = Math.hypot(dx, dz);
    const current = item.id === currentId;
    if (distance > item.radius * (current ? KEEP_REACH : 1) || Math.abs(item.y - at.y) > 2.5) continue;
    const facing = distance > 0.3 ? (dx * fx + dz * fz) / distance : 1;
    const score = distance / item.radius + (1 - facing) * FACING - (current ? KEEP_BONUS : 0);
    if (score < bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}
