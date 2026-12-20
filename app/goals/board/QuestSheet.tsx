"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { ChipGroup, Segmented } from "@/app/components/aloft/ui";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import { GoalPicker } from "./GoalPicker";
import { addDays, clampMinutes, DEFAULT_QUEST_MINUTES, MAX_QUEST_MINUTES, MIN_QUEST_MINUTES } from "./model";
import { DateInput, DescriptionField, PrimaryButton, SheetFooter, TitleField, useFineAutofocus, useSubmit } from "./sheet-parts";
import type { QuestDifficulty, QuestSheetProps } from "./types";
import shared from "./shared.module.css";
import styles from "./sheets.module.css";

const MINUTE_CHIPS = [25, 45, 60, 90, 120];

const DIFFICULTIES: { value: QuestDifficulty; label: string }[] = [
  { value: "EASY", label: "Easy" },
  { value: "NORMAL", label: "Normal" },
  { value: "HARD", label: "Hard" },
  { value: "EXPERT", label: "Expert" },
];

type DateChip = "today" | "tomorrow";

export function QuestSheet(props: QuestSheetProps) {
  if (!props.open) return null;
  return <QuestSheetBody key={props.quest?.id ?? "new"} {...props} />;
}

function QuestSheetBody({ quest, goals, initialGoalId, today, onClose, onSubmit, onDelete }: QuestSheetProps) {
  const editing = quest !== null;
  const [title, setTitle] = useState(quest?.title ?? "");
  const [description, setDescription] = useState(quest?.description ?? "");
  const [goalId, setGoalId] = useState<number | null>(quest ? quest.goalId : initialGoalId);
  const [minutesText, setMinutesText] = useState(String(quest?.requiredMinutes ?? DEFAULT_QUEST_MINUTES));
  const [date, setDate] = useState(quest ? quest.scheduledFor : today);
  const [difficulty, setDifficulty] = useState<QuestDifficulty>(quest?.difficulty ?? "NORMAL");
  const { saving, error, setError, run, close } = useSubmit(onClose);
  const titleRef = useFineAutofocus<HTMLInputElement>();
  const id = useId();

  const tomorrow = addDays(today, 1);
  const minutesChip = MINUTE_CHIPS.map(String).find((chip) => chip === minutesText.trim()) ?? "";
  const dateChip: DateChip | "" = date === today ? "today" : date === tomorrow ? "tomorrow" : "";

  function submit() {
    if (saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Give the quest a title.");
      titleRef.current?.focus();
      return;
    }
    const minutes = clampMinutes(minutesText);
    setMinutesText(String(minutes));
    void run(() => onSubmit({ title: trimmed, description: description.trim(), minutes, difficulty, scheduledFor: date || today, goalId }));
  }

  return (
    <HubSheet
      open
      onClose={close}
      title={editing ? "Edit quest" : "New quest"}
      footer={
        <SheetFooter error={error}>
          <PrimaryButton saving={saving} label={editing ? "Save quest" : "Add quest"} onClick={submit} />
        </SheetFooter>
      }
    >
      <div className={styles.form}>
        <TitleField id={`${id}-title`} inputRef={titleRef} value={title} placeholder="What will you study?" onChange={setTitle} onEnter={submit} />

        <div className={styles.section}>
          <span className={styles.label}>Goal</span>
          <GoalPicker goals={goals} value={goalId} onChange={setGoalId} currentGoalId={quest?.goalId ?? null} label="Goal" />
        </div>

        <div className={styles.section}>
          <label className={styles.label} htmlFor={`${id}-minutes`}>Minutes</label>
          <ChipGroup
            className={styles.chips}
            label="Minutes shortcuts"
            value={minutesChip}
            options={MINUTE_CHIPS.map((minutes) => ({ value: String(minutes), label: String(minutes) }))}
            onChange={setMinutesText}
          />
          <input
            id={`${id}-minutes`}
            type="number"
            inputMode="numeric"
            className={`${shared.input} ${styles.minutesInput}`}
            min={MIN_QUEST_MINUTES}
            max={MAX_QUEST_MINUTES}
            step={5}
            value={minutesText}
            onChange={(event) => setMinutesText(event.target.value)}
            onBlur={() => setMinutesText(String(clampMinutes(minutesText)))}
          />
          <p className={styles.hint}>{MIN_QUEST_MINUTES} to {MAX_QUEST_MINUTES} minutes</p>
        </div>

        <div className={styles.section}>
          <label className={styles.label} htmlFor={`${id}-date`}>Date</label>
          <ChipGroup<DateChip>
            className={styles.chips}
            label="Date shortcuts"
            value={dateChip as DateChip}
            options={[
              { value: "today", label: "Today" },
              { value: "tomorrow", label: "Tomorrow" },
            ]}
            onChange={(next) => setDate(next === "today" ? today : tomorrow)}
          />
          <DateInput id={`${id}-date`} value={date} min={today} onChange={setDate} />
        </div>

        <div className={styles.section} data-simple-hide>
          <span className={styles.label}>Difficulty</span>
          <Segmented<QuestDifficulty> label="Difficulty" value={difficulty} options={DIFFICULTIES} onChange={setDifficulty} />
        </div>

        <DescriptionField id={`${id}-description`} value={description} placeholder="Pages, paper numbers, what to practise" onChange={setDescription} />

        {editing && onDelete && (
          <button type="button" className={styles.ghostDanger} disabled={saving} onClick={() => onDelete(quest)}>
            <Trash2 size={18} aria-hidden="true" />
            Delete quest
          </button>
        )}
      </div>
    </HubSheet>
  );
}
