import type { NotificationPreferences } from "@/lib/notification-preferences";

/** Every boolean alert key except the master switch. No key here is security-critical, so no level protects one. */
export type AlertKey = Exclude<keyof NotificationPreferences, "masterEnabled">;
export type AlertLevel = "off" | "calm" | "balanced" | "all";
export type AlertLevelState = AlertLevel | "custom";

export const ALERT_KEYS: readonly AlertKey[] = [
  "levelRankPromotions",
  "streakMilestones",
  "unlockedAchievements",
  "aiStudyPlans",
  "questAssignments",
  "scheduledFocusReminders",
  "incomingFriendRequests",
  "directMessages",
  "groupActivity",
];

/** Keys hidden in Super Simple mode; levels never read or change them there. */
export const PROGRESSION_KEYS: readonly AlertKey[] = ["levelRankPromotions", "streakMilestones", "unlockedAchievements"];

const CALM: readonly AlertKey[] = ["questAssignments", "scheduledFocusReminders", "incomingFriendRequests"];
const BALANCED: readonly AlertKey[] = [...CALM, "levelRankPromotions", "streakMilestones", "aiStudyPlans"];

/** Keys that are ON for each level that keeps the master switch on. Everything else is OFF. */
export const LEVEL_ON_KEYS: Record<Exclude<AlertLevel, "off">, readonly AlertKey[]> = {
  calm: CALM,
  balanced: BALANCED,
  all: ALERT_KEYS,
};

const NONE: ReadonlySet<AlertKey> = new Set();

/** Only the preferences that must change to reach `level`. Hidden keys and non-boolean data are never touched. */
export function levelToPatch(
  level: AlertLevel,
  prefs: NotificationPreferences,
  hidden: ReadonlySet<AlertKey> = NONE
): Partial<NotificationPreferences> {
  const patch: Partial<NotificationPreferences> = {};
  if (level === "off") {
    if (prefs.masterEnabled) patch.masterEnabled = false;
    return patch;
  }
  if (!prefs.masterEnabled) patch.masterEnabled = true;
  const on = new Set<AlertKey>(LEVEL_ON_KEYS[level]);
  for (const key of ALERT_KEYS) {
    if (hidden.has(key)) continue;
    const want = on.has(key);
    if (prefs[key] !== want) patch[key] = want;
  }
  return patch;
}

/** The level the preferences amount to, or "custom" when no level matches. */
export function detectLevel(prefs: NotificationPreferences, hidden: ReadonlySet<AlertKey> = NONE): AlertLevelState {
  if (!prefs.masterEnabled) return "off";
  for (const level of ["calm", "balanced", "all"] as const) {
    const on = new Set<AlertKey>(LEVEL_ON_KEYS[level]);
    if (ALERT_KEYS.every((key) => hidden.has(key) || prefs[key] === on.has(key))) return level;
  }
  return "custom";
}

/** Visible alerts that are on, as [count, total]. Zero when the master switch is off. */
export function alertShare(prefs: NotificationPreferences, hidden: ReadonlySet<AlertKey> = NONE): [number, number] {
  const keys = ALERT_KEYS.filter((key) => !hidden.has(key));
  const count = prefs.masterEnabled ? keys.filter((key) => prefs[key]).length : 0;
  return [count, keys.length];
}
