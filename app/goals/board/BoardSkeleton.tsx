import styles from "./Board.module.css";

/** Same grid as the board, so nothing moves when the data arrives. Server-safe: loading.tsx uses it too. */
export function BoardSkeleton() {
  return (
    <div className={styles.page} aria-busy="true">
      <span className="sr-only" role="status">Loading objectives</span>
      <div className={styles.board} aria-hidden="true">
        <div className={styles.layout}>
          <div className={styles.header}>
            <div className={styles.heading}>
              <div className={`sylf-shimmer ${styles.skelBar}`} style={{ width: 140, height: 28 }} />
            </div>
            <div className={`sylf-shimmer ${styles.skelBar}`} style={{ width: 88, height: 44 }} />
          </div>
          <div className={styles.grid}>
            {(["goals", "detail", "standalone"] as const).map((area) => (
              <div key={area} className={`${styles.cell} ${styles[area]}`}>
                <div className={styles.skelPane} style={{ height: "100%" }}>
                  <div className={`sylf-shimmer ${styles.skelBar}`} style={{ width: "50%" }} />
                  <div className={`sylf-shimmer ${styles.skelRow}`} />
                  <div className={`sylf-shimmer ${styles.skelRow}`} />
                  <div className={`sylf-shimmer ${styles.skelRow}`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
