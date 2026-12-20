"use client";

import { useId, useState } from "react";
import { Button, Callout } from "@/app/components/aloft/ui";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import { countLabel, plannedNote, plural } from "./model";
import { SheetFooter, useSubmit } from "./sheet-parts";
import type { DeleteSheetProps } from "./types";
import shared from "./shared.module.css";
import styles from "./sheets.module.css";

const NAMES_SHOWN = 3;

export function DeleteSheet(props: DeleteSheetProps) {
  if (!props.open) return null;
  return <DeleteSheetBody {...props} />;
}

function DeleteSheetBody({ goals, quests, onClose, onConfirm }: DeleteSheetProps) {
  const [mode, setMode] = useState<"keep" | "delete">("keep");
  const { saving, error, run, close } = useSubmit(onClose);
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
        : `Delete ${countLabel(goalTotal, questTotal)}?`;

  const names = [...goalsToDelete.map((goal) => goal.title), ...ownQuests.map((quest) => quest.title)];
  const shown = names.slice(0, NAMES_SHOWN);
  const hidden = names.length - shown.length;

  const confirm = () => run(() => onConfirm(nested.length > 0 ? mode : "keep"));

  const buttonLabel =
    goalTotal > 0 && questTotal > 0
      ? `Delete ${goalTotal + questTotal} items`
      : goalTotal > 0
        ? `Delete ${plural(goalTotal, "goal", "goals")}`
        : `Delete ${plural(questTotal, "quest", "quests")}`;

  const note = planned > 0 ? plannedNote(planned, "will stay") : null;

  return (
    <HubSheet
      open
      onClose={close}
      title={title}
      footer={
        nothing ? (
          <SheetFooter error={null}>
            <Button className={styles.primary} onClick={onClose}>
              Close
            </Button>
          </SheetFooter>
        ) : (
          <SheetFooter error={error}>
            <div className={styles.footerRow}>
              <Button onClick={close} disabled={saving}>
                Cancel
              </Button>
              <Button className={shared.critical} onClick={() => void confirm()} disabled={saving} aria-busy={saving}>
                {saving ? "Deleting" : buttonLabel}
              </Button>
            </div>
          </SheetFooter>
        )
      }
    >
      <div className={styles.form}>
        {nothing ? (
          <p className={styles.hint}>{note ?? "Nothing is selected."}</p>
        ) : (
          <>
            <ul className={styles.names} aria-label="What will be deleted">
              {shown.map((name, i) => (
                <li key={`${i}-${name}`} title={name}>{name}</li>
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

            {note && <p className={styles.hint}>{note}</p>}
            <Callout tone="caution" title="This cannot be undone." />
          </>
        )}
      </div>
    </HubSheet>
  );
}
