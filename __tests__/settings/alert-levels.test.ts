import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from "@/lib/notification-preferences";
import {
  ALERT_KEYS,
  alertShare,
  detectLevel,
  levelToPatch,
  PROGRESSION_KEYS,
  type AlertKey,
  type AlertLevel,
} from "@/app/settings/notifications/components/alert-levels";

const apply = (prefs: NotificationPreferences, level: AlertLevel, hidden?: ReadonlySet<AlertKey>) => ({
  ...prefs,
  ...levelToPatch(level, prefs, hidden),
});

describe("alert levels (7 active toggles)", () => {
  it("contains only the 7 active notification keys (no dead directMessages or aiStudyPlans)", () => {
    expect(ALERT_KEYS).toHaveLength(7);
    expect(ALERT_KEYS).not.toContain("directMessages");
    expect(ALERT_KEYS).not.toContain("aiStudyPlans");
  });

  it("round-trips every level", () => {
    for (const level of ["off", "calm", "balanced", "all"] as const) {
      expect(detectLevel(apply(DEFAULT_NOTIFICATION_PREFERENCES, level))).toBe(level);
    }
  });

  it("matches exact 3/7 calm and 5/7 balanced presets", () => {
    const calm = apply(DEFAULT_NOTIFICATION_PREFERENCES, "calm");
    expect(alertShare(calm)).toEqual([3, 7]);
    expect(calm.questAssignments).toBe(true);
    expect(calm.scheduledFocusReminders).toBe(true);
    expect(calm.incomingFriendRequests).toBe(true);
    expect(calm.levelRankPromotions).toBe(false);
    expect(calm.streakMilestones).toBe(false);
    expect(calm.unlockedAchievements).toBe(false);
    expect(calm.groupActivity).toBe(false);

    const balanced = apply(DEFAULT_NOTIFICATION_PREFERENCES, "balanced");
    expect(alertShare(balanced)).toEqual([5, 7]);
    expect(balanced.levelRankPromotions).toBe(true);
    expect(balanced.streakMilestones).toBe(true);
    expect(balanced.unlockedAchievements).toBe(false);
    expect(balanced.groupActivity).toBe(false);
  });

  it("defaults are All (7/7) and Off only flips the master switch", () => {
    expect(detectLevel(DEFAULT_NOTIFICATION_PREFERENCES)).toBe("all");
    expect(levelToPatch("off", DEFAULT_NOTIFICATION_PREFERENCES)).toEqual({ masterEnabled: false });
  });

  it("reports custom when nothing matches", () => {
    expect(detectLevel({ ...DEFAULT_NOTIFICATION_PREFERENCES, groupActivity: false })).toBe("custom");
  });

  it("patches only what changes and turns the master back on", () => {
    const off = { ...DEFAULT_NOTIFICATION_PREFERENCES, masterEnabled: false };
    const patch = levelToPatch("all", off);
    expect(patch).toEqual({ masterEnabled: true });
  });

  it("never touches hidden keys (Super Simple)", () => {
    const hidden = new Set<AlertKey>(PROGRESSION_KEYS);
    const patch = levelToPatch("calm", DEFAULT_NOTIFICATION_PREFERENCES, hidden);
    for (const key of PROGRESSION_KEYS) expect(key in patch).toBe(false);
    expect(detectLevel(apply(DEFAULT_NOTIFICATION_PREFERENCES, "calm", hidden), hidden)).toBe("calm");
  });

  it("counts visible alerts that are on", () => {
    expect(alertShare(DEFAULT_NOTIFICATION_PREFERENCES)).toEqual([7, 7]);
    expect(alertShare({ ...DEFAULT_NOTIFICATION_PREFERENCES, masterEnabled: false })).toEqual([0, 7]);
    expect(alertShare(DEFAULT_NOTIFICATION_PREFERENCES, new Set<AlertKey>(PROGRESSION_KEYS))).toEqual([4, 4]);
  });
});
