import { plural } from "./model";
import type { BoardQuest } from "./types";
import styles from "./QuestTrack.module.css";

const CONTINUOUS_ABOVE = 16;

interface QuestTrackProps {
  quests: Pick<BoardQuest, "id" | "status">[];
  size?: "small" | "large";
}

/** Completed first, then failed, then open, so progress always fills from the left. */
const rank = (status: BoardQuest["status"]) => (status === "COMPLETED" ? 0 : status === "FAILED" ? 1 : 2);

/** One segment per quest, so a goal's progress reads as a row of steps instead of a bare percentage. */
export function QuestTrack({ quests, size = "small" }: QuestTrackProps) {
  const done = quests.filter((q) => q.status === "COMPLETED").length;
  const failed = quests.filter((q) => q.status === "FAILED").length;
  const label = quests.length === 0 ? "No quests yet" : `${done} of ${plural(quests.length, "quest", "quests")} done`;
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
      className={`${styles.track} ${sizeClass}`}
    >
      {continuous ? (
        <>
          <span className={`${styles.run} ${styles.runDone}`} style={{ flexGrow: done }} />
          <span className={`${styles.run} ${styles.runFailed}`} style={{ flexGrow: failed }} />
          <span className={styles.run} style={{ flexGrow: quests.length - done - failed }} />
        </>
      ) : (
        [...quests].sort((a, b) => rank(a.status) - rank(b.status)).map((q) => (
          <span
            key={q.id}
            className={`${styles.segment} ${q.status === "COMPLETED" ? styles.done : q.status === "FAILED" ? styles.failed : ""}`}
          />
        ))
      )}
    </div>
  );
}
