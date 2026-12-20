import { Check } from "lucide-react";
import styles from "./alerts.module.css";

const R = 40;
const CIRC = 2 * Math.PI * R;
const SWEEP = CIRC * 0.75;

/** Volume dial: 270 degree arc plus a bell that gains sound arcs with the share of alerts on. */
export function AlertDial({ count, total, off, saved }: { count: number; total: number; off: boolean; saved: boolean }) {
  const safeTotal = Math.max(0, total);
  const safeCount = off ? 0 : Math.min(safeTotal, Math.max(0, count));
  const share = safeTotal > 0 ? safeCount / safeTotal : 0;
  const waves = off || safeCount === 0 ? 0 : Math.max(1, Math.ceil(share * 2));
  const label = off ? "Alerts off" : `${safeCount} of ${safeTotal} alerts on`;
  return (
    <div className={styles.dial} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={safeTotal} aria-valuenow={safeCount}>
      <svg viewBox="0 0 100 100" className={styles.dialSvg} aria-hidden="true" focusable="false">
        <circle className={styles.dialTrack} cx="50" cy="50" r={R} strokeDasharray={`${SWEEP} ${CIRC}`} transform="rotate(135 50 50)" />
        <circle
          className={styles.dialArc}
          cx="50"
          cy="50"
          r={R}
          strokeDasharray={`${SWEEP * share} ${CIRC}`}
          transform="rotate(135 50 50)"
        />
        <g className={`${styles.bell} ${off ? styles.bellOff : ""}`} transform="translate(38 34)">
          <path d="M10.268 21a2 2 0 0 0 3.464 0" />
          <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
        </g>
        {[1, 2].map((n) => (
          <g key={n} className={`${styles.wave} ${waves >= n ? styles.waveOn : ""}`}>
            <path d={`M${60 + n * 6} ${46 - n * 4} a${n * 4} ${n * 4} 0 0 1 0 ${n * 8}`} />
            <path d={`M${40 - n * 6} ${46 - n * 4} a${n * 4} ${n * 4} 0 0 0 0 ${n * 8}`} />
          </g>
        ))}
        {off && <line className={styles.slash} x1="37" y1="32" x2="63" y2="60" />}
      </svg>
      <span className={styles.dialCount}>
        <span className={styles.num}>{off ? 0 : count}</span>
        <span className={styles.numOf}>/{total}</span>
        <Check size={16} aria-hidden="true" className={`${styles.saveCheck} ${saved ? styles.saveCheckOn : ""}`} />
      </span>
    </div>
  );
}
