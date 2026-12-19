"use client";

import { Check } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import type { EnrichedAchievement } from "@/lib/achievements-catalog";
import { HubSheet } from "../../components/hub";
import { MedallionFace, MetricUnit, Reward } from "./Medallion";
import { isReady } from "./achievementsLogic";
import styles from "./achievements.module.css";

export function AchievementSheet({
  entry,
  claiming,
  busy,
  onClaim,
  onClose,
}: {
  entry: EnrichedAchievement | null;
  claiming: string | null;
  busy: boolean;
  onClaim: (entry: EnrichedAchievement) => void;
  onClose: () => void;
}) {
  return (
    <HubSheet open={entry !== null} onClose={onClose} title={entry?.title ?? ""}>
      {entry && (
        <div className={styles.sheetStack}>
          <MedallionFace entry={entry} size={150} />
          <div className={styles.facts}>
            <span className={styles.bigNum}>
              {Math.min(entry.currentProgress, entry.target).toLocaleString()} /{" "}
              {entry.target.toLocaleString()}
            </span>
            <MetricUnit metric={entry.metric} />
          </div>
          <p className={styles.sheetText}>{entry.description}</p>
          <Reward reward={entry.reward} />
          <span className={styles.tag}>{entry.rarity}</span>
          {entry.isClaimed ? (
            <span className={styles.done}>
              <Check size={18} aria-hidden="true" />
              Claimed
            </span>
          ) : isReady(entry) ? (
            <Button
              variant="emphasis"
              aria-label={`Claim ${entry.title}`}
              disabled={busy}
              onClick={() => onClaim(entry)}
            >
              {claiming === entry.id ? "Claiming…" : "Claim"}
            </Button>
          ) : null}
        </div>
      )}
    </HubSheet>
  );
}
