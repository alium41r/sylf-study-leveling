import styles from "./CanvasSkeleton.module.css";

const DOCK_SLOTS = [0, 1, 2, 3, 4, 5, 6];

/** Loading page for the canvas: the dot grid, ghost windows and dock, drawn in CSS. No hooks, so it is server-safe. `still` shows the ghosts at full opacity with no motion, so a second skeleton over the first does not replay the entrance. */
export default function CanvasSkeleton({ still = false }: { still?: boolean } = {}) {
  return (
    <div className={`${styles.root}${still ? ` ${styles.still}` : ""}`} role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Opening Canvas</span>
      <div className={`${styles.window} ${styles.windowA}`} aria-hidden="true">
        <div className={`${styles.titleBar} sylf-shimmer`} />
        <div className={styles.body} />
      </div>
      <div className={`${styles.window} ${styles.windowB}`} aria-hidden="true">
        <div className={`${styles.titleBar} sylf-shimmer`} />
        <div className={styles.body} />
      </div>
      <div className={`${styles.window} ${styles.windowC}`} aria-hidden="true">
        <div className={`${styles.titleBar} sylf-shimmer`} />
        <div className={styles.body} />
      </div>
      <div className={styles.dock} aria-hidden="true">
        {DOCK_SLOTS.map((slot) => (
          <span key={slot} className={`${styles.slot} sylf-shimmer`} />
        ))}
      </div>
    </div>
  );
}
