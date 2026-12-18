import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  parseAfterId,
  parseOccupancyQuery,
  parseStudyRoomScope,
  pickListedOccupants,
  positiveInt,
  MAX_DB_INT,
  roomRowScopeKey,
  scopeToRpcArgs,
  validateRoomMessageContent,
  MAX_LISTED_OCCUPANTS,
} from "@/lib/study-rooms/room-validation";
import { MAX_ROOM_MESSAGE_LENGTH, studyRoomScopeKey, type StudyRoomOccupant } from "@/lib/study-rooms/contracts";
import { mapFocusPartyError } from "@/lib/focus-party-service";

const migrationSql = fs.readFileSync(
  path.join(__dirname, "..", "..", "prisma", "migrations", "20261218000000_study_rooms", "migration.sql"),
  "utf8"
);

describe("parseStudyRoomScope", () => {
  it("accepts dm, group and server scopes", () => {
    expect(parseStudyRoomScope({ kind: "dm", conversationId: 7 })).toEqual({ kind: "dm", conversationId: 7 });
    expect(parseStudyRoomScope({ kind: "group", conversationId: "12" })).toEqual({ kind: "group", conversationId: 12 });
    expect(parseStudyRoomScope({ kind: "server", serverId: "srv-sylf-official", channelId: "ch_1" })).toEqual({
      kind: "server",
      serverId: "srv-sylf-official",
      channelId: "ch_1",
    });
  });

  it("rejects malformed scopes", () => {
    for (const bad of [
      null,
      "dm",
      {},
      { kind: "dm" },
      { kind: "dm", conversationId: 0 },
      { kind: "dm", conversationId: -3 },
      { kind: "dm", conversationId: 1.5 },
      { kind: "group", conversationId: "1; DROP" },
      { kind: "server", serverId: "a", channelId: "" },
      { kind: "server", serverId: "bad id", channelId: "c" },
      { kind: "server", serverId: 5, channelId: "c" },
      { kind: "private", conversationId: 1 },
    ]) {
      expect(parseStudyRoomScope(bad)).toBeNull();
    }
  });
});

describe("scope helpers", () => {
  it("maps scopes to RPC arguments", () => {
    expect(scopeToRpcArgs({ kind: "dm", conversationId: 3 })).toEqual({
      kind: "DM", conversationId: 3, serverId: null, channelId: null,
    });
    expect(scopeToRpcArgs({ kind: "group", conversationId: 4 }).kind).toBe("GROUP");
    expect(scopeToRpcArgs({ kind: "server", serverId: "s", channelId: "c" })).toEqual({
      kind: "SERVER", conversationId: null, serverId: "s", channelId: "c",
    });
  });

  it("derives the same scope key from a stored room row as from the scope", () => {
    expect(roomRowScopeKey({ conversationId: null, serverId: "s", channelId: "c" })).toBe(
      studyRoomScopeKey({ kind: "server", serverId: "s", channelId: "c" })
    );
    expect(roomRowScopeKey({ conversationId: 9, serverId: null, channelId: null })).toBe(
      studyRoomScopeKey({ kind: "group", conversationId: 9 })
    );
    expect(roomRowScopeKey({ conversationId: null, serverId: null, channelId: null })).toBeNull();
  });
});

describe("parseOccupancyQuery", () => {
  it("parses conversation ids, de-duplicating", () => {
    expect(parseOccupancyQuery(new URLSearchParams("conversationIds=1,2,2,3"))).toEqual({ conversationIds: [1, 2, 3] });
  });
  it("parses a server id", () => {
    expect(parseOccupancyQuery(new URLSearchParams("serverId=abc-1"))).toEqual({ serverId: "abc-1" });
  });
  it("rejects missing, malformed and oversized queries", () => {
    expect(parseOccupancyQuery(new URLSearchParams(""))).toBeNull();
    expect(parseOccupancyQuery(new URLSearchParams("conversationIds="))).toBeNull();
    expect(parseOccupancyQuery(new URLSearchParams("conversationIds=1,x"))).toBeNull();
    expect(parseOccupancyQuery(new URLSearchParams("serverId=a b"))).toBeNull();
    const many = Array.from({ length: 101 }, (_, i) => i + 1).join(",");
    expect(parseOccupancyQuery(new URLSearchParams(`conversationIds=${many}`))).toBeNull();
  });
});

describe("message validation", () => {
  it("trims and accepts normal content", () => {
    expect(validateRoomMessageContent("  hello  ")).toEqual({ ok: true, content: "hello" });
  });
  it("rejects empty, non-string and over-long content", () => {
    expect(validateRoomMessageContent("   ").ok).toBe(false);
    expect(validateRoomMessageContent(42).ok).toBe(false);
    expect(validateRoomMessageContent("x".repeat(MAX_ROOM_MESSAGE_LENGTH + 1)).ok).toBe(false);
    expect(validateRoomMessageContent("x".repeat(MAX_ROOM_MESSAGE_LENGTH)).ok).toBe(true);
  });
  it("parses the after cursor", () => {
    expect(parseAfterId(null)).toBeUndefined();
    expect(parseAfterId("")).toBeUndefined();
    expect(parseAfterId("0")).toBeUndefined();
    expect(parseAfterId("15")).toBe(15);
    expect(parseAfterId("-1")).toBeNull();
    expect(parseAfterId("abc")).toBeNull();
  });
});

describe("pickListedOccupants", () => {
  const occ = (userId: number, timerState: StudyRoomOccupant["timerState"], liveSeconds: number): StudyRoomOccupant => ({
    userId, username: `u${userId}`, name: null, avatarUrl: null, timerState, liveSeconds,
  });

  it("puts focusing studiers first, longest first, and truncates", () => {
    const list = pickListedOccupants([
      occ(1, "NOT_STARTED", 0),
      occ(2, "PAUSED", 500),
      occ(3, "FOCUSING", 100),
      occ(4, "FOCUSING", 900),
    ]);
    expect(list.map((o) => o.userId)).toEqual([4, 3, 2, 1]);

    const many = Array.from({ length: 30 }, (_, i) => occ(i + 1, "FOCUSING", i));
    expect(pickListedOccupants(many)).toHaveLength(MAX_LISTED_OCCUPANTS);
  });
});

describe("error mapping", () => {
  it("maps scope errors before the generic invite/not-found rules", () => {
    expect(mapFocusPartyError(new Error("STUDY_ROOM_SCOPE_FORBIDDEN: not a member of this scope"))).toMatchObject({
      code: "SCOPE_FORBIDDEN", statusCode: 403,
    });
    expect(mapFocusPartyError(new Error("STUDY_ROOM_SCOPE_NOT_FOUND: scope not found"))).toMatchObject({
      code: "SCOPE_NOT_FOUND", statusCode: 404,
    });
  });
  it("detects both the old and the new full-room messages", () => {
    expect(mapFocusPartyError(new Error("Party is full (maximum 200 members)")).code).toBe("PARTY_FULL");
    expect(mapFocusPartyError(new Error("Party is full (maximum 4 members)")).code).toBe("PARTY_FULL");
  });
});

describe("study rooms migration pins", () => {
  it("adds scope columns, constraints and one-active-room indexes", () => {
    expect(migrationSql).toContain('"kind" TEXT NOT NULL DEFAULT \'PRIVATE\'');
    expect(migrationSql).toContain("\"kind\" IN ('PRIVATE', 'DM', 'GROUP', 'SERVER')");
    expect(migrationSql).toContain('"FocusParty_active_conversation_key"');
    expect(migrationSql).toContain('"FocusParty_active_channel_key"');
  });
  it("defines the join RPC as app-only security definer with a pinned search_path", () => {
    expect(migrationSql).toMatch(/FUNCTION public\.join_or_create_study_room\([\s\S]*?SECURITY DEFINER\s+SET search_path = public/);
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION public.join_or_create_study_room");
    expect(migrationSql).toContain("to_regclass('public.\"StudyServerMember\"')");
  });
  it("protects room chat with RLS, a content length check and realtime", () => {
    expect(migrationSql).toContain('ALTER TABLE public."FocusPartyMessage" ENABLE ROW LEVEL SECURITY;');
    expect(migrationSql).toContain('char_length("content") BETWEEN 1 AND 1000');
    expect(migrationSql).toContain('ADD TABLE public."FocusPartyMessage"');
  });
});

describe("integer caps", () => {
  it("rejects ids beyond the Postgres INTEGER range instead of letting them reach the database", () => {
    expect(positiveInt(String(MAX_DB_INT))).toBe(MAX_DB_INT);
    expect(positiveInt(String(MAX_DB_INT + 1))).toBeNull();
    expect(positiveInt("99999999999999")).toBeNull();
    expect(parseStudyRoomScope({ kind: "group", conversationId: MAX_DB_INT + 1 })).toBeNull();
    expect(parseAfterId(String(MAX_DB_INT + 1))).toBeNull();
    expect(parseOccupancyQuery(new URLSearchParams(`conversationIds=1,${MAX_DB_INT + 1}`))).toBeNull();
  });
});

describe("study_rooms_hardening migration", () => {
  const sql = fs.readFileSync(
    path.join(__dirname, "..", "..", "prisma", "migrations", "20261218020000_study_rooms_hardening", "migration.sql"),
    "utf8"
  );
  it("evicts removed members and disbands deleted servers' rooms", () => {
    expect(sql).toContain('AFTER DELETE ON public."StudyServerMember"');
    expect(sql).toContain('AFTER DELETE ON public."ConversationParticipant"');
    expect(sql).toContain('AFTER DELETE ON public."StudyServer"');
    expect(sql).toContain("public.leave_focus_party(p_party_id, p_user_id)");
  });
  it("keeps the ban table and helper functions closed to client roles", () => {
    expect(sql).toContain('ALTER TABLE public."StudyServerBan" ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON public."StudyServerBan" FROM PUBLIC, anon, authenticated');
    expect(sql).toContain("REVOKE EXECUTE ON FUNCTION public.is_study_server_member(TEXT, INT) FROM PUBLIC, anon");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.disband_study_rooms(TEXT, TEXT[]) FROM PUBLIC, anon, authenticated");
  });
});
