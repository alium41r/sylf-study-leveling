"use client";

import { useState, type CSSProperties } from "react";
import { AlertTriangle, CheckCircle2, Pencil, Trash2, Target, X } from "lucide-react";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { daysUntil, formatGoalDeadline, resolveGoalColor } from "@/lib/goal-theme";
import { formatMinutes } from "./model";
import { Pane } from "./Pane";
import { QuestList } from "./QuestList";
import { QuestTrack } from "./QuestTrack";
import { QuickAdd } from "./QuickAdd";
import type { GoalDetailPaneProps, GoalWithQuests } from "./types";
import styles from "./GoalDetailPane.module.css";

function Description({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 120 || text.includes("\n");
  return (
    <div className={styles.description}>
      <p className={`${styles.descriptionText} ${expanded ? "" : styles.clamped}`}>{text}</p>
      {long ? (
        <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Less" : "More"}
        </button>
      ) : null}
    </div>
  );
}

function summary(goal: GoalWithQuests): string {
  if (goal.total === 0) return "No quests yet";
  if (goal.open === 0) return `${goal.total} of ${goal.total} done`;
  return `${formatMinutes(goal.minutesLeft)} left · ${goal.open} open`;
}

export function GoalDetailPane({
  goal, today, busyQuestIds, onComplete, onEditQuest, selecting, selection, onToggleQuest, onToggleGoal,
  onEditGoal, onDeleteGoal, onFinishGoal, onQuickAdd, onNewQuest,
}: GoalDetailPaneProps) {
  if (!goal) {
    return (
      <Pane title="Goal" className={styles.pane}>
        <div className={styles.placeholder}>
          <Target size={28} aria-hidden="true" />
          <p className={styles.placeholderText}>Pick a goal to see its quests here, or create one to get started.</p>
        </div>
      </Pane>
    );
  }

  const theme = resolveGoalColor(goal.color);
  const active = goal.status === "ACTIVE";
  const now = today || undefined;
  const overdue = active && goal.targetDate !== null && daysUntil(goal.targetDate, now) < 0;
  const deadline = goal.targetDate ? formatGoalDeadline(goal.targetDate, now) : null;
  const allDone = active && goal.total > 0 && goal.open === 0;

  return (
    <Pane
      key={goal.id}
      title={goal.title}
      className={styles.pane}
      style={{ "--goal": theme.base } as CSSProperties}
      action={
        <div className={styles.actions}>
          <IconButton label="Edit goal" icon={<Pencil size={18} aria-hidden="true" />} onClick={() => onEditGoal(goal)} />
          <IconButton label="Delete goal" icon={<Trash2 size={18} aria-hidden="true" />} onClick={() => onDeleteGoal(goal)} />
        </div>
      }
    >
      <div className={styles.hero}>
        <div className={styles.band} aria-hidden="true" />
        <p className={styles.facts}>
          {!active ? <span className={styles.fact}>{goal.status === "COMPLETED" ? <CheckCircle2 size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}{goal.status === "COMPLETED" ? "Finished" : "Failed"}</span> : null}
          {deadline ? (
            <span className={`${styles.fact} ${overdue ? styles.overdue : ""}`}>
              {overdue ? <AlertTriangle size={14} aria-hidden="true" /> : null}
              {deadline}
            </span>
          ) : null}
          <span className={styles.fact}>{summary(goal)}</span>
        </p>
        <QuestTrack quests={goal.quests} size="large" />
        {goal.description ? <Description key={goal.id} text={goal.description} /> : null}
        {allDone ? (
          <div className={styles.finishCall}>
            <p className={styles.finishText}>Every quest is done. Nice work.</p>
            <Button variant="emphasis" icon={<CheckCircle2 size={16} aria-hidden="true" />} onClick={() => onFinishGoal(goal)}>
              Mark goal finished
            </Button>
          </div>
        ) : null}
      </div>

      {active ? (
        <QuickAdd
          label="Add a quest to this goal"
          placeholder="Add a quest to this goal"
          disabledReason={goal.isPlanned ? "This goal belongs to a study plan. Add quests in the Planner." : undefined}
          onAdd={(title) => onQuickAdd(title, goal.id)}
          onMore={() => onNewQuest(goal.id)}
        />
      ) : null}

      {goal.quests.length === 0 ? (
        <p className={styles.noQuests}>No quests yet. Add the first one above.</p>
      ) : (
        <QuestList
          quests={goal.quests}
          accent={theme.base}
          draggable
          today={today}
          busyQuestIds={busyQuestIds}
          onComplete={onComplete}
          onEditQuest={onEditQuest}
          selecting={selecting}
          selection={selection}
          onToggleQuest={onToggleQuest}
          onToggleGoal={onToggleGoal}
        />
      )}
    </Pane>
  );
}
