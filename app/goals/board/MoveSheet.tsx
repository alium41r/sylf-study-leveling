"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import { goalStyle } from "./goal-ui";
import { FILTER_FROM, filterGoals, GoalFilter } from "./GoalPicker";
import { canLink, plural } from "./model";
import type { MoveSheetProps } from "./types";
import shared from "./shared.module.css";
import styles from "./sheets.module.css";

const STANDALONE = "standalone";

export function MoveSheet(props: MoveSheetProps) {
  if (!props.open) return null;
  return <MoveSheetBody {...props} />;
}

function MoveSheetBody({ count, goals, onClose, onMove }: MoveSheetProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const [filter, setFilter] = useState("");

  const options = goals.filter(canLink);
  const visible = filterGoals(options, filter);
  const filtering = filter.trim() !== "";

  const close = () => {
    if (busyKey === null) onClose();
  };

  async function move(key: string, goalId: number | null) {
    if (busyKey) return;
    setBusyKey(key);
    setFailed(null);
    const result = await onMove(goalId);
    if (result.ok) {
      onClose();
      return;
    }
    setBusyKey(null);
    setFailed({ key, message: result.message });
  }

  const row = (key: string, goalId: number | null, title: string, note: string | null, color?: string) => {
    const busy = busyKey === key;
    return (
      <div key={key} className={styles.rowWrap}>
        <button
          type="button"
          className={styles.row}
          style={color ? goalStyle(color) : undefined}
          disabled={busyKey !== null && !busy}
          data-busy={busy}
          aria-busy={busy}
          aria-describedby={failed?.key === key ? `move-error-${key}` : undefined}
          onClick={() => void move(key, goalId)}
        >
          <span className={styles.mark} aria-hidden="true" />
          <span className={styles.rowText}>
            <span className={styles.rowTitle}>{title}</span>
            {(busy || note) && <span className={styles.rowNote}>{busy ? "Moving" : note}</span>}
          </span>
          {busy && <Loader2 size={18} className={`${styles.rowTail} ${shared.spin}`} aria-hidden="true" />}
        </button>
        {failed?.key === key && (
          <p id={`move-error-${key}`} role="alert" className={styles.rowError}>
            {failed.message}
          </p>
        )}
      </div>
    );
  };

  return (
    <HubSheet open onClose={close} title={`Move ${plural(count, "quest", "quests")} to`}>
      <div className={styles.form}>
        {options.length > FILTER_FROM && <GoalFilter value={filter} onChange={setFilter} />}
        <div className={`${styles.rows} ${styles.rowsTall}`}>
          {!filtering && row(STANDALONE, null, "Standalone", "Not part of a goal")}
          {visible.map((goal) => row(String(goal.id), goal.id, goal.title, `${goal.open} open`, goal.color))}
          {filtering && visible.length === 0 && <p className={styles.hint}>No goals match.</p>}
        </div>
      </div>
    </HubSheet>
  );
}
