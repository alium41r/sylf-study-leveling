"use client";

import {
  displayName,
  metricValue,
  placeOf,
  score,
  share,
  type RankedUser,
  type SortOption,
  type TabOption,
} from "./rankingsModel";
import { Monogram } from "./RankingsPodium";
import styles from "./RankingsSettingsScreen.module.css";

/** Ranks 4+ as light rows with a faint bar proportional to the leader. */
export function Ladder({
  rows,
  leader,
  sort,
  scope,
}: {
  rows: RankedUser[];
  leader: RankedUser;
  sort: SortOption;
  scope: TabOption;
}) {
  const top = metricValue(leader, sort);
  return (
    <ol className={styles.ladder} aria-label="Rankings">
      {rows.map((entry) => {
        const place = placeOf(entry, scope);
        return (
          <li
            key={entry.id}
            className={styles.row}
            data-you={entry.isCurrentUser || undefined}
            aria-current={entry.isCurrentUser ? "true" : undefined}
            aria-label={`#${place} ${displayName(entry)}${entry.isCurrentUser ? " (you)" : ""}, ${score(entry, sort)}, rank ${entry.hunterRank}`}
            style={{
              ["--fill" as string]: Math.max(0.04, share(metricValue(entry, sort), top)),
            }}
          >
            <span className={styles.place} aria-hidden="true">
              {place}
            </span>
            <Monogram entry={entry} />
            <span className={styles.rowName} aria-hidden="true" title={displayName(entry)}>
              {entry.isCurrentUser ? "You" : displayName(entry)}
            </span>
            <span className={styles.rowScore} aria-hidden="true">
              {score(entry, sort)}
            </span>
            <span className={styles.badge} aria-hidden="true">
              {entry.hunterRank}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
