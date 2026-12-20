"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus, Target } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { GoalCard } from "./GoalCard";
import { Pane } from "./Pane";
import type { GoalsPaneProps } from "./types";
import styles from "./GoalsPane.module.css";

export function GoalsPane({ goals, openGoalId, onOpenGoal, onNewGoal, onDropQuests, selecting, selection, onToggleGoal, today }: GoalsPaneProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [showFinished, setShowFinished] = useState(false);
  const active = goals.filter((g) => g.status === "ACTIVE");
  const finished = goals.filter((g) => g.status !== "ACTIVE");
  const openIsFinished = finished.some((g) => g.id === openGoalId);
  // Selecting shows every goal, so nothing can be selected while hidden.
  const finishedVisible = showFinished || openIsFinished || selecting;

  // Scroll only the rail, never the page, so opening a goal does not jump the layout.
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || openGoalId === null || rail.scrollWidth <= rail.clientWidth) return;
    const item = rail.querySelector<HTMLElement>(`[data-goal-id="${openGoalId}"]`);
    if (!item) return;
    const railBox = rail.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(rail).scrollPaddingLeft) || 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollTo({ left: rail.scrollLeft + itemBox.left - railBox.left - padding, behavior: reduce ? "auto" : "smooth" });
  }, [openGoalId]);

  const renderCard = (goal: GoalsPaneProps["goals"][number]) => (
    <div key={goal.id} className={styles.item} data-goal-id={goal.id}>
      <GoalCard
        goal={goal}
        open={goal.id === openGoalId}
        today={today}
        selecting={selecting}
        selected={selection.goalIds.has(goal.id)}
        onOpen={onOpenGoal}
        onToggle={onToggleGoal}
        onDropQuests={onDropQuests}
      />
    </div>
  );

  return (
    <Pane
      title="Goals"
      count={goals.length}
      className={styles.pane}
      action={
        <Button size="small" variant="emphasis" icon={<Plus size={16} aria-hidden="true" />} className={styles.newButton} onClick={onNewGoal}>
          New goal
        </Button>
      }
    >
      {goals.length === 0 ? (
        <div className={styles.empty}>
          <Target size={28} aria-hidden="true" />
          <p className={styles.emptyText}>A goal groups the quests that lead to one result. Start with the thing you want to finish.</p>
          <Button variant="emphasis" icon={<Plus size={16} aria-hidden="true" />} onClick={onNewGoal}>Create a goal</Button>
        </div>
      ) : (
        <div ref={railRef} className={styles.list} data-single={goals.length === 1 ? "true" : undefined}>
          {active.map(renderCard)}
          {finished.length > 0 ? (
            <>
              <button
                type="button"
                className={styles.finishedToggle}
                aria-expanded={finishedVisible}
                aria-controls="goals-finished"
                onClick={() => setShowFinished((v) => !v)}
              >
                <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
                Finished ({finished.length})
              </button>
              <div id="goals-finished" className={styles.finished} data-open={finishedVisible ? "true" : "false"}>
                {finished.map(renderCard)}
              </div>
            </>
          ) : null}
        </div>
      )}
    </Pane>
  );
}
