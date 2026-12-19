export interface RankedUser {
  id: number;
  username: string;
  name: string | null;
  hunterRank: string;
  level: number;
  totalStudyMinutes: number;
  studyHours: number;
  streakDays: number;
  questsCompleted: number;
  isCurrentUser: boolean;
  rank: number;
  friendRank?: number;
}

export interface RankingsData {
  global: RankedUser[];
  friends: RankedUser[];
  currentUserRank: number;
  totalPlayers: number;
}

export type SortOption = "level" | "studyHours" | "streak" | "quests";
export type TabOption = "global" | "friends";

export function displayName(entry: RankedUser) {
  return entry.name || entry.username;
}

export function placeOf(entry: RankedUser, scope: TabOption) {
  return scope === "friends" ? (entry.friendRank ?? entry.rank) : entry.rank;
}

export function metricValue(entry: RankedUser, sort: SortOption) {
  switch (sort) {
    case "studyHours":
      return entry.studyHours;
    case "streak":
      return entry.streakDays;
    case "quests":
      return entry.questsCompleted;
    default:
      return entry.level;
  }
}

export function score(entry: RankedUser, sort: SortOption) {
  switch (sort) {
    case "studyHours":
      return `${entry.studyHours.toLocaleString()}h`;
    case "streak":
      return `${entry.streakDays} ${entry.streakDays === 1 ? "week" : "weeks"}`;
    case "quests":
      return entry.questsCompleted.toLocaleString();
    default:
      return `Lv. ${entry.level}`;
  }
}

/** "+2h" style distance from `low` up to `high`; null when there is no real gap (ties included). */
export function distance(high: RankedUser, low: RankedUser, sort: SortOption) {
  const diff = metricValue(high, sort) - metricValue(low, sort);
  if (!(diff > 0)) return null;
  switch (sort) {
    case "studyHours":
      return diff < 1
        ? `${Math.max(1, Math.round(diff * 60))}m`
        : `${Math.round(diff * 10) / 10}h`;
    case "streak":
      return `${diff} wk`;
    case "level":
      return `${diff} lvl`;
    default:
      return `${diff}`;
  }
}

/** 0..1 share of the leader's score, used for the faint bars and the progress track. */
export function share(value: number, top: number) {
  if (!(top > 0)) return 0;
  return Math.min(1, Math.max(0, value / top));
}
