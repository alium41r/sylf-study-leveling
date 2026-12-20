"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Check, Plus, X } from "lucide-react";
import { Button, Callout, ChipGroup, Disclosure, Segmented } from "@/app/components/aloft/ui";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import { DEFAULT_GOAL_COLOR, GOAL_COLOR_PALETTE, GOAL_COLOR_TOKENS, isGoalColorToken, type GoalColorToken } from "@/lib/goal-theme";
import { rovingKeys } from "./GoalPicker";
import { addDays, addMonths, OPEN_STATUSES, useFineAutofocus } from "./sheet-utils";
import type { EffortLevel, GoalSheetProps } from "./types";
import styles from "./sheets.module.css";

const MAX_FIRST_QUESTS = 12;
const TITLE_MAX = 200;

const EFFORT_OPTIONS: { value: EffortLevel; label: string; detail: string }[] = [
  { value: "RELAXED", label: "Casual", detail: "About 1 hour a day" },
  { value: "NORMAL", label: "Standard", detail: "About 2 hours a day" },
  { value: "INTENSE", label: "Focused", detail: "About 4 hours a day" },
  { value: "EXTREME", label: "Hardcore", detail: "6 hours or more a day" },
];

type DeadlineChip = "2w" | "1m" | "3m" | "none";

export function GoalSheet(props: GoalSheetProps) {
  if (!props.open) return null;
  return <GoalSheetBody key={props.goal?.id ?? "new"} {...props} />;
}

function GoalSheetBody({ goal, standalone, today, onClose, onSubmit }: GoalSheetProps) {
  const editing = goal !== null;
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ? goal.targetDate.slice(0, 10) : "");
  const [effort, setEffort] = useState<EffortLevel>(goal?.effortLevel ?? "NORMAL");
  const [color, setColor] = useState<GoalColorToken>(goal && isGoalColorToken(goal.color) ? goal.color : DEFAULT_GOAL_COLOR);
  const [questTitles, setQuestTitles] = useState<string[]>([]);
  const [draftQuest, setDraftQuest] = useState("");
  const [adopt, setAdopt] = useState<ReadonlySet<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useFineAutofocus<HTMLInputElement>();
  const quickId = useId();

  const chipDates: Record<Exclude<DeadlineChip, "none">, string> = {
    "2w": addDays(today, 14),
    "1m": addMonths(today, 1),
    "3m": addMonths(today, 3),
  };
  const chipValue: DeadlineChip | "" = targetDate === "" ? "none" : (Object.keys(chipDates) as Exclude<DeadlineChip, "none">[]).find((key) => chipDates[key] === targetDate) ?? "";
  const candidates = standalone.filter((quest) => !quest.isPlanned && OPEN_STATUSES.has(quest.status));

  function addDraftQuest() {
    const next = draftQuest.trim();
    if (!next || questTitles.length >= MAX_FIRST_QUESTS) return;
    setQuestTitles((list) => [...list, next]);
    setDraftQuest("");
  }

  async function submit() {
    if (saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Give the goal a title.");
      titleRef.current?.focus();
      return;
    }
    const pending = draftQuest.trim();
    const titles = pending && questTitles.length < MAX_FIRST_QUESTS ? [...questTitles, pending] : questTitles;
    setSaving(true);
    setError(null);
    const result = await onSubmit(
      { title: trimmed, description: description.trim(), targetDate: targetDate || null, effortLevel: effort, color },
      editing ? { questTitles: [], adoptQuestIds: [] } : { questTitles: titles, adoptQuestIds: [...adopt] },
    );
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

  function onQuestKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    addDraftQuest();
  }

  function toggleAdopt(id: number) {
    setAdopt((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  const selectedColorIndex = Math.max(0, GOAL_COLOR_TOKENS.indexOf(color));
  const effortDetail = EFFORT_OPTIONS.find((option) => option.value === effort)?.detail;
  const submitLabel = editing ? "Save goal" : "Create goal";

  return (
    <HubSheet
      open
      onClose={onClose}
      title={editing ? "Edit goal" : "New goal"}
      footer={
        <div className={styles.footer}>
          {error && (
            <div role="alert" className={styles.status}>
              <Callout tone="critical" title={error} />
            </div>
          )}
          <Button variant="emphasis" className={styles.primary} onClick={() => void submit()} disabled={saving} aria-busy={saving}>
            {saving ? "Saving" : submitLabel}
          </Button>
        </div>
      }
    >
      <div className={styles.form}>
        <div className={styles.section}>
          <label className={styles.label} htmlFor={`${quickId}-title`}>Title</label>
          <input
            id={`${quickId}-title`}
            ref={titleRef}
            className={styles.input}
            value={title}
            maxLength={TITLE_MAX}
            placeholder="What do you want to achieve?"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={onTitleKey}
          />
        </div>

        <div className={styles.section}>
          <span className={styles.label}>Deadline</span>
          <ChipGroup<DeadlineChip>
            className={styles.chips}
            label="Deadline shortcuts"
            value={chipValue as DeadlineChip}
            options={[
              { value: "2w", label: "2 weeks" },
              { value: "1m", label: "1 month" },
              { value: "3m", label: "3 months" },
              { value: "none", label: "No date" },
            ]}
            onChange={(next) => setTargetDate(next === "none" ? "" : chipDates[next])}
          />
          <input
            type="date"
            aria-label="Deadline date"
            className={`${styles.input} ${styles.dateInput}`}
            value={targetDate}
            min={today || undefined}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </div>

        <div className={styles.section}>
          <span className={styles.label} id={`${quickId}-colour`}>Colour</span>
          <div role="radiogroup" aria-labelledby={`${quickId}-colour`} className={styles.swatches}>
            {GOAL_COLOR_TOKENS.map((token, i) => {
              const theme = GOAL_COLOR_PALETTE[token];
              const selected = token === color;
              return (
                <button
                  key={token}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={theme.name}
                  title={theme.name}
                  tabIndex={i === selectedColorIndex ? 0 : -1}
                  className={styles.swatch}
                  style={{ "--goal": theme.base } as React.CSSProperties}
                  onClick={() => setColor(token)}
                  onKeyDown={(event) => rovingKeys(event, GOAL_COLOR_TOKENS.length, selectedColorIndex, (next) => setColor(GOAL_COLOR_TOKENS[next]))}
                >
                  <span className={styles.swatchDot}>{selected && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.section} data-simple-hide>
          <span className={styles.label}>Daily effort</span>
          <Segmented<EffortLevel> label="Daily effort" value={effort} options={EFFORT_OPTIONS.map(({ value, label }) => ({ value, label }))} onChange={setEffort} />
          {effortDetail && <p className={styles.hint}>{effortDetail}</p>}
        </div>

        <div className={styles.section} data-simple-hide>
          <label className={styles.label} htmlFor={`${quickId}-description`}>Description (optional)</label>
          <textarea
            id={`${quickId}-description`}
            className={styles.textarea}
            value={description}
            placeholder="Chapters, topics, what done looks like"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        {!editing && (
          <div className={styles.section}>
            <label className={styles.label} htmlFor={`${quickId}-quest`}>First quests (optional)</label>
            <div className={styles.addRow}>
              <input
                id={`${quickId}-quest`}
                className={styles.input}
                value={draftQuest}
                maxLength={TITLE_MAX}
                disabled={questTitles.length >= MAX_FIRST_QUESTS}
                placeholder="Type a quest and press Enter"
                autoComplete="off"
                enterKeyHint="enter"
                onChange={(event) => setDraftQuest(event.target.value)}
                onKeyDown={onQuestKey}
              />
              <Button
                className={styles.addButton}
                aria-label="Add quest to list"
                icon={<Plus size={18} aria-hidden="true" />}
                disabled={!draftQuest.trim() || questTitles.length >= MAX_FIRST_QUESTS}
                onClick={addDraftQuest}
              />
            </div>
            {questTitles.length > 0 && (
              <>
                <ul className={styles.queued} aria-label="Quests to create">
                  {questTitles.map((questTitle, i) => (
                    <li key={`${i}-${questTitle}`} className={styles.queuedItem}>
                      <span className={styles.queuedTitle}>{questTitle}</span>
                      <button type="button" className={styles.remove} aria-label={`Remove ${questTitle}`} onClick={() => setQuestTitles((list) => list.filter((_, index) => index !== i))}>
                        <X size={18} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className={styles.hint} data-instrument="true">
                  {questTitles.length} of {MAX_FIRST_QUESTS}
                </p>
              </>
            )}
          </div>
        )}

        {!editing && candidates.length > 0 && (
          <div className={styles.section}>
            <Disclosure title="Bring in standalone quests" detail={adopt.size > 0 ? `${adopt.size} selected` : `${candidates.length} available`}>
              <div className={styles.checks} role="group" aria-label="Standalone quests to bring in">
                {candidates.map((quest) => (
                  <label key={quest.id} className={styles.check} data-checked={adopt.has(quest.id)}>
                    <input type="checkbox" checked={adopt.has(quest.id)} onChange={() => toggleAdopt(quest.id)} />
                    <span>{quest.title}</span>
                  </label>
                ))}
              </div>
            </Disclosure>
          </div>
        )}

      </div>
    </HubSheet>
  );
}
