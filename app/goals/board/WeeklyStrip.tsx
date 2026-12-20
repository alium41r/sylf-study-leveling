import { Check, Flag } from "lucide-react";
import { formatMinutes } from "./model";
import type { WeeklyQuest } from "./types";
import styles from "./WeeklyStrip.module.css";

export interface WeeklyStripProps { weekly: WeeklyQuest }

export function WeeklyStrip({ weekly }: WeeklyStripProps) {
  const target = Math.max(0, weekly.targetMinutes);
  const percent = weekly.isCompleted ? 100 : Math.max(0, Math.min(100, target > 0 ? Math.round((weekly.progressMinutes / target) * 100) : weekly.percentComplete));
  const days = weekly.daysRemaining;
  const status = weekly.isCompleted ? "Done" : days <= 0 ? "Last day" : `${days} ${days === 1 ? "day" : "days"} left`;

  return (
    <div className={styles.strip} data-simple-hide>
      <div className={styles.head}>
        <span className={styles.name}>{weekly.isCompleted ? <Check size={14} aria-hidden="true" /> : <Flag size={14} aria-hidden="true" />}Weekly quest</span>
        <span className={styles.status}>{status}</span>
      </div>
      <div className={styles.bar} role="progressbar" aria-label="Weekly quest progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span className={styles.fill} style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      <div className={styles.foot}>
        <span>{formatMinutes(weekly.progressMinutes)}{target > 0 ? ` of ${formatMinutes(target)}` : ""}</span>
        <span className={styles.reward}>+{weekly.xpReward} XP</span>
      </div>
    </div>
  );
}
