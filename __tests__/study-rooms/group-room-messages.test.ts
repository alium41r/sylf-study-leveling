import { describe, expect, it } from "vitest";
import { groupRoomMessages } from "@/app/social/components/study-room/groupRoomMessages";
import type { StudyRoomMessageView } from "@/lib/study-rooms/contracts";

const BASE = Date.parse("2026-01-01T10:00:00Z");

function msg(id: number, senderId: number, minutes: number): StudyRoomMessageView {
  return {
    id,
    partyId: 1,
    senderId,
    content: `m${id}`,
    createdAt: new Date(BASE + minutes * 60_000).toISOString(),
    sender: { id: senderId, username: `u${senderId}`, name: null, avatarUrl: null },
  };
}

describe("groupRoomMessages", () => {
  it("returns no runs for no messages", () => {
    expect(groupRoomMessages([])).toEqual([]);
  });

  it("puts a single message in one run", () => {
    const runs = groupRoomMessages([msg(1, 1, 0)]);
    expect(runs).toHaveLength(1);
    expect(runs[0].messages).toHaveLength(1);
    expect(runs[0].key).toBe(1);
  });

  it("merges consecutive messages from one sender", () => {
    const runs = groupRoomMessages([msg(1, 1, 0), msg(2, 1, 1), msg(3, 1, 2)]);
    expect(runs).toHaveLength(1);
    expect(runs[0].messages.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it("starts a new run when the sender changes", () => {
    const runs = groupRoomMessages([msg(1, 1, 0), msg(2, 2, 1)]);
    expect(runs.map((r) => r.senderId)).toEqual([1, 2]);
  });

  it("starts a new run after a gap over 5 minutes, but not at exactly 5", () => {
    expect(groupRoomMessages([msg(1, 1, 0), msg(2, 1, 5)])).toHaveLength(1);
    expect(groupRoomMessages([msg(1, 1, 0), msg(2, 1, 6)])).toHaveLength(2);
  });

  it("splits interleaved senders into separate runs", () => {
    const runs = groupRoomMessages([msg(1, 1, 0), msg(2, 2, 1), msg(3, 1, 2), msg(4, 1, 3)]);
    expect(runs.map((r) => r.messages.length)).toEqual([1, 1, 2]);
  });
});
