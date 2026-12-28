"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronLeft, ChevronRight, Flag, ListTodo, Plus } from "lucide-react";
import { resolveGoalColor } from "@/lib/goal-theme";
import { GoalDetailPane } from "./GoalDetailPane";
import { GoalsPane } from "./GoalsPane";
import { StandalonePane } from "./StandalonePane";
import { isFinishedQuest } from "./model";
import type { BoardQuest, GoalWithQuests, Selection, WeeklyQuest, WriteResult } from "./types";
import styles from "./Board.module.css";

const SPLIT_GOALS_FOCUS = 0.75; // 3:1 Goals (left) : Standalone (right)
const SPLIT_STANDALONE_FOCUS = 0.25; // 1:3 Goals (left) : Standalone (right)

export interface MobileObjectivesSplitProps {
  today: string;
  goals: GoalWithQuests[];
  standalone: BoardQuest[];
  weekly: WeeklyQuest | null;
  openGoal: GoalWithQuests | null;
  goalDetailOpen: boolean;
  initialStandaloneFocus: boolean;
  selecting: boolean;
  selection: Selection;
  busyQuestIds: ReadonlySet<number>;
  onToggleGoal: (id: number) => void;
  onToggleQuest: (id: number) => void;
  onOpenGoal: (id: number) => void;
  onBackToGoals: () => void;
  onNewGoal: () => void;
  onNewQuest: (goalId: number | null) => void;
  onEditGoal: (goal: GoalWithQuests) => void;
  onDeleteGoal: (goal: GoalWithQuests) => void;
  onFinishGoal: (goal: GoalWithQuests) => void;
  onComplete: (id: number) => void;
  onEditQuest: (quest: BoardQuest) => void;
  onQuickAdd: (title: string, goalId: number | null) => Promise<WriteResult>;
  onDropQuests: (questIds: number[], goalId: number | null) => void;
}

/**
 * Mobile (< 768px) Objectives layout:
 * - Two side-by-side vertical sections in a 3:1 default ratio (75% Goals left, 25% minimized Standalone right).
 * - Draggable / tappable / keyboard-operable middle vertical border that shifts to 1:3 (25% Goals, 75% Standalone).
 * - Tapping any goal expands that goal's quests across the entire Objectives page with an "All goals" back button.
 */
export function MobileObjectivesSplit({
  today,
  goals,
  standalone,
  weekly,
  openGoal,
  goalDetailOpen,
  initialStandaloneFocus,
  selecting,
  selection,
  busyQuestIds,
  onToggleGoal,
  onToggleQuest,
  onOpenGoal,
  onBackToGoals,
  onNewGoal,
  onNewQuest,
  onEditGoal,
  onDeleteGoal,
  onFinishGoal,
  onComplete,
  onEditQuest,
  onQuickAdd,
  onDropQuests,
}: MobileObjectivesSplitProps) {
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState<number>(() =>
    initialStandaloneFocus ? SPLIT_STANDALONE_FOCUS : SPLIT_GOALS_FOCUS
  );
  const [isResizing, setIsResizing] = useState(false);

  // Land at the top when drilling into a goal so the back button and quest list start in view.
  useEffect(() => {
    if (goalDetailOpen && typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [goalDetailOpen, openGoal?.id]);

  const focusGoals = useCallback(() => setSplitRatio(SPLIT_GOALS_FOCUS), []);
  const focusStandalone = useCallback(() => setSplitRatio(SPLIT_STANDALONE_FOCUS), []);
  const toggleSplit = useCallback(() => {
    setSplitRatio((prev) => (prev >= 0.5 ? SPLIT_STANDALONE_FOCUS : SPLIT_GOALS_FOCUS));
  }, []);

  const handleDividerPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;

      const pointerId = event.pointerId;
      const startX = event.clientX;
      let dragged = false;
      let latestRatio = splitRatio;

      if (typeof event.currentTarget.setPointerCapture === "function") {
        try {
          event.currentTarget.setPointerCapture(pointerId);
        } catch {
          /* ignore synthetic pointer capture errors */
        }
      }

      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        if (!dragged && Math.abs(moveEvent.clientX - startX) < 6) return;
        if (!dragged) {
          dragged = true;
          setIsResizing(true);
        }
        const raw = (moveEvent.clientX - rect.left) / rect.width;
        latestRatio = Math.min(SPLIT_GOALS_FOCUS, Math.max(SPLIT_STANDALONE_FOCUS, raw));
        setSplitRatio(latestRatio);
      };

      const onEnd = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
        setIsResizing(false);

        if (!dragged) {
          toggleSplit();
          return;
        }
        if (latestRatio >= 0.62) setSplitRatio(SPLIT_GOALS_FOCUS);
        else if (latestRatio <= 0.38) setSplitRatio(SPLIT_STANDALONE_FOCUS);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
    },
    [splitRatio, toggleSplit],
  );

  const handleDividerKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleSplit();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setSplitRatio((prev) => Math.max(SPLIT_STANDALONE_FOCUS, Math.round((prev - 0.1) * 100) / 100));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setSplitRatio((prev) => Math.min(SPLIT_GOALS_FOCUS, Math.round((prev + 0.1) * 100) / 100));
      }
    },
    [toggleSplit],
  );

  if (goalDetailOpen && openGoal) {
    return (
      <div className={styles.mobileDetailView} data-testid="mobile-goal-detail-view">
        <button
          type="button"
          className={styles.mobileBackBtn}
          onClick={onBackToGoals}
          data-testid="mobile-goals-back-btn"
        >
          <ChevronLeft size={18} aria-hidden="true" />
          <span>All goals</span>
        </button>
        <div className={styles.mobileDetailPane}>
          <GoalDetailPane
            selecting={selecting}
            selection={selection}
            onToggleGoal={onToggleGoal}
            onToggleQuest={onToggleQuest}
            today={today}
            busyQuestIds={busyQuestIds}
            onComplete={onComplete}
            onEditQuest={onEditQuest}
            goal={openGoal}
            onEditGoal={onEditGoal}
            onDeleteGoal={onDeleteGoal}
            onFinishGoal={onFinishGoal}
            onQuickAdd={onQuickAdd}
            onNewQuest={onNewQuest}
          />
        </div>
      </div>
    );
  }

  const goalsFocused = splitRatio >= 0.5;
  const pct = Math.round(splitRatio * 100);
  const openStandalone = standalone.filter((q) => !isFinishedQuest(q));

  return (
    <div
      ref={splitContainerRef}
      className={styles.mobileSplit}
      data-testid="mobile-objectives-split"
      data-orientation="vertical"
      data-resizing={isResizing ? "true" : undefined}
      data-split-mode={goalsFocused ? "goals" : "standalone"}
    >
      {/* Left vertical column: Goals (75% default -> 25% minimized) */}
      <div
        className={styles.mobileSplitLeft}
        style={{ flexGrow: pct }}
        data-testid="mobile-goals-section"
        data-ratio={pct}
        data-minimized={!goalsFocused ? "true" : undefined}
      >
        {goalsFocused ? (
          <GoalsPane
            selecting={selecting}
            selection={selection}
            onToggleGoal={onToggleGoal}
            onToggleQuest={onToggleQuest}
            today={today}
            goals={goals}
            openGoalId={null}
            onOpenGoal={onOpenGoal}
            onNewGoal={onNewGoal}
            onDropQuests={onDropQuests}
          />
        ) : (
          <div className={styles.mobileRail} data-testid="mobile-goals-minimized">
            <button
              type="button"
              className={styles.mobileRailHead}
              onClick={focusGoals}
              aria-label="Expand goals section"
            >
              <Flag size={14} className={styles.mobileRailIcon} aria-hidden="true" />
              <span className={styles.mobileRailTitle}>Goals</span>
              <span className={styles.mobileRailCount}>{goals.length}</span>
            </button>
            <div className={styles.mobileRailList}>
              {goals.map((goal) => {
                const theme = resolveGoalColor(goal.color);
                return (
                  <button
                    key={goal.id}
                    type="button"
                    className={styles.mobileRailItem}
                    style={{ borderLeftColor: theme.base }}
                    onClick={() => onOpenGoal(goal.id)}
                    title={goal.title}
                  >
                    <span className={styles.mobileRailItemTitle}>{goal.title}</span>
                    <span className={styles.mobileRailItemMeta}>
                      {goal.completed}/{goal.total}
                    </span>
                  </button>
                );
              })}
              {goals.length === 0 && (
                <button
                  type="button"
                  className={styles.mobileRailEmptyBtn}
                  onClick={onNewGoal}
                  aria-label="New goal"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Middle vertical border / drag handle */}
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Resize goals and standalone quests"
        aria-valuemin={25}
        aria-valuemax={75}
        aria-valuenow={pct}
        data-testid="mobile-objectives-divider"
        className={styles.mobileDivider}
        onPointerDown={handleDividerPointerDown}
        onKeyDown={handleDividerKeyDown}
      >
        <span className={styles.mobileDividerLine} aria-hidden="true" />
        <span className={styles.mobileDividerHandle} aria-hidden="true">
          {goalsFocused ? <ChevronLeft size={12} /> : <ChevronRight size={12} />}
        </span>
      </div>

      {/* Right vertical column: Standalone quests (25% minimized default -> 75% expanded) */}
      <div
        className={styles.mobileSplitRight}
        style={{ flexGrow: 100 - pct }}
        data-testid="mobile-standalone-section"
        data-ratio={100 - pct}
        data-minimized={goalsFocused ? "true" : undefined}
      >
        {!goalsFocused ? (
          <StandalonePane
            selecting={selecting}
            selection={selection}
            onToggleGoal={onToggleGoal}
            onToggleQuest={onToggleQuest}
            today={today}
            busyQuestIds={busyQuestIds}
            onComplete={onComplete}
            onEditQuest={onEditQuest}
            quests={standalone}
            weekly={weekly}
            onQuickAdd={(title) => onQuickAdd(title, null)}
            onNewQuest={() => onNewQuest(null)}
            onDropQuests={(ids) => onDropQuests(ids, null)}
          />
        ) : (
          <div className={styles.mobileRail} data-testid="mobile-standalone-minimized">
            <button
              type="button"
              className={styles.mobileRailHead}
              onClick={focusStandalone}
              aria-label="Expand standalone quests section"
            >
              <ListTodo size={14} className={styles.mobileRailIcon} aria-hidden="true" />
              <span className={styles.mobileRailTitle}>Quests</span>
              <span className={styles.mobileRailCount}>{openStandalone.length}</span>
            </button>
            <button
              type="button"
              className={styles.mobileRailAddBtn}
              onClick={() => onNewQuest(null)}
              aria-label="Add standalone quest"
              title="Add standalone quest"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add</span>
            </button>
            <div className={styles.mobileRailList}>
              {standalone.map((quest) => {
                const done = isFinishedQuest(quest);
                return (
                  <button
                    key={quest.id}
                    type="button"
                    className={styles.mobileRailItem}
                    data-done={done ? "true" : undefined}
                    onClick={focusStandalone}
                    title={quest.title}
                  >
                    <span className={styles.mobileRailItemTitle}>{quest.title}</span>
                  </button>
                );
              })}
              {standalone.length === 0 && (
                <button
                  type="button"
                  className={styles.mobileRailEmptyText}
                  onClick={focusStandalone}
                >
                  Tap or pull left
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
