import type { StudyRoomMessageView } from "@/lib/study-rooms/contracts";

/**
 * Merge by id (dedupe), oldest first. Optimistic rows have negative ids.
 * A genuinely new real message from a sender swaps that sender's OLDEST pending
 * optimistic row with identical content; messages already known (e.g. the send
 * response for a row realtime delivered first) never consume another pending row.
 */
export function mergeRoomMessages(
  current: StudyRoomMessageView[],
  incoming: StudyRoomMessageView[],
  options: { reconcileOptimistic?: boolean } = {},
): StudyRoomMessageView[] {
  if (incoming.length === 0) return current;
  const reconcile = options.reconcileOptimistic !== false;
  const byId = new Map<number, StudyRoomMessageView>();
  for (const m of current) byId.set(m.id, m);
  for (const m of incoming) {
    const isNew = !byId.has(m.id);
    byId.set(m.id, m);
    if (reconcile && m.id > 0 && isNew) {
      let oldest: StudyRoomMessageView | null = null;
      for (const existing of byId.values()) {
        if (
          existing.id < 0 &&
          existing.senderId === m.senderId &&
          existing.content === m.content &&
          (oldest === null || existing.id > oldest.id)
        ) {
          oldest = existing; // temp ids count down, so the largest (closest to 0) is the oldest
        }
      }
      if (oldest) byId.delete(oldest.id);
    }
  }
  const merged = Array.from(byId.values());
  const real = merged.filter((m) => m.id > 0).sort((a, b) => a.id - b.id);
  const pending = merged.filter((m) => m.id < 0).sort((a, b) => b.id - a.id);
  return [...real, ...pending];
}

/** Polling cursor: only a fetched page may move it, and only forward. */
export function advanceCursor(cursor: number, fetchedPage: readonly { id: number }[]): number {
  let next = cursor;
  for (const m of fetchedPage) if (m.id > next) next = m.id;
  return next;
}

export function maxRealId(messages: readonly { id: number }[]): number {
  return messages.reduce((max, m) => (m.id > max ? m.id : max), 0);
}
