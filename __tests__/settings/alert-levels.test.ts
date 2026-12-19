import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from "@/lib/notification-preferences";
import { alertShare, detectLevel, levelToPatch, PROGRESSION_KEYS, type AlertKey, type AlertLevel } from "@/app/settings/notifications/components/alert-levels";

const apply = (prefs: NotificationPreferences, level: AlertLevel, hidden?: ReadonlySet<AlertKey>) => ({
  ...prefs,
  ...levelToPatch(level, prefs, hidden),
});

describe("alert levels", () => {
  it("round-trips every level", () => {
    for (const level of ["off", "calm", "balanced", "all"] as const) {
      expect(detectLevel(apply(DEFAULT_NOTIFICATION_PREFERENCES, level))).toBe(level);
    }
  });

  it("defaults are All and Off only flips the master switch", () => {
    expect(detectLevel(DEFAULT_NOTIFICATION_PREFERENCES)).toBe("all");
    expect(levelToPatch("off", DEFAULT_NOTIFICATION_PREFERENCES)).toEqual({ masterEnabled: false });
  });

  it("reports custom when nothing matches", () => {
    expect(detectLevel({ ...DEFAULT_NOTIFICATION_PREFERENCES, directMessages: false })).toBe("custom");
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
    expect(alertShare(DEFAULT_NOTIFICATION_PREFERENCES)).toEqual([9, 9]);
    expect(alertShare({ ...DEFAULT_NOTIFICATION_PREFERENCES, masterEnabled: false })).toEqual([0, 9]);
    expect(alertShare(DEFAULT_NOTIFICATION_PREFERENCES, new Set<AlertKey>(PROGRESSION_KEYS))).toEqual([6, 6]);
  });
});
