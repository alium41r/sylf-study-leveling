import type { StudyRoomMessageSender, StudyRoomMessageView } from "@/lib/study-rooms/contracts";

/** A new run starts after this much silence, even from the same sender. */
export const ROOM_RUN_GAP_MS = 5 * 60 * 1000;

export interface RoomMessageRun {
  /** First message id; stable React key. */
  key: number;
  senderId: number;
  sender: StudyRoomMessageSender;
  messages: StudyRoomMessageView[];
}

/**
 * Groups chronologically ordered messages into runs of consecutive messages
 * from one sender. Only the first message of a run shows avatar and name.
 */
export function groupRoomMessages(
  messages: readonly StudyRoomMessageView[],
  gapMs: number = ROOM_RUN_GAP_MS,
): RoomMessageRun[] {
  const runs: RoomMessageRun[] = [];
  let lastTime = 0;
  for (const message of messages) {
    const time = Date.parse(message.createdAt);
    const current = runs[runs.length - 1];
    const sameSender = current !== undefined && current.senderId === message.senderId;
    const withinGap = Number.isFinite(time) && Number.isFinite(lastTime) && time - lastTime <= gapMs;
    if (current && sameSender && withinGap) {
      current.messages.push(message);
    } else {
      runs.push({ key: message.id, senderId: message.senderId, sender: message.sender, messages: [message] });
    }
    lastTime = time;
  }
  return runs;
}
