import { describe, expect, it } from "vitest";
import { advanceCursor, maxRealId, mergeRoomMessages } from "@/app/social/components/study-room/roomMessageMerge";
import type { StudyRoomMessageView } from "@/lib/study-rooms/contracts";

function msg(id: number, senderId = 1, content = "ok"): StudyRoomMessageView {
  return {
    id,
    partyId: 1,
    senderId,
    content,
    createdAt: "2026-01-01T00:00:00.000Z",
    sender: { id: senderId, username: `u${senderId}`, name: null, avatarUrl: null },
  };
}

describe("advanceCursor", () => {
  it("only moves forward from fetched pages", () => {
    expect(advanceCursor(10, [msg(11), msg(12)])).toBe(12);
    expect(advanceCursor(10, [])).toBe(10);
    expect(advanceCursor(10, [msg(5)])).toBe(10);
  });
  it("merge-only rows do not move the cursor", () => {
    const cursor = 10;
    mergeRoomMessages([msg(10)], [msg(12)]);
    expect(cursor).toBe(10);
    expect(maxRealId([msg(10), msg(12)])).toBe(12);
  });
});

describe("mergeRoomMessages", () => {
  it("two identical pending messages are reconciled one at a time", () => {
    const pending = [msg(-1, 2), msg(-2, 2)];
    const afterFirst = mergeRoomMessages(pending, [msg(20, 2)]);
    expect(afterFirst.map((m) => m.id)).toEqual([20, -2]);
    // The send response for the same row must not consume the second pending row.
    const afterResponse = mergeRoomMessages(afterFirst, [msg(20, 2)]);
    expect(afterResponse.map((m) => m.id)).toEqual([20, -2]);
    const afterSecond = mergeRoomMessages(afterResponse, [msg(21, 2)]);
    expect(afterSecond.map((m) => m.id)).toEqual([20, 21]);
  });
  it("keeps other senders' pending rows and sorts real rows by id", () => {
    const merged = mergeRoomMessages([msg(5), msg(-1, 2, "hi")], [msg(3)]);
    expect(merged.map((m) => m.id)).toEqual([3, 5, -1]);
  });
});

import { mergeFullMessages } from "@/lib/social-rooms/server-client";
import type { ServerMessage } from "@/lib/social-rooms/types";

function sm(id: string, createdAt = Number(id) || 1_000_000): ServerMessage {
  return {
    id,
    channelId: "c",
    authorId: 1,
    authorName: "A",
    authorUsername: "a",
    authorAvatarUrl: null,
    content: id,
    createdAt,
  } as ServerMessage;
}

describe("mergeFullMessages", () => {
  it("keeps confirmed rows newer than the response and optimistic rows", () => {
    const merged = mergeFullMessages([sm("5"), sm("6"), sm("7"), sm("tmp-x", 9_999_999)], [sm("5"), sm("6")]);
    expect(merged.map((m) => m.id)).toEqual(["5", "6", "7", "tmp-x"]);
  });
  it("drops in-window rows the server no longer returns (deleted)", () => {
    const merged = mergeFullMessages([sm("4"), sm("5"), sm("6")], [sm("4"), sm("6")]);
    expect(merged.map((m) => m.id)).toEqual(["4", "6"]);
  });
  it("never wipes the list on an empty response", () => {
    expect(mergeFullMessages([sm("5")], []).map((m) => m.id)).toEqual(["5"]);
  });
});
