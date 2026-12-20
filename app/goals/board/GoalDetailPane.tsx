"use client";

import { useState } from "react";
import { CheckCircle2, Pencil, Trash2, Target } from "lucide-react";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { GoalDeadline, goalStyle } from "./goal-ui";
import { formatMinutes, PLANNER_GOAL_MESSAGE } from "./model";
import { Pane } from "./Pane";
import { QuestList } from "./QuestList";
import { QuestTrack } from "./QuestTrack";
import { QuickAdd } from "./QuickAdd";
import type { GoalDetailPaneProps } from "./types";
import shared from "./shared.module.css";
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

export function GoalDetailPane({ goal, onEditGoal, onDeleteGoal, onFinishGoal, onQuickAdd, onNewQuest, ...rest }: GoalDetailPaneProps) {
  if (!goal) {
    return (
      <Pane title="Goal" className={styles.pane}>
        <div className={shared.emptyState}>
          <Target size={28} aria-hidden="true" />
          <p className={shared.emptyText}>Pick a goal to see its quests here, or create one to get started.</p>
        </div>
      </Pane>
    );
  }

  const active = goal.status === "ACTIVE";
  const allDone = active && goal.total > 0 && goal.open === 0;

  return (
    <Pane
      key={goal.id}
      title={goal.title}
      className={styles.pane}
      dense
      style={goalStyle(goal.color)}
      mark={<span className={styles.titleMark} aria-hidden="true" />}
      action={
        // The server refuses edits and deletes on a planner goal, so the buttons are not offered.
        goal.isPlanned ? undefined : (
          <div className={styles.actions}>
            <IconButton className={shared.ghostIcon} label="Edit goal" icon={<Pencil size={18} aria-hidden="true" />} onClick={() => onEditGoal(goal)} />
            <IconButton className={shared.ghostIcon} label="Delete goal" icon={<Trash2 size={18} aria-hidden="true" />} onClick={() => onDeleteGoal(goal)} />
          </div>
        )
      }
    >
      <div className={styles.hero}>
        <p className={styles.facts}>
          <GoalDeadline goal={goal} today={rest.today} />
          {goal.open > 0 ? <span>{formatMinutes(goal.minutesLeft)} left</span> : null}
          {goal.open > 0 ? <span>{goal.open} open</span> : null}
        </p>
        {/* Progress is read from the track; with no quests the line below says so. */}
        {goal.total > 0 ? <QuestTrack quests={goal.quests} size="large" /> : null}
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
          disabledReason={goal.isPlanned ? PLANNER_GOAL_MESSAGE : undefined}
          onAdd={(title) => onQuickAdd(title, goal.id)}
          onMore={() => onNewQuest(goal.id)}
        />
      ) : null}

      {goal.quests.length === 0 ? (
        <p className={styles.noQuests}>No quests yet. Add the first one above.</p>
      ) : (
        <QuestList quests={goal.quests} draggable {...rest} />
      )}
    </Pane>
  );
}
