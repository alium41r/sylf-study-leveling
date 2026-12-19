import type { EnrichedAchievement } from "@/lib/achievements-catalog";

export type AchievementState = "ready" | "claimed" | "progress" | "locked";

export function isReady(entry: EnrichedAchievement): boolean {
  return !entry.isClaimed && entry.target > 0 && entry.currentProgress >= entry.target;
}

/** Progress as 0..1; a claimed entry is always complete. */
export function progressRatio(entry: EnrichedAchievement): number {
  if (entry.isClaimed) return 1;
  if (!(entry.target > 0)) return 0;
  return Math.min(1, Math.max(0, entry.currentProgress / entry.target));
}

export function remaining(entry: EnrichedAchievement): number {
  return Math.max(0, entry.target - entry.currentProgress);
}

export function stateOf(entry: EnrichedAchievement): AchievementState {
  if (entry.isClaimed) return "claimed";
  if (isReady(entry)) return "ready";
  return entry.currentProgress > 0 ? "progress" : "locked";
}

/**
 * The unclaimed achievements closest to completion: highest progress ratio under 100%.
 * Ties break by smaller remaining amount, then catalog order. Zero-progress entries only
 * fill in when nothing has progress yet (smallest target first).
 */
export function nextUp(list: EnrichedAchievement[], count = 3): EnrichedAchievement[] {
  const indexed = list.map((entry, index) => ({ entry, index }));
  const open = indexed.filter(({ entry }) => !entry.isClaimed && !isReady(entry));
  const started = open.filter(({ entry }) => entry.currentProgress > 0);
  if (started.length > 0) {
    return started
      .sort(
        (a, b) =>
          progressRatio(b.entry) - progressRatio(a.entry) ||
          remaining(a.entry) - remaining(b.entry) ||
          a.index - b.index
      )
      .slice(0, count)
      .map(({ entry }) => entry);
  }
  return open
    .sort((a, b) => a.entry.target - b.entry.target || a.index - b.index)
    .slice(0, count)
    .map(({ entry }) => entry);
}

/** Grid order: ready first, then by progress, then claimed (catalog order within ties). */
export function sortMedallions(list: EnrichedAchievement[]): EnrichedAchievement[] {
  const weight = (entry: EnrichedAchievement) => (entry.isClaimed ? 2 : isReady(entry) ? 0 : 1);
  return list
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        weight(a.entry) - weight(b.entry) ||
        (weight(a.entry) === 1 ? progressRatio(b.entry) - progressRatio(a.entry) : 0) ||
        a.index - b.index
    )
    .map(({ entry }) => entry);
}
