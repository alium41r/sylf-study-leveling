import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENTS_CATALOG,
  type EnrichedAchievement,
} from "@/lib/achievements-catalog";
import {
  nextUp,
  sortMedallions,
} from "@/app/settings/achievements/components/achievementsLogic";

const make = (
  id: string,
  currentProgress: number,
  isClaimed = false
): EnrichedAchievement => ({
  ...ACHIEVEMENTS_CATALOG.find((entry) => entry.id === id)!,
  currentProgress,
  isClaimed,
});

describe("achievement helpers", () => {
  it("picks the closest unclaimed entries and skips ready, claimed and zero progress", () => {
    const list = [
      make("study_first_session", 1),
      make("rank_d", 5),
      make("rank_c", 9, true),
      make("rank_b", 0),
    ];
    const ids = nextUp(list).map((entry) => entry.id);
    expect(ids).toEqual(["rank_d"]);
  });

  it("falls back to zero-progress entries only when nothing has started", () => {
    const list = [make("rank_d", 0), make("rank_c", 0)];
    expect(nextUp(list, 2)).toHaveLength(2);
    expect(nextUp(list, 2)).toEqual(nextUp([...list], 2));
  });

  it("orders ready, then progress, then claimed", () => {
    const list = [
      make("rank_c", 2, true),
      make("rank_d", 5),
      make("study_first_session", 1),
    ];
    expect(sortMedallions(list).map((entry) => entry.id)).toEqual([
      "study_first_session",
      "rank_d",
      "rank_c",
    ]);
  });
});
