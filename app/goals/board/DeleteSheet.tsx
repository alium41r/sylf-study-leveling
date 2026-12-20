"use client";

import { useId, useState } from "react";
import { Button, Callout } from "@/app/components/aloft/ui";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import type { DeleteSheetProps } from "./types";
import styles from "./sheets.module.css";

const NAMES_SHOWN = 3;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function describe(goals: number, quests: number): string {
  const parts: string[] = [];
  if (goals > 0) parts.push(plural(goals, "goal", "goals"));
  if (quests > 0) parts.push(plural(quests, "quest", "quests"));
  return parts.join(" and ");
}

export function DeleteSheet(props: DeleteSheetProps) {
  if (!props.open) return null;
  return <DeleteSheetBody {...props} />;
}

function DeleteSheetBody({ goals, quests, onClose, onConfirm }: DeleteSheetProps) {
  const [mode, setMode] = useState<"keep" | "delete">("keep");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groupId = useId();

  const goalsToDelete = goals.filter((goal) => !goal.isPlanned);
  const ownQuests = quests.filter((quest) => !quest.isPlanned);
  const ownIds = new Set(ownQuests.map((quest) => quest.id));
  // Quests inside the doomed goals that were not also picked on their own: the ones the radio decides.
  const nested = goalsToDelete.flatMap((goal) => goal.quests).filter((quest) => !quest.isPlanned && !ownIds.has(quest.id));
  const planned = goals.length - goalsToDelete.length + (quests.length - ownQuests.length);

  const questTotal = ownQuests.length + (mode === "delete" ? nested.length : 0);
  const goalTotal = goalsToDelete.length;
  const nothing = goalTotal + ownQuests.length === 0;

  const title = nothing
    ? "Nothing to delete"
    : goalTotal === 1 && questTotal === 0 && mode === "keep" && ownQuests.length === 0
      ? "Delete this goal?"
      : goalTotal === 0 && ownQuests.length === 1
        ? "Delete this quest?"
        : `Delete ${describe(goalTotal, questTotal)}?`;

  const names = [...goalsToDelete.map((goal) => goal.title), ...ownQuests.map((quest) => quest.title)];
  const shown = names.slice(0, NAMES_SHOWN);
  const hidden = names.length - shown.length;

  async function confirm() {
    if (saving || nothing) return;
    setSaving(true);
    setError(null);
    const result = await onConfirm(nested.length > 0 ? mode : "keep");
    if (result.ok) {
      onClose();
      return;
    }
    setSaving(false);
    setError(result.message);
  }

  const plannedNote = planned > 0 ? `${planned} belong${planned === 1 ? "s" : ""} to a study plan and will stay.` : null;

  return (
    <HubSheet
      open
      onClose={onClose}
      title={title}
      footer={
        nothing ? (
          <div className={styles.footer}>
            <Button className={styles.primary} onClick={onClose}>
              Close
            </Button>
          </div>
        ) : (
          <div className={styles.footer}>
            {error && (
              <div role="alert" className={styles.status}>
                <Callout tone="critical" title={error} />
              </div>
            )}
            <div className={styles.footerRow}>
              <Button onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button className={styles.destructive} onClick={() => void confirm()} disabled={saving} aria-busy={saving}>
                {saving ? "Deleting" : `Delete ${describe(goalTotal, questTotal)}`}
              </Button>
            </div>
          </div>
        )
      }
    >
      <div className={styles.form}>
        {nothing ? (
          <p className={styles.hint}>{plannedNote ?? "Nothing is selected."}</p>
        ) : (
          <>
            <ul className={styles.names} aria-label="What will be deleted">
              {shown.map((name, i) => (
                <li key={`${i}-${name}`}>{name}</li>
              ))}
              {hidden > 0 && <li className={styles.more}>and {hidden} more</li>}
            </ul>

            {nested.length > 0 && (
              <fieldset className={styles.choice} role="radiogroup">
                <legend className={styles.label}>
                  {goalTotal === 1 ? "This goal has" : "These goals have"} {plural(nested.length, "quest", "quests")}
                </legend>
                <label className={styles.check} data-checked={mode === "keep"}>
                  <input type="radio" name={groupId} checked={mode === "keep"} onChange={() => setMode("keep")} />
                  <span>Keep {nested.length === 1 ? "it" : `their ${nested.length} quests`} as standalone</span>
                </label>
                <label className={styles.check} data-checked={mode === "delete"}>
                  <input type="radio" name={groupId} checked={mode === "delete"} onChange={() => setMode("delete")} />
                  <span>Delete {nested.length === 1 ? "it" : `their ${nested.length} quests`} too</span>
                </label>
              </fieldset>
            )}

            {plannedNote && <p className={styles.hint}>{plannedNote}</p>}
            <Callout tone="caution" title="This cannot be undone." />
          </>
        )}
      </div>
    </HubSheet>
  );
}
