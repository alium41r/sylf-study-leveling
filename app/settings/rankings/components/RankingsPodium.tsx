"use client";

import Link from "next/link";
import { Trophy, Users } from "lucide-react";
import {
  displayName,
  placeOf,
  score,
  type RankedUser,
  type SortOption,
  type TabOption,
} from "./rankingsModel";
import styles from "./RankingsSettingsScreen.module.css";

export function Monogram({
  entry,
  className = "",
}: {
  entry: RankedUser;
  className?: string;
}) {
  return (
    <span className={`${styles.avatar} ${className}`} aria-hidden="true">
      {displayName(entry).slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Top three in 2-1-3 order. Plinths rise once per scope/metric (keyed by the parent). */
export function Podium({
  entries,
  sort,
  scope,
}: {
  entries: RankedUser[];
  sort: SortOption;
  scope: TabOption;
}) {
  const top = entries.slice(0, 3);
  const order = top.length === 1 ? [0] : top.length === 2 ? [1, 0] : [1, 0, 2];
  return (
    <ol className={styles.podium} aria-label="Podium">
      {order.map((index) => {
        const entry = top[index];
        const place = placeOf(entry, scope);
        return (
          <li
            key={entry.id}
            className={styles.step}
            data-place={index + 1}
            data-you={entry.isCurrentUser || undefined}
            aria-label={`#${place} ${displayName(entry)}${entry.isCurrentUser ? " (you)" : ""}, ${score(entry, sort)}`}
          >
            <Monogram entry={entry} className={styles.podiumAvatar} />
            <span className={styles.podiumName} aria-hidden="true" title={displayName(entry)}>
              {entry.isCurrentUser ? "You" : displayName(entry)}
            </span>
            <span className={styles.podiumScore} aria-hidden="true">
              {score(entry, sort)}
            </span>
            <span className={styles.plinth} aria-hidden="true">
              <span className={styles.plinthBlock} />
              <span className={styles.plinthNumber}>
                {index === 0 && <Trophy size={16} />}
                {place}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Friends with only you: three ghost plinths and one action. */
export function GhostPodium() {
  return (
    <div className={styles.ghostWrap}>
      <div className={styles.podium} aria-hidden="true">
        {[2, 1, 3].map((place) => (
          <div key={place} className={`${styles.step} ${styles.ghost}`} data-place={place}>
            <span className={`${styles.avatar} ${styles.podiumAvatar}`} />
            <span className={styles.plinth}>
              <span className={styles.plinthBlock} />
              <span className={styles.plinthNumber}>{place}</span>
            </span>
          </div>
        ))}
      </div>
      <Link href="/social" className={styles.addFriends}>
        <Users size={16} aria-hidden="true" />
        Add friends
      </Link>
    </div>
  );
}

/** Loading placeholder shaped like the real page: podium, then rows. */
export function RankingsSkeleton() {
  return (
    <div className={styles.skel} aria-hidden="true">
      <div className={`${styles.stage} ${styles.skelStage}`}>
        <div className={styles.podium}>
          {[2, 1, 3].map((place) => (
            <div key={place} className={styles.step} data-place={place}>
              <span className={`sylf-shimmer ${styles.avatar} ${styles.podiumAvatar}`} />
              <span className={`sylf-shimmer ${styles.skelPlinth}`} style={{ height: `calc(var(--plinth-h) * var(--rise, 0.5))` }} />
            </div>
          ))}
        </div>
      </div>
      {[1, 2, 3].map((k) => (
        <div key={k} className={`sylf-shimmer ${styles.skelRow}`} />
      ))}
    </div>
  );
}
