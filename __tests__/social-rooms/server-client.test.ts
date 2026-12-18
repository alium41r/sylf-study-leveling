import { describe, expect, it } from "vitest";
import {
  blueprintToCreateRequest,
  buildRealInviteLink,
  canManageRole,
  classifyInviteInput,
  lastPersistedMessageId,
  mergeMessages,
  newChannelIds,
} from "@/lib/social-rooms/server-client";
import type { ServerMessage } from "@/lib/social-rooms/types";

const msg = (id: string, createdAt: number, content = id): ServerMessage => ({
  id,
  channelId: "c",
  authorId: 1,
  authorName: "A",
  authorUsername: "a",
  content,
  createdAt,
});

describe("classifyInviteInput", () => {
  it("accepts real codes in any case, with spaces, or inside a link", () => {
    expect(classifyInviteInput("abcd2345")).toEqual({ kind: "real", code: "ABCD2345" });
    expect(classifyInviteInput("  ABCD2345 ")).toEqual({ kind: "real", code: "ABCD2345" });
    expect(classifyInviteInput("https://sylf.app/social?invite=ABCD2345")).toEqual({
      kind: "real",
      code: "ABCD2345",
    });
  });
  it("detects legacy blueprint codes", () => {
    expect(classifyInviteInput("sylf1_abc").kind).toBe("legacy");
  });
  it("rejects empty and malformed input", () => {
    expect(classifyInviteInput("").kind).toBe("empty");
    expect(classifyInviteInput("ABC").kind).toBe("invalid");
    expect(classifyInviteInput("ABCD0O1I").kind).toBe("invalid"); // ambiguous glyphs
  });
});

describe("invite link and roles", () => {
  it("builds /social?invite=", () => {
    expect(buildRealInviteLink("https://x.test/", "ABCD2345")).toBe(
      "https://x.test/social?invite=ABCD2345"
    );
  });
  it("only owner/admin manage", () => {
    expect(canManageRole("owner")).toBe(true);
    expect(canManageRole("admin")).toBe(true);
    expect(canManageRole("member")).toBe(false);
    expect(canManageRole(null)).toBe(false);
  });
});

describe("blueprintToCreateRequest", () => {
  it("omits empty optional fields", () => {
    const req = blueprintToCreateRequest({ name: "N", roles: [], categories: [] });
    expect(req).toEqual({ name: "N", categories: [], roles: [] });
  });
});

describe("messages", () => {
  it("merges, dedupes by id (incoming wins) and orders oldest first", () => {
    const out = mergeMessages([msg("2", 20), msg("1", 10)], [msg("2", 20, "edited"), msg("3", 30)]);
    expect(out.map((m) => m.id)).toEqual(["1", "2", "3"]);
    expect(out[1].content).toBe("edited");
  });
  it("caps to the newest limit", () => {
    const out = mergeMessages([msg("1", 1), msg("2", 2), msg("3", 3)], [], 2);
    expect(out.map((m) => m.id)).toEqual(["2", "3"]);
  });
  it("cursor ignores optimistic ids", () => {
    expect(lastPersistedMessageId([msg("tmp-1", 5), msg("7", 4), msg("9", 3)])).toBe("9");
    expect(lastPersistedMessageId([msg("tmp-1", 5)])).toBeNull();
  });
});

describe("newChannelIds", () => {
  it("returns channels added by a response", () => {
    const prev = { categories: [{ id: "c", name: "C", channels: [{ id: "a", name: "a", kind: "text" as const }] }] };
    const next = {
      categories: [
        {
          id: "c",
          name: "C",
          channels: [
            { id: "a", name: "a", kind: "text" as const },
            { id: "b", name: "b", kind: "focus" as const },
          ],
        },
      ],
    };
    expect(newChannelIds(prev, next)).toEqual(["b"]);
  });
});
