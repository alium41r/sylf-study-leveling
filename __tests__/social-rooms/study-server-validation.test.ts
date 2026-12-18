import { describe, expect, it } from "vitest";
import {
  INVITE_ALPHABET,
  INVITE_CODE_LENGTH,
  canDeleteMessage,
  canKickMember,
  canManageServer,
  canPostInChannel,
  canSeeChannel,
  countChannels,
  defaultCategories,
  filterCategoriesForRole,
  generateInviteCode,
  isValidInviteCode,
  isStudyRoomChannel,
  MAX_DB_INT,
  MAX_PERMISSION_LENGTH,
  parseDbInt,
  removedStudyRoomChannelIds,
  slowmodeWaitSeconds,
  studyRoomChannelIds,
  normalizeInviteCode,
  MAX_NICKNAME_LENGTH,
  sanitizeAccentHex,
  sanitizeNickname,
  sanitizeServerName,
  validateCategories,
  validateMessageContent,
  validateRoles,
} from "@/lib/social-rooms/server/study-server-validation";
import { MAX_SERVER_CHANNELS } from "@/lib/social-rooms/server-api-contracts";

describe("invite codes", () => {
  it("generates unambiguous 8-char codes", () => {
    let i = 0;
    const code = generateInviteCode(() => (i += 7) % 256);
    expect(code).toHaveLength(INVITE_CODE_LENGTH);
    expect(isValidInviteCode(code)).toBe(true);
    for (const ch of "01OIL") expect(INVITE_ALPHABET).not.toContain(ch);
  });
  it("normalises user input", () => {
    expect(normalizeInviteCode(" ab-cd 2345 ")).toBe("ABCD2345");
    expect(isValidInviteCode("ABCD2345")).toBe(true);
    expect(isValidInviteCode("ABCD234I")).toBe(false);
  });
});

describe("sanitisers", () => {
  it("validates names and hex", () => {
    expect(sanitizeServerName("   ").ok).toBe(false);
    const n = sanitizeServerName("a".repeat(100));
    expect(n.ok && n.value.length).toBe(40);
    expect(sanitizeAccentHex("7f68ec")).toBe("#7F68EC");
    expect(sanitizeAccentHex("red")).toBeNull();
  });
  it("validates message content", () => {
    expect(validateMessageContent("  hi ")).toEqual({ ok: true, value: "hi" });
    expect(validateMessageContent("").ok).toBe(false);
    expect(validateMessageContent("x".repeat(2001)).ok).toBe(false);
  });
});

describe("validateCategories", () => {
  const good = [
    { id: "cat-1", name: "Text", channels: [{ id: "ch-1", name: "general", kind: "text" }] },
  ];
  it("keeps channel ids stable", () => {
    const r = validateCategories(good);
    expect(r.ok && r.value[0].channels[0].id).toBe("ch-1");
  });
  it("rejects bad shapes", () => {
    expect(validateCategories("x").ok).toBe(false);
    expect(validateCategories([{ id: "a b", name: "x", channels: [] }]).ok).toBe(false);
    expect(validateCategories([{ id: "c", name: "", channels: [] }]).ok).toBe(false);
    expect(
      validateCategories([{ id: "c", name: "x", channels: [{ id: "c", name: "y", kind: "text" }] }]).ok
    ).toBe(false);
    expect(
      validateCategories([{ id: "c", name: "x", channels: [{ id: "k", name: "y", kind: "video" }] }]).ok
    ).toBe(false);
    expect(
      validateCategories([{ id: "c", name: "x", channels: [{ id: "k", name: "y".repeat(41), kind: "text" }] }])
    ).toMatchObject({ ok: true });
  });
  it("caps channel count", () => {
    const channels = Array.from({ length: MAX_SERVER_CHANNELS + 1 }, (_, i) => ({
      id: `ch${i}`,
      name: "c",
      kind: "focus",
    }));
    expect(validateCategories([{ id: "c", name: "x", channels }]).ok).toBe(false);
  });
  it("default categories include a text channel and two focus rooms", () => {
    let n = 0;
    const cats = defaultCategories(() => String(++n));
    expect(countChannels(cats)).toBe(3);
    expect(validateCategories(cats).ok).toBe(true);
    expect(cats[1].channels.every((c) => c.kind === "focus")).toBe(true);
  });
});

describe("roles and permissions", () => {
  it("always includes built-in roles", () => {
    const r = validateRoles([{ id: "mod", name: "Mod", colour: "#112233" }]);
    expect(r.ok && r.value.map((x) => x.id)).toEqual(["owner", "admin", "member", "mod"]);
  });
  it("enforces permission rules", () => {
    expect(canManageServer("member")).toBe(false);
    expect(canManageServer("admin")).toBe(true);
    expect(canKickMember("admin", "admin")).toBe(false);
    expect(canKickMember("admin", "member")).toBe(true);
    expect(canKickMember("owner", "owner")).toBe(false);
    expect(canDeleteMessage(1, "member", 1)).toBe(true);
    expect(canDeleteMessage(1, "member", 2)).toBe(false);
    expect(canDeleteMessage(1, "admin", 2)).toBe(true);
  });
});

describe("sanitizeNickname", () => {
  it("trims, caps at the max length and clears on empty", () => {
    expect(sanitizeNickname("  Sam  ")).toBe("Sam");
    expect(sanitizeNickname("x".repeat(100))).toHaveLength(MAX_NICKNAME_LENGTH);
    expect(sanitizeNickname("   ")).toBeNull();
    expect(sanitizeNickname(null)).toBeNull();
    expect(sanitizeNickname(42)).toBeNull();
  });
});

describe("parseDbInt", () => {
  it("accepts ids up to the Postgres INTEGER maximum", () => {
    expect(parseDbInt("1")).toBe(1);
    expect(parseDbInt(String(MAX_DB_INT))).toBe(MAX_DB_INT);
    expect(parseDbInt(7)).toBe(7);
  });
  it("rejects zero, negatives, junk and values that would overflow the column", () => {
    for (const bad of ["0", "-1", "1.5", "12abc", "", String(MAX_DB_INT + 1), "99999999999", 0, -3, 2.5, MAX_DB_INT + 1, null, {}]) {
      expect(parseDbInt(bad)).toBeNull();
    }
  });
});

describe("role permissions", () => {
  it("caps each permission string and the permission count", () => {
    const r = validateRoles([
      { id: "mod", name: "Mod", permissions: ["x".repeat(500), ...Array.from({ length: 60 }, (_, i) => `p${i}`)] },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const perms = r.value.find((x) => x.id === "mod")?.permissions ?? [];
    expect(perms).toHaveLength(32);
    expect(perms.every((p) => p.length <= MAX_PERMISSION_LENGTH)).toBe(true);
  });
});

describe("channel flags", () => {
  const open = { private: false, ownerOnly: false };
  it("hides private channels from plain members", () => {
    expect(canSeeChannel("member", { private: true })).toBe(false);
    expect(canSeeChannel("admin", { private: true })).toBe(true);
    expect(canSeeChannel("owner", { private: true })).toBe(true);
    expect(canSeeChannel("member", open)).toBe(true);
  });
  it("lets only owners/admins post in owner-only channels", () => {
    expect(canPostInChannel("member", { ownerOnly: true })).toBe(false);
    expect(canPostInChannel("admin", { ownerOnly: true })).toBe(true);
    expect(canPostInChannel("member", open)).toBe(true);
    expect(canPostInChannel("member", { private: true })).toBe(false);
  });

  const categories = [
    {
      id: "c1",
      name: "A",
      channels: [
        { id: "t1", name: "general", kind: "text" as const },
        { id: "t2", name: "staff", kind: "text" as const, private: true },
        { id: "f1", name: "Silent", kind: "focus" as const },
        { id: "f2", name: "Mods", kind: "focus" as const, private: true },
        { id: "v1", name: "Voice", kind: "voice" as const },
      ],
    },
  ];
  it("filters categories and study-room ids by role", () => {
    expect(filterCategoriesForRole(categories, "member")[0].channels.map((c) => c.id)).toEqual(["t1", "f1", "v1"]);
    expect(filterCategoriesForRole(categories, "admin")[0].channels).toHaveLength(5);
    expect([...studyRoomChannelIds(categories, "member")].sort()).toEqual(["f1", "v1"]);
    expect([...studyRoomChannelIds(categories, "owner")].sort()).toEqual(["f1", "f2", "v1"]);
    expect(isStudyRoomChannel({ kind: "text" })).toBe(false);
  });
  it("finds study rooms removed or retyped between two trees", () => {
    const after = [
      {
        ...categories[0],
        channels: [
          { id: "t1", name: "general", kind: "text" as const },
          { id: "f1", name: "Silent", kind: "text" as const },
          { id: "v1", name: "Voice", kind: "voice" as const },
        ],
      },
    ];
    expect(removedStudyRoomChannelIds(categories, after).sort()).toEqual(["f1", "f2"]);
    expect(removedStudyRoomChannelIds(categories, categories)).toEqual([]);
  });
});

describe("slowmodeWaitSeconds", () => {
  const now = 1_000_000;
  it("makes members wait out the gap and exempts managers", () => {
    expect(slowmodeWaitSeconds("member", { slowmodeSeconds: 10 }, now - 3_000, now)).toBe(7);
    expect(slowmodeWaitSeconds("member", { slowmodeSeconds: 10 }, now - 10_000, now)).toBe(0);
    expect(slowmodeWaitSeconds("admin", { slowmodeSeconds: 10 }, now - 1_000, now)).toBe(0);
  });
  it("does nothing without slow mode or a previous post", () => {
    expect(slowmodeWaitSeconds("member", {}, now - 1_000, now)).toBe(0);
    expect(slowmodeWaitSeconds("member", { slowmodeSeconds: 10 }, null, now)).toBe(0);
  });
});
