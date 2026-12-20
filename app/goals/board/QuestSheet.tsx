"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button, Callout, ChipGroup, Segmented } from "@/app/components/aloft/ui";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import { GoalPicker } from "./GoalPicker";
import { addDays, useFineAutofocus } from "./sheet-utils";
import type { QuestDifficulty, QuestSheetProps } from "./types";
import styles from "./sheets.module.css";

const MIN_MINUTES = 15;
const MAX_MINUTES = 240;
const DEFAULT_MINUTES = 45;
const TITLE_MAX = 200;
const MINUTE_CHIPS = [25, 45, 60, 90, 120];

const DIFFICULTIES: { value: QuestDifficulty; label: string }[] = [
  { value: "EASY", label: "Easy" },
  { value: "NORMAL", label: "Normal" },
  { value: "HARD", label: "Hard" },
  { value: "EXPERT", label: "Expert" },
];

type DateChip = "today" | "tomorrow";

function clampMinutes(raw: string): number {
  const parsed = Math.round(Number(raw));
  if (!Number.isFinite(parsed) || raw.trim() === "") return DEFAULT_MINUTES;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, parsed));
}

export function QuestSheet(props: QuestSheetProps) {
  if (!props.open) return null;
  return <QuestSheetBody key={props.quest?.id ?? "new"} {...props} />;
}

function QuestSheetBody({ quest, goals, initialGoalId, today, onClose, onSubmit, onDelete }: QuestSheetProps) {
  const editing = quest !== null;
  const [title, setTitle] = useState(quest?.title ?? "");
  const [description, setDescription] = useState(quest?.description ?? "");
  const [goalId, setGoalId] = useState<number | null>(quest ? quest.goalId : initialGoalId);
  const [minutesText, setMinutesText] = useState(String(quest?.requiredMinutes ?? DEFAULT_MINUTES));
  const [date, setDate] = useState(quest ? quest.scheduledFor : today);
  const [difficulty, setDifficulty] = useState<QuestDifficulty>(quest?.difficulty ?? "NORMAL");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useFineAutofocus<HTMLInputElement>();
  const id = useId();

  const tomorrow = addDays(today, 1);
  const minutesChip = MINUTE_CHIPS.map(String).find((chip) => chip === minutesText.trim()) ?? "";
  const dateChip: DateChip | "" = date === today ? "today" : date === tomorrow ? "tomorrow" : "";

  async function submit() {
    if (saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Give the quest a title.");
      titleRef.current?.focus();
      return;
    }
    const minutes = clampMinutes(minutesText);
    setMinutesText(String(minutes));
    setSaving(true);
    setError(null);
    const result = await onSubmit({
      title: trimmed,
      description: description.trim(),
      minutes,
      difficulty,
      scheduledFor: date || today,
      goalId,
    });
    if (result.ok) {
      onClose();
      return;
    }
    setSaving(false);
    setError(result.message);
  }

  function onTitleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  }

  return (
    <HubSheet
      open
      onClose={onClose}
      title={editing ? "Edit quest" : "New quest"}
      footer={
        <div className={styles.footer}>
          {error && (
            <div role="alert" className={styles.status}>
              <Callout tone="critical" title={error} />
            </div>
          )}
          <Button variant="emphasis" className={styles.primary} onClick={() => void submit()} disabled={saving} aria-busy={saving}>
            {saving ? "Saving" : editing ? "Save quest" : "Add quest"}
          </Button>
        </div>
      }
    >
      <div className={styles.form}>
        <div className={styles.section}>
          <label className={styles.label} htmlFor={`${id}-title`}>Title</label>
          <input
            id={`${id}-title`}
            ref={titleRef}
            className={styles.input}
            value={title}
            maxLength={TITLE_MAX}
            placeholder="What will you study?"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={onTitleKey}
          />
        </div>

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
            className={`${styles.input} ${styles.minutesInput}`}
            min={MIN_MINUTES}
            max={MAX_MINUTES}
            step={5}
            value={minutesText}
            onChange={(event) => setMinutesText(event.target.value)}
            onBlur={() => setMinutesText(String(clampMinutes(minutesText)))}
          />
          <p className={styles.hint}>{MIN_MINUTES} to {MAX_MINUTES} minutes</p>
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
          <input
            id={`${id}-date`}
            type="date"
            className={`${styles.input} ${styles.dateInput}`}
            value={date}
            min={today || undefined}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>

        <div className={styles.section} data-simple-hide>
          <span className={styles.label}>Difficulty</span>
          <Segmented<QuestDifficulty> label="Difficulty" value={difficulty} options={DIFFICULTIES} onChange={setDifficulty} />
        </div>

        <div className={styles.section} data-simple-hide>
          <label className={styles.label} htmlFor={`${id}-description`}>Description (optional)</label>
          <textarea
            id={`${id}-description`}
            className={styles.textarea}
            value={description}
            placeholder="Pages, paper numbers, what to practise"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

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
