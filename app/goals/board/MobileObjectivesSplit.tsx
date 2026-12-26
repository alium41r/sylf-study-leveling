"use client";

import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronDown, ChevronLeft, ChevronUp } from "lucide-react";
import { GoalDetailPane } from "./GoalDetailPane";
import { GoalsPane } from "./GoalsPane";
import { StandalonePane } from "./StandalonePane";
import type { BoardQuest, GoalWithQuests, Selection, WeeklyQuest, WriteResult } from "./types";
import styles from "./Board.module.css";

const SPLIT_GOALS_FOCUS = 0.75; // 3:1 Goals : Standalone
const SPLIT_STANDALONE_FOCUS = 0.25; // 1:3 Goals : Standalone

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
 * - Two vertically stacked sections in a 3:1 default ratio (75% Goals, 25% minimized Standalone quests).
 * - Draggable / tappable / keyboard-operable middle divider that shifts up to 1:3 (25% Goals, 75% Standalone).
 * - Tapping any goal expands that goal's quests full-page with an "All goals" back button.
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

  const toggleSplit = useCallback(() => {
    setSplitRatio((prev) => (prev >= 0.5 ? SPLIT_STANDALONE_FOCUS : SPLIT_GOALS_FOCUS));
  }, []);

  const handleDividerPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;

      const pointerId = event.pointerId;
      const startY = event.clientY;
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
        if (!dragged && Math.abs(moveEvent.clientY - startY) < 6) return;
        if (!dragged) {
          dragged = true;
          setIsResizing(true);
        }
        const raw = (moveEvent.clientY - rect.top) / rect.height;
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
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setSplitRatio((prev) => Math.max(SPLIT_STANDALONE_FOCUS, Math.round((prev - 0.1) * 100) / 100));
      } else if (event.key === "ArrowDown") {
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

  return (
    <div
      ref={splitContainerRef}
      className={styles.mobileSplit}
      data-testid="mobile-objectives-split"
      data-resizing={isResizing ? "true" : undefined}
      data-split-mode={goalsFocused ? "goals" : "standalone"}
    >
      <div
        className={styles.mobileSplitTop}
        style={{ flexBasis: `${pct}%` }}
        data-testid="mobile-goals-section"
      >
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
      </div>

      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label="Resize goals and standalone quests"
        aria-valuemin={25}
        aria-valuemax={75}
        aria-valuenow={pct}
        data-testid="mobile-objectives-divider"
        className={styles.mobileDivider}
        onPointerDown={handleDividerPointerDown}
        onKeyDown={handleDividerKeyDown}
      >
        <span className={styles.mobileDividerPill} aria-hidden="true" />
        <span className={styles.mobileDividerHint}>
          {goalsFocused ? (
            <>
              <ChevronUp size={13} aria-hidden="true" />
              <span>Pull up for standalone</span>
            </>
          ) : (
            <>
              <ChevronDown size={13} aria-hidden="true" />
              <span>Pull down for goals</span>
            </>
          )}
        </span>
      </div>

      <div className={styles.mobileSplitBottom} data-testid="mobile-standalone-section">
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
      </div>
    </div>
  );
}
