import type { BoardQuest } from "./types";
import styles from "./QuestTrack.module.css";

const CONTINUOUS_ABOVE = 16;

export interface QuestTrackProps {
  quests: Pick<BoardQuest, "id" | "status">[];
  size?: "small" | "large";
}

export function questTrackLabel(quests: Pick<BoardQuest, "status">[]): string {
  const done = quests.filter((q) => q.status === "COMPLETED").length;
  if (quests.length === 0) return "No quests yet";
  return `${done} of ${quests.length} ${quests.length === 1 ? "quest" : "quests"} done`;
}

/** One segment per quest, so a goal's progress reads as a row of steps instead of a bare percentage. */
export function QuestTrack({ quests, size = "small" }: QuestTrackProps) {
  const label = questTrackLabel(quests);
  const done = quests.filter((q) => q.status === "COMPLETED").length;
  const failed = quests.filter((q) => q.status === "FAILED").length;
  const sizeClass = size === "large" ? styles.large : styles.small;

  if (quests.length === 0) {
    return <div role="img" aria-label={label} className={`${styles.track} ${sizeClass} ${styles.empty}`} />;
  }

  const continuous = quests.length > CONTINUOUS_ABOVE;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={quests.length}
      aria-valuenow={done}
      aria-valuetext={label}
      className={`${styles.track} ${sizeClass}`}
    >
      {continuous ? (
        <>
          <span className={`${styles.run} ${styles.runDone}`} style={{ flexGrow: done }} />
          <span className={`${styles.run} ${styles.runFailed}`} style={{ flexGrow: failed }} />
          <span className={styles.run} style={{ flexGrow: quests.length - done - failed }} />
        </>
      ) : (
        quests.map((q) => (
          <span
            key={q.id}
            className={`${styles.segment} ${q.status === "COMPLETED" ? styles.done : q.status === "FAILED" ? styles.failed : ""}`}
          />
        ))
      )}
    </div>
  );
}
