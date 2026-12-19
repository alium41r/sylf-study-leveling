import type { ModePlan } from "./modes-model";
import styles from "./ModesSettingsScreen.module.css";

/** Ring drawn to scale: focus arcs in accent, breaks quiet, one segment pair per round. Open-ended plans get an open arc. Decorative. */
export function ModeRing({ plan, stroke }: { plan: ModePlan; stroke: number }) {
  const radius = 50 - stroke / 2;
  const arc = (key: string, start: number, length: number, className: string, round = false) => (
    <circle
      key={key}
      className={className}
      cx={50}
      cy={50}
      r={radius}
      pathLength={100}
      strokeWidth={stroke}
      strokeLinecap={round ? "round" : "butt"}
      strokeDasharray={`${Math.max(length, 0.01)} ${100 - Math.max(length, 0.01)}`}
      strokeDashoffset={-start}
      transform="rotate(-90 50 50)"
    />
  );
  const arcs: React.ReactNode[] = [];
  if (plan.kind === "open") {
    arcs.push(arc("open", 4, 74, styles.arcFocus, true));
    if (plan.breakMinutes > 0) arcs.push(arc("rest", 84, 10, styles.arcRest, true));
  } else {
    const total = plan.total;
    const segments = plan.rounds.length * 2;
    const gap = segments > 2 ? Math.min(1.6, 16 / segments) : 1.2;
    let cursor = 0;
    plan.rounds.forEach((round, index) => {
      const focusLength = (round.focus / total) * 100;
      const restLength = (round.rest / total) * 100;
      arcs.push(arc(`f${index}`, cursor + gap / 2, focusLength - gap, styles.arcFocus));
      arcs.push(arc(`r${index}`, cursor + focusLength + gap / 2, restLength - gap, styles.arcRest));
      cursor += focusLength + restLength;
    });
  }
  return (
    <svg className={styles.ring} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle className={styles.track} cx={50} cy={50} r={radius} strokeWidth={stroke} />
      {arcs}
    </svg>
  );
}
