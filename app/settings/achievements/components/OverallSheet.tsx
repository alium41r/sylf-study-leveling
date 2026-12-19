"use client";

import { Archive } from "lucide-react";
import type {
  AchievementCategory,
  EnrichedAchievement,
} from "@/lib/achievements-catalog";
import { HubSheet, Ring } from "../../components/hub";
import { CATEGORY_ICONS } from "./Medallion";
import styles from "./achievements.module.css";

export function OverallSheet({
  open,
  onClose,
  achievements,
  categories,
  retiredCount,
}: {
  open: boolean;
  onClose: () => void;
  achievements: EnrichedAchievement[];
  categories: AchievementCategory[];
  retiredCount: number;
}) {
  const claimed = achievements.filter((entry) => entry.isClaimed).length;
  return (
    <HubSheet open={open} onClose={onClose} title="Progress">
      <div className={styles.sheetStack}>
        <Ring
          value={claimed}
          max={Math.max(achievements.length, 1)}
          size={150}
          label={`${claimed} of ${achievements.length} claimed`}
        >
          <span className={styles.bigNum}>
            {claimed}/{achievements.length}
          </span>
        </Ring>
        <ul className={styles.cats}>
          {categories.map((name) => {
            const entries = achievements.filter((entry) => entry.category === name);
            const done = entries.filter((entry) => entry.isClaimed).length;
            return (
              <li key={name} className={styles.catRow}>
                <span aria-hidden="true" style={{ display: "inline-flex" }}>
                  {CATEGORY_ICONS[name]}
                </span>
                <div className={styles.catBar}>
                  <span className={styles.catName}>{name}</span>
                  <div
                    className={styles.catTrack}
                    role="progressbar"
                    aria-label={name}
                    aria-valuemin={0}
                    aria-valuemax={entries.length}
                    aria-valuenow={done}
                  >
                    {done > 0 && (
                      <span
                        className={styles.catFill}
                        style={{ width: `${(done / Math.max(entries.length, 1)) * 100}%` }}
                      />
                    )}
                  </div>
                </div>
                <span className={styles.catCount}>
                  {done}/{entries.length}
                </span>
              </li>
            );
          })}
        </ul>
        {retiredCount > 0 && (
          <span
            className={styles.retired}
            role="img"
            aria-label={`${retiredCount} retired achievements kept in your history`}
          >
            <Archive size={16} aria-hidden="true" />
            Retired {retiredCount}
          </span>
        )}
      </div>
    </HubSheet>
  );
}
