"use client";

import { ArrowUp, Crown, Equal } from "lucide-react";
import {
  displayName,
  distance,
  metricValue,
  score,
  share,
  type RankedUser,
  type SortOption,
} from "./rankingsModel";
import { Monogram } from "./RankingsPodium";
import styles from "./RankingsSettingsScreen.module.css";

/**
 * Sticky "You" bar: place, score and a track to the person ahead with the exact gap.
 * First place shows the lead over #2. Outside the loaded list: place and percentile only.
 */
export function YouBar({
  position,
  percentile,
  me,
  neighbour,
  sort,
}: {
  position: number;
  percentile: number | null;
  me: RankedUser | undefined;
  /** The person directly ahead, or #2 when you lead; null when unknown. */
  neighbour: RankedUser | null;
  sort: SortOption;
}) {
  const leading = position === 1;
  let gap: string | null = null;
  let tied = false;
  let fill = 0;
  if (me && neighbour) {
    if (leading) {
      gap = distance(me, neighbour, sort);
      fill = 1;
    } else {
      gap = distance(neighbour, me, sort);
      tied = gap === null;
      fill = share(metricValue(me, sort), metricValue(neighbour, sort));
    }
  }
  const target = neighbour ? position + (leading ? 1 : -1) : null;
  return (
    <aside className={styles.you} aria-label="Your standing">
      <div className={styles.youPlace}>
        <span className={styles.youHash}>#</span>
        {position.toLocaleString()}
      </div>
      <div className={styles.youMid}>
        <div className={styles.youLine}>
          <strong className={styles.youScore}>{me ? score(me, sort) : "—"}</strong>
          {percentile !== null && <span className={styles.youTop}>Top {percentile}%</span>}
        </div>
        {neighbour && (
          <div
            className={styles.track}
            role="meter"
            aria-label={leading ? "Lead" : "Progress to next place"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fill * 100)}
            aria-valuetext={
              gap
                ? leading
                  ? `${gap} ahead of ${displayName(neighbour)}`
                  : `${gap} behind ${displayName(neighbour)}`
                : `Level with ${displayName(neighbour)}`
            }
          >
            <span className={styles.trackFill} style={{ transform: `scaleX(${fill})` }} />
          </div>
        )}
      </div>
      {neighbour && target !== null && (
        <div className={styles.youGap} aria-hidden="true">
          <Monogram entry={neighbour} className={styles.small} />
          <span className={styles.gapText}>
            {leading ? <Crown size={13} /> : tied ? <Equal size={13} /> : <ArrowUp size={13} />}
            {gap ? `+${gap}` : ""}
            <small>#{target}</small>
          </span>
        </div>
      )}
    </aside>
  );
}
