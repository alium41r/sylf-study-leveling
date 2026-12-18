import { describe, expect, it } from "vitest";
import type { FocusPartyMemberView, MemberTimerView } from "@/lib/focus-party-types";
import { rankRoomMembers, sessionTimerViews } from "@/app/social/components/study-room/rankRoomMembers";

const NOW = Date.parse("2026-01-01T12:00:00.000Z");

function member(userId: number, joinedAt = "2026-01-01T10:00:00.000Z"): FocusPartyMemberView {
  return {
    userId,
    username: `u${userId}`,
    name: `User ${userId}`,
    hunterRank: "E",
    avatarUrl: null,
    characterConfig: null,
    joinedAt,
    isLeader: false,
  };
}

function timer(
  userId: number,
  timerState: MemberTimerView["timerState"],
  accumulatedSeconds: number,
  currentStartedAt: string | null = null
): MemberTimerView {
  return { userId, timerState, accumulatedSeconds, currentStartedAt, liveSeconds: accumulatedSeconds, isFocusing: timerState === "FOCUSING" };
}

describe("rankRoomMembers", () => {
  it("orders by seconds desc with sequential ranks", () => {
    const res = rankRoomMembers(
      [member(1), member(2), member(3)],
      { 1: timer(1, "PAUSED", 600), 2: timer(2, "PAUSED", 3600), 3: timer(3, "PAUSED", 1200) },
      NOW,
      1
    );
    expect(res.map((r) => r.member.userId)).toEqual([2, 3, 1]);
    expect(res.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(res.find((r) => r.member.userId === 1)?.isCurrentUser).toBe(true);
  });

  it("adds live seconds for focusing members", () => {
    const started = new Date(NOW - 90_000).toISOString();
    const [first] = rankRoomMembers([member(1)], { 1: timer(1, "FOCUSING", 100, started) }, NOW, 1);
    expect(first.seconds).toBe(190);
    expect(first.state).toBe("focusing");
  });

  it("breaks ties by state, join time, then id", () => {
    const res = rankRoomMembers(
      [member(5, "2026-01-01T09:00:00.000Z"), member(4), member(3), member(2, "2026-01-01T09:00:00.000Z"), member(1)],
      {
        1: timer(1, "NOT_STARTED", 0),
        2: timer(2, "PAUSED", 120),
        3: timer(3, "FOCUSING", 120, new Date(NOW).toISOString()),
        4: timer(4, "PAUSED", 120),
        5: timer(5, "PAUSED", 120),
      },
      NOW,
      null
    );
    // focusing first; paused by joinedAt (2 and 5 earlier, id order), then 4; idle 0s last
    expect(res.map((r) => r.member.userId)).toEqual([3, 2, 5, 4, 1]);
  });

  it("does not reshuffle within the same minute", () => {
    const members = [member(1), member(2)];
    const views = { 1: timer(1, "PAUSED", 130), 2: timer(2, "PAUSED", 150) };
    // both in minute 2 → tie → join order (equal) → id
    expect(rankRoomMembers(members, views, NOW, 1).map((r) => r.member.userId)).toEqual([1, 2]);
    const views2 = { 1: timer(1, "PAUSED", 130), 2: timer(2, "PAUSED", 179) };
    expect(rankRoomMembers(members, views2, NOW, 1).map((r) => r.member.userId)).toEqual([1, 2]);
  });

  it("excludes LEFT unless requested and treats missing timers as idle", () => {
    const members = [member(1), member(2), member(3)];
    const views = { 1: timer(1, "LEFT", 9999), 2: timer(2, "PAUSED", 60) };
    expect(rankRoomMembers(members, views, NOW, 2).map((r) => r.member.userId)).toEqual([2, 3]);
    const all = rankRoomMembers(members, views, NOW, 2, { includeLeft: true });
    expect(all.map((r) => r.member.userId)).toEqual([1, 2, 3]);
    expect(all[2].state).toBe("idle");
  });
});

// The room overlay and people grid read the party with subscribeClock:false, whose timerViews are empty by design; member
// states must come from the session snapshot or every member shows as idle ("0 studying").
describe("sessionTimerViews", () => {
  it("keys the session's member snapshots by user id", () => {
    const views = sessionTimerViews({
      members: [timer(1, "FOCUSING", 0, "2026-01-01T11:59:00.000Z"), timer(2, "PAUSED", 300)],
    });
    expect(Object.keys(views).map(Number)).toEqual([1, 2]);
    const ranked = rankRoomMembers([member(1), member(2)], views, NOW, 1);
    expect(ranked.find((r) => r.member.userId === 1)?.state).toBe("focusing");
    expect(ranked.find((r) => r.member.userId === 1)?.seconds).toBe(60);
  });

  it("is empty with no session", () => {
    expect(sessionTimerViews(null)).toEqual({});
  });
});
