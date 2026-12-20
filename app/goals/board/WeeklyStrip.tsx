import { ProgressBar } from "@/app/components/aloft/ui";
import { formatMinutes, plural } from "./model";
import type { WeeklyQuest } from "./types";
import styles from "./WeeklyStrip.module.css";

export function WeeklyStrip({ weekly }: { weekly: WeeklyQuest }) {
  const target = Math.max(0, weekly.targetMinutes);
  const percent = weekly.isCompleted ? 100 : target > 0 ? Math.round((weekly.progressMinutes / target) * 100) : weekly.percentComplete;
  const days = weekly.daysRemaining;
  const status = weekly.isCompleted ? "Done" : days <= 0 ? "Last day" : `${plural(days, "day", "days")} left`;

  return (
    <div className={styles.strip} data-simple-hide>
      <ProgressBar label="Weekly quest" value={percent / 100} />
      <div className={styles.foot}>
        <span>
          <span className={styles.part}>{formatMinutes(weekly.progressMinutes)}{target > 0 ? ` of ${formatMinutes(target)}` : ""}</span>
          <span className={styles.part}>{status}</span>
        </span>
        <span className={styles.reward}>+{weekly.xpReward} XP</span>
      </div>
    </div>
  );
}
