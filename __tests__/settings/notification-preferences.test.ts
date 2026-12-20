/** @vitest-environment node */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET as getPreferences, PATCH, PUT } from "@/app/api/notifications/preferences/route";
import { GET as getNotifications, DELETE as deleteNotifications, PATCH as markRead } from "@/app/api/notifications/route";
import { prisma } from "@/lib/prisma";
import { signToken } from "@/lib/auth";
import { NextRequest } from "next/server";
import {
  ACTIVE_NOTIFICATION_KEYS,
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeNotificationPreferences,
  sanitizeNotificationPreferences,
  isNotificationAllowed,
  NotificationPreferences,
} from "@/lib/notification-preferences";

describe("Notification Preferences & Alert Configuration System", () => {
  const userId = 777;
  let validToken: string;

  beforeEach(async () => {
    vi.restoreAllMocks();
    validToken = await signToken({ userId, email: "hunter777@system.dev" });
  });

  describe("Helper: sanitizeNotificationPreferences / normalizeNotificationPreferences", () => {
    it("exports exactly 7 active preference keys without dead directMessages or aiStudyPlans", () => {
      expect(ACTIVE_NOTIFICATION_KEYS).toEqual([
        "levelRankPromotions",
        "streakMilestones",
        "unlockedAchievements",
        "questAssignments",
        "scheduledFocusReminders",
        "incomingFriendRequests",
        "groupActivity",
      ]);
      expect("directMessages" in DEFAULT_NOTIFICATION_PREFERENCES).toBe(false);
      expect("aiStudyPlans" in DEFAULT_NOTIFICATION_PREFERENCES).toBe(false);
    });

    it("returns all defaults when input is null, undefined, or invalid", () => {
      expect(sanitizeNotificationPreferences(null)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
      expect(sanitizeNotificationPreferences(undefined)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
      expect(sanitizeNotificationPreferences("invalid")).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
      expect(normalizeNotificationPreferences(null)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    });

    it("preserves active booleans and tolerates legacy stored JSON containing deprecated keys", () => {
      const legacy = {
        masterEnabled: false,
        streakMilestones: false,
        directMessages: false,
        aiStudyPlans: false,
      };
      const sanitized = sanitizeNotificationPreferences(legacy);
      expect(sanitized.masterEnabled).toBe(false);
      expect(sanitized.streakMilestones).toBe(false);
      expect(sanitized.levelRankPromotions).toBe(true);
      expect("directMessages" in sanitized).toBe(false);
      expect("aiStudyPlans" in sanitized).toBe(false);
    });
  });

  describe("Helper: isNotificationAllowed for Every Setting", () => {
    const basePrefs: NotificationPreferences = { ...DEFAULT_NOTIFICATION_PREFERENCES };
    const allOff: NotificationPreferences = {
      masterEnabled: true,
      levelRankPromotions: false,
      streakMilestones: false,
      unlockedAchievements: false,
      questAssignments: false,
      scheduledFocusReminders: false,
      incomingFriendRequests: false,
      groupActivity: false,
    };

    it("1. Master Switch: Mutes everything when false", () => {
      const disabledMaster = { ...basePrefs, masterEnabled: false };
      expect(isNotificationAllowed("LEVEL_UP", "Level up!", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("STREAK", "Streak active!", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("REWARD", "Achievement unlocked!", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("QUEST", "[QUEST_COMPLETE] Algebra\n+50 XP", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("INFO", "[REMINDER] Study block\n10:00", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("INFO", "[FRIEND_REQUEST] @alice\nSent you a friend request", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("DIRECT_MESSAGE", "Private message", disabledMaster)).toBe(false);
      expect(isNotificationAllowed("GROUP_CHAT", "Group chat message", disabledMaster)).toBe(false);
    });

    it("2. When all 7 active toggles are OFF, suppresses standard notifications (no mystery leaks)", () => {
      expect(isNotificationAllowed("INFO", "Welcome to Sylf\nSet your first goal to get started.", allOff)).toBe(false);
      expect(isNotificationAllowed("SYSTEM", "General notice", allOff)).toBe(false);
      expect(isNotificationAllowed("QUEST", "[QUEST_COMPLETE] Test\n+10 XP", allOff)).toBe(false);
      expect(isNotificationAllowed("REWARD", "[MASTERY] Node\n+3 Subject SP", allOff)).toBe(false);
      expect(isNotificationAllowed("REWARD", "[APEX] Math\n+5000 XP", allOff)).toBe(false);
      expect(isNotificationAllowed("LEVEL_UP", "[LEVEL_UP] Level 2\n+600 Sylph", allOff)).toBe(false);
      expect(isNotificationAllowed("STREAK", "[STREAK] Weekly goal hit · 2w streak\n+100 Sylph", allOff)).toBe(false);
      expect(isNotificationAllowed("WARNING", "[HP_PENALTY] Daily goal missed (0m/120m)\n-15 HP", allOff)).toBe(false);
      expect(isNotificationAllowed("INFO", "[REMINDER] Math\n14:00", allOff)).toBe(false);
      expect(isNotificationAllowed("INFO", "[FRIEND_REQUEST] @bob\nSent you a friend request", allOff)).toBe(false);
      expect(isNotificationAllowed("INFO", "[GROUP_ADDED] Guild\nAdded by @bob", allOff)).toBe(false);
    });

    it("3. Quest Complete / Failed / Goal / Timeline NEVER get hijacked by Trophies or Streaks", () => {
      const questsOnly = { ...allOff, questAssignments: true };
      const trophiesOnly = { ...allOff, unlockedAchievements: true };
      const streaksOnly = { ...allOff, streakMilestones: true };

      // Even if a quest title contains "streak" or "achievement", type QUEST + tag routes strictly to questAssignments!
      expect(isNotificationAllowed("QUEST", "[QUEST_COMPLETE] Build a streak achievement\n+100 XP · +50 Sylph", questsOnly)).toBe(true);
      expect(isNotificationAllowed("QUEST", "[QUEST_COMPLETE] Build a streak achievement\n+100 XP · +50 Sylph", trophiesOnly)).toBe(false);
      expect(isNotificationAllowed("QUEST", "[QUEST_COMPLETE] Build a streak achievement\n+100 XP · +50 Sylph", streaksOnly)).toBe(false);

      // Legacy REWARD quest completion row also routes to questAssignments, NOT unlockedAchievements
      expect(isNotificationAllowed("REWARD", "**🏆 QUEST COMPLETED: Review Notes**\n\nRewards Claimed: +100 XP", questsOnly)).toBe(true);
      expect(isNotificationAllowed("REWARD", "**🏆 QUEST COMPLETED: Review Notes**\n\nRewards Claimed: +100 XP", trophiesOnly)).toBe(false);

      // Goals & timelines
      expect(isNotificationAllowed("SYSTEM", "[GOAL] Ace Finals\n4w · INTENSE", questsOnly)).toBe(true);
      expect(isNotificationAllowed("WARNING", "[TIMELINE] Ace Finals\nUpdated to 2w · EXTREME", questsOnly)).toBe(true);
      expect(isNotificationAllowed("WARNING", "[TIMELINE COMPRESSED]\n\nGoal: \"Ace Finals\"", questsOnly)).toBe(true);
      expect(isNotificationAllowed("QUEST", "[QUEST_FAILED] Read Ch. 4\n-10 HP", questsOnly)).toBe(true);
    });

    it("4. Level & Rank Promotions", () => {
      const on = { ...allOff, levelRankPromotions: true };
      const off = { ...basePrefs, levelRankPromotions: false };
      expect(isNotificationAllowed("LEVEL_UP", "[LEVEL_UP] Level 5\n+1500 Sylph · +2 SP", on)).toBe(true);
      expect(isNotificationAllowed("LEVEL_UP", "You reached Level 5!", off)).toBe(false);
      expect(isNotificationAllowed("SYSTEM", "Promoted to Rank B", off)).toBe(false);
    });

    it("5. Streaks, Shields & HP Penalties", () => {
      const on = { ...allOff, streakMilestones: true };
      const off = { ...basePrefs, streakMilestones: false };
      expect(isNotificationAllowed("STREAK", "[STREAK] Weekly goal hit · 3w streak\n+150 Sylph", on)).toBe(true);
      expect(isNotificationAllowed("STREAK", "Weekly streak is now 3 weeks!", off)).toBe(false);
      expect(isNotificationAllowed("INFO", "[STREAK] Streak Shield used\nDaily streak protected", on)).toBe(true);
      expect(isNotificationAllowed("WARNING", "[HP_PENALTY] Daily goal missed (30m/120m)\n-15 HP", on)).toBe(true);
      expect(isNotificationAllowed("WARNING", "[HP_PENALTY] Daily goal missed (30m/120m)\n-15 HP", off)).toBe(false);
      expect(isNotificationAllowed("WARNING", "**Daily Focus Goal Missed**\n\nYou logged 30m", off)).toBe(false);
      expect(isNotificationAllowed("SYSTEM", "Weekly Mission Complete: 3 Hours of Focus!", off)).toBe(false);
    });

    it("6. Unlocked Achievements, Mastery & Apex", () => {
      const on = { ...allOff, unlockedAchievements: true };
      const off = { ...basePrefs, unlockedAchievements: false };
      expect(isNotificationAllowed("REWARD", "[ACHIEVEMENT] Night Owl\n+50 SYLPH", on)).toBe(true);
      expect(isNotificationAllowed("REWARD", "[MASTERY] Limits\n+3 Subject SP", on)).toBe(true);
      expect(isNotificationAllowed("REWARD", "[APEX] Calculus (MATH)\n+5,000 XP · +500 Sylph · +1 SP", on)).toBe(true);
      expect(isNotificationAllowed("REWARD", "[ACHIEVEMENT] Night Owl\n+50 SYLPH", off)).toBe(false);
      expect(isNotificationAllowed("REWARD", "[MASTERY] Limits\n+3 Subject SP", off)).toBe(false);
      expect(isNotificationAllowed("REWARD", "[APEX] Calculus (MATH)\n+5,000 XP · +500 Sylph · +1 SP", off)).toBe(false);
    });

    it("7. Scheduled Focus & Calendar Reminders", () => {
      const on = { ...allOff, scheduledFocusReminders: true };
      const off = { ...basePrefs, scheduledFocusReminders: false };
      expect(isNotificationAllowed("INFO", "[REMINDER] Exam Prep\n2026-12-20 · 09:00", on)).toBe(true);
      expect(isNotificationAllowed("INFO", "Calendar reminder · Exam Prep · 2026-12-20 · 09:00", on)).toBe(true);
      expect(isNotificationAllowed("INFO", "[REMINDER] Exam Prep\n2026-12-20 · 09:00", off)).toBe(false);
    });

    it("8. Incoming Friend Requests & Group Activity", () => {
      const friendOn = { ...allOff, incomingFriendRequests: true };
      const groupOn = { ...allOff, groupActivity: true };
      expect(isNotificationAllowed("INFO", "[FRIEND_REQUEST] @alice\nSent you a friend request", friendOn)).toBe(true);
      expect(isNotificationAllowed("INFO", "[FRIEND_REQUEST] @alice\nSent you a friend request", groupOn)).toBe(false);
      expect(isNotificationAllowed("INFO", "[GROUP_ADDED] Study Guild\nAdded by @alice", groupOn)).toBe(true);
      expect(isNotificationAllowed("INFO", "[PARTY_INVITE] Focus Room\nInvited by @alice", groupOn)).toBe(true);
      expect(isNotificationAllowed("INFO", "[GROUP_ADDED] Study Guild\nAdded by @alice", friendOn)).toBe(false);
    });

    it("9. Chat echoes NEVER notify (hard block)", () => {
      expect(isNotificationAllowed("DIRECT_MESSAGE", "New direct message from Elena", basePrefs)).toBe(false);
      expect(isNotificationAllowed("INFO", "[DIRECT_MESSAGE] testing: Hello", basePrefs)).toBe(false);
      expect(isNotificationAllowed("GROUP_CHAT", "New activity in STEM Study Guild", basePrefs)).toBe(false);
      expect(isNotificationAllowed("MENTION", "Elena mentioned you in Group Chat", basePrefs)).toBe(false);
    });
  });

  describe("GET / PATCH / PUT /api/notifications/preferences", () => {
    it("rejects unauthorized request with 401", async () => {
      const req = new NextRequest("http://localhost/api/notifications/preferences");
      const res = await getPreferences(req);
      expect(res.status).toBe(401);
    });

    it("returns default 7-key preferences if user has none stored in DB", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([] as never);

      const req = new NextRequest("http://localhost/api/notifications/preferences", {
        headers: { Authorization: `Bearer ${validToken}` },
      });

      const res = await getPreferences(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.preferences).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    });

    it("returns sanitized 7-key preferences even when legacy keys are stored in DB", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([
        {
          notificationPreferences: {
            masterEnabled: true,
            levelRankPromotions: false,
            streakMilestones: true,
            unlockedAchievements: false,
            questAssignments: false,
            scheduledFocusReminders: true,
            incomingFriendRequests: false,
            groupActivity: false,
            directMessages: true,
            aiStudyPlans: true,
          },
        },
      ] as never);

      const req = new NextRequest("http://localhost/api/notifications/preferences", {
        headers: { Authorization: `Bearer ${validToken}` },
      });

      const res = await getPreferences(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.preferences).toEqual({
        masterEnabled: true,
        levelRankPromotions: false,
        streakMilestones: true,
        unlockedAchievements: false,
        questAssignments: false,
        scheduledFocusReminders: true,
        incomingFriendRequests: false,
        groupActivity: false,
      });
    });

    it("updates specific preferences via PATCH and PUT while stripping deprecated keys", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([
        { notificationPreferences: { ...DEFAULT_NOTIFICATION_PREFERENCES } },
      ] as never);
      vi.spyOn(prisma, "$executeRaw").mockResolvedValueOnce(1 as never);

      const patchReq = new NextRequest("http://localhost/api/notifications/preferences", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${validToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ masterEnabled: false, groupActivity: false }),
      });
      const patchRes = await PATCH(patchReq);
      expect(patchRes.status).toBe(200);
      const patchData = await patchRes.json();
      expect(patchData.preferences.masterEnabled).toBe(false);
      expect(patchData.preferences.groupActivity).toBe(false);
      expect(patchData.preferences.levelRankPromotions).toBe(true);

      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([] as never);
      vi.spyOn(prisma, "$executeRaw").mockResolvedValueOnce(1 as never);

      const putReq = new NextRequest("http://localhost/api/notifications/preferences", {
        method: "PUT",
        headers: { Authorization: `Bearer ${validToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ questAssignments: false }),
      });
      const putRes = await PUT(putReq);
      expect(putRes.status).toBe(200);
      const putData = await putRes.json();
      expect(putData.preferences.questAssignments).toBe(false);
    });
  });

  describe("/api/notifications routes (briefing isolation, take: 100, single DELETE)", () => {
    it("excludes DAILY_BRIEFING from GET/PATCH/DELETE and fetches 100 rows before filtering", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([
        { notificationPreferences: { ...DEFAULT_NOTIFICATION_PREFERENCES } },
      ] as never);
      const findManySpy = vi.spyOn(prisma.systemMessage, "findMany").mockResolvedValueOnce([] as never);
      const updateManySpy = vi.spyOn(prisma.systemMessage, "updateMany").mockResolvedValueOnce({ count: 0 } as never);
      const deleteManySpy = vi.spyOn(prisma.systemMessage, "deleteMany").mockResolvedValueOnce({ count: 0 } as never);

      const getReq = new NextRequest("http://localhost/api/notifications", {
        headers: { Authorization: `Bearer ${validToken}` },
      });
      expect((await getNotifications(getReq)).status).toBe(200);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100,
          where: expect.objectContaining({
            userId,
            sessionId: null,
            type: { in: expect.not.arrayContaining(["DAILY_BRIEFING"]) },
          }),
        })
      );

      const patchReq = new NextRequest("http://localhost/api/notifications", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${validToken}` },
      });
      expect((await markRead(patchReq)).status).toBe(200);
      expect(updateManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId,
            sessionId: null,
            read: false,
            type: { in: expect.not.arrayContaining(["DAILY_BRIEFING"]) },
          }),
        })
      );

      const delReq = new NextRequest("http://localhost/api/notifications", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${validToken}` },
      });
      expect((await deleteNotifications(delReq)).status).toBe(200);
      expect(deleteManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId,
            sessionId: null,
            type: { in: expect.not.arrayContaining(["DAILY_BRIEFING"]) },
          }),
        })
      );
    });

    it("supports DELETE /api/notifications?id=<number> scoped to owner and non-briefing types", async () => {
      const deleteManySpy = vi.spyOn(prisma.systemMessage, "deleteMany").mockResolvedValueOnce({ count: 1 } as never);

      const req = new NextRequest("http://localhost/api/notifications?id=42", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${validToken}` },
      });
      const res = await deleteNotifications(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true, deletedId: 42 });
      expect(deleteManySpy).toHaveBeenCalledWith({
        where: expect.objectContaining({
          id: 42,
          userId,
          sessionId: null,
          type: { in: expect.not.arrayContaining(["DAILY_BRIEFING"]) },
        }),
      });
    });

    it("returns 400 for invalid ?id= and 404 when notification is not found or not owned", async () => {
      const badReq = new NextRequest("http://localhost/api/notifications?id=abc", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${validToken}` },
      });
      expect((await deleteNotifications(badReq)).status).toBe(400);

      vi.spyOn(prisma.systemMessage, "deleteMany").mockResolvedValueOnce({ count: 0 } as never);
      const missingReq = new NextRequest("http://localhost/api/notifications?id=999", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${validToken}` },
      });
      expect((await deleteNotifications(missingReq)).status).toBe(404);
    });

    it("returns empty array when masterEnabled is false", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([
        { notificationPreferences: { masterEnabled: false } },
      ] as never);

      const req = new NextRequest("http://localhost/api/notifications", {
        headers: { Authorization: `Bearer ${validToken}` },
      });
      const res = await getNotifications(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
    });
  });
});
