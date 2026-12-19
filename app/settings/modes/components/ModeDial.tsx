import { Coffee, Infinity as InfinityIcon } from "lucide-react";
import { ModeRing } from "./ModeRing";
import { formatMinutes, type ModePlan } from "./modes-model";
import styles from "./ModesSettingsScreen.module.css";

export function dialLabel(name: string, plan: ModePlan): string {
  if (plan.kind === "open") return `${name}: open-ended`;
  const first = plan.rounds[0];
  const rounds = plan.rounds.length;
  return `${name}: ${rounds} ${rounds === 1 ? "round" : "rounds"}, ${first.focus}m focus, ${first.rest}m break, ${formatMinutes(plan.total)} in all`;
}

/** The hero dial: the whole session to scale, focus minutes big, break small. Redraws as settings change. */
export function ModeDial({ name, plan }: { name: string; plan: ModePlan }) {
  return (
    <div className={styles.dial} role="img" aria-label={dialLabel(name, plan)}>
      <ModeRing plan={plan} stroke={9} />
      <div className={styles.dialCentre}>
        {plan.kind === "fixed" ? (
          <>
            <strong className={styles.dialFocus} data-instrument>
              {plan.rounds[0].focus}
              <small>m</small>
            </strong>
            <span className={styles.dialBreak} data-instrument>
              <Coffee size={14} aria-hidden="true" />
              {plan.rounds[0].rest}m
            </span>
          </>
        ) : (
          <>
            <InfinityIcon size={44} strokeWidth={1.5} aria-hidden="true" />
            {plan.breakMinutes > 0 && (
              <span className={styles.dialBreak} data-instrument>
                <Coffee size={14} aria-hidden="true" />
                {plan.adaptiveBreak ? "auto" : `${plan.breakMinutes}m`}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
