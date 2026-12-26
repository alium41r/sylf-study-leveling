"use client";

import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Target } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { useSuperSimple } from "@/app/components/super-simple/SuperSimple";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { HubState } from "@/app/settings/components/hub/HubStates";
import { BoardHeader, type BoardSummary } from "../board/BoardHeader";
import { BoardNotice, type BoardNoticeValue } from "../board/BoardNotice";
import { BoardSkeleton } from "../board/BoardSkeleton";
import { DeleteSheet } from "../board/DeleteSheet";
import { GoalDetailPane } from "../board/GoalDetailPane";
import { GoalSheet } from "../board/GoalSheet";
import { GoalsPane } from "../board/GoalsPane";
import { MobileObjectivesSplit } from "../board/MobileObjectivesSplit";
import { MoveSheet } from "../board/MoveSheet";
import { QuestSheet } from "../board/QuestSheet";
import { SELECTION_BAR_CLEARANCE, SelectionBar } from "../board/SelectionBar";
import { StandalonePane } from "../board/StandalonePane";
import {
  allSelected as isAllSelected,
  canLink,
  countLabel,
  dayLabel,
  effectiveDelete,
  emptySelection,
  isFinishedQuest,
  pickOpenGoal,
  plannedNote,
  plural,
  pruneSelection,
  selectScope,
  selectionCounts,
  toggleId,
} from "../board/model";
import { useObjectivesBoard } from "../board/useObjectivesBoard";
import type { BoardQuest, BulkResponse, GoalWithQuests, SelectScope, Selection, WriteResult } from "../board/types";
import styles from "../board/Board.module.css";

type Overlay =
  | { kind: "goal"; goal: GoalWithQuests | null }
  | { kind: "quest"; quest: BoardQuest | null; goalId: number | null }
  | { kind: "delete"; goals: GoalWithQuests[]; quests: BoardQuest[] }
  | { kind: "move" };

const NARROW_BOARD_PX = 680;
const MOBILE_MEDIA = "(max-width: 767px)";

function subscribeMobile(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(MOBILE_MEDIA);
  if (typeof mq.addEventListener !== "function") return () => {};
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getMobileSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(MOBILE_MEDIA).matches;
}

function summarise(goals: GoalWithQuests[], quests: BoardQuest[], today: string): BoardSummary | null {
  if (!today) return null;
  const activeGoals = goals.filter((g) => g.status === "ACTIVE").length;
  const open = quests.filter((q) => !isFinishedQuest(q));
  const due = open.filter((q) => q.scheduledFor !== "" && q.scheduledFor <= today).length;
  const parts = [plural(open.length, "open quest", "open quests")];
  if (due > 0) parts.push(`${due} due`);
  return { goals: plural(activeGoals, "active goal", "active goals"), quests: parts.join(", ") };
}

function describeRemoval(result: BulkResponse, mode: "delete" | "keep", keptQuests: number): string {
  const deleted = countLabel(result.goals, result.quests);
  let text = deleted ? `Deleted ${deleted}.` : "Nothing was deleted.";
  if (mode === "keep" && result.goals > 0 && keptQuests > 0) {
    text += ` ${plural(keptQuests, "quest is", "quests are")} now standalone.`;
  }
  const stayed = result.skipped.goalIds.length + result.skipped.questIds.length;
  if (stayed > 0) text += ` ${plannedNote(stayed, "stayed")}`;
  return text;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function ObjectivesBoard() {
  const board = useObjectivesBoard();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { simple } = useSuperSimple();
  const isMobile = useSyncExternalStore(subscribeMobile, getMobileSnapshot, () => false);

  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [rawSelection, setRawSelection] = useState<Selection>(emptySelection);
  const [notice, setNotice] = useState<BoardNoticeValue | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const noticeKey = useRef(0);
  const scrolledToStandalone = useRef(false);
  const refocusSelect = useRef(false);

  const selection = pruneSelection(rawSelection, board);
  const counts = selectionCounts(selection);
  // Planner quests stay put when moving, so they are not part of the count the sheet shows.
  const movableCount = board.quests.filter((q) => selection.questIds.has(q.id) && !q.isPlanned).length;

  const goalParam = searchParams.get("goal");
  const requested = goalParam !== null && /^\d+$/.test(goalParam) ? Number(goalParam) : null;
  const openGoalId = pickOpenGoal(board.goals, requested);
  const openGoal = board.goals.find((g) => g.id === openGoalId) ?? null;

  // Mobile drill-in state: tapping a goal opens it full-page; Back returns to the 2-section split view.
  const [mobileGoalOpen, setMobileGoalOpen] = useState<boolean>(() => requested !== null);
  const effectiveMobileGoalOpen = isMobile && mobileGoalOpen && openGoal !== null;

  const say = useCallback((text: string, undo?: () => void) => {
    noticeKey.current += 1;
    setNotice({ key: noticeKey.current, text, undo });
  }, []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const closeOverlay = useCallback(() => setOverlay(null), []);
  const report = useCallback(
    (result: WriteResult<unknown>) => {
      if (!result.ok) say(result.message);
      return result;
    },
    [say],
  );

  const leaveSelect = useCallback(() => {
    refocusSelect.current = true;
    setSelecting(false);
    setRawSelection(emptySelection());
  }, []);

  // ?tab=skill-tree is an old link: land on the board.
  const skillTree = searchParams.get("tab") === "skill-tree";
  useEffect(() => {
    if (skillTree) router.replace("/goals", { scroll: false });
  }, [skillTree, router]);

  // ?tab=quests: bring standalone quests into view once, on a narrow board, and only when no goal was asked for.
  const wantsQuests = searchParams.get("tab") === "quests" && goalParam === null;
  useEffect(() => {
    if (!wantsQuests || board.status !== "ready" || scrolledToStandalone.current) return;
    scrolledToStandalone.current = true;
    const root = boardRef.current;
    const target = root?.querySelector<HTMLElement>("#standalone");
    if (!root || !target || root.clientWidth >= NARROW_BOARD_PX || typeof target.scrollIntoView !== "function") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    target.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [wantsQuests, board.status]);

  // Escape leaves select mode; Cmd/Ctrl+A selects everything, but only there and never while typing.
  useEffect(() => {
    if (!selecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (overlay !== null || event.defaultPrevented) return;
      if (event.key === "Escape") {
        if (!isTypingTarget(event.target)) leaveSelect();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a" && !isTypingTarget(event.target)) {
        event.preventDefault();
        setRawSelection(selectScope(board, "everything", openGoalId));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, overlay, board, openGoalId, leaveSelect]);

  // Back on the header's Select button once select mode and any sheet are gone, unless the user already put focus elsewhere.
  useEffect(() => {
    if (selecting || overlay !== null || !refocusSelect.current) return;
    refocusSelect.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    boardRef.current?.querySelector<HTMLElement>("[data-select-toggle]")?.focus({ preventScroll: true });
  }, [selecting, overlay]);

  const setGoalParam = useCallback(
    (id: number | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id === null) params.delete("goal");
      else params.set("goal", String(id));
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  const handleOpenGoal = useCallback(
    (id: number) => {
      setGoalParam(id);
      if (isMobile) setMobileGoalOpen(true);
    },
    [setGoalParam, isMobile],
  );

  const handleBackToGoals = useCallback(() => {
    setMobileGoalOpen(false);
    setGoalParam(null);
  }, [setGoalParam]);

  // ── Writes ───────────────────────────────────────────────────────────────
  const complete = (id: number) => {
    void board.completeQuest(id).then(report);
  };

  const finishGoal = (goal: GoalWithQuests) => {
    void board.updateGoal(goal.id, { status: "COMPLETED" }).then((result) => {
      if (!result.ok) return say(result.message);
      say(`Finished ${goal.title}.`, () => {
        void board.updateGoal(goal.id, { status: "ACTIVE" }).then(report);
      });
    });
  };

  const moveTo = async (questIds: number[], goalId: number | null): Promise<WriteResult> => {
    const result = await board.moveQuests(questIds, goalId);
    if (!result.ok) return result;
    const target = board.goals.find((g) => g.id === goalId);
    const planned = result.value.skipped.questIds.length;
    const name = target ? target.title : "standalone";
    const lead = result.value.quests > 0 ? `Moved to ${name}.` : planned === 0 ? `Already ${target ? "in " : ""}${name}.` : "";
    say([lead, planned > 0 ? plannedNote(planned, "stayed") : ""].filter(Boolean).join(" "));
    return { ok: true, value: undefined };
  };
  const dropQuests = (questIds: number[], goalId: number | null) => {
    void moveTo(questIds, goalId).then(report);
  };

  const quickAdd = async (title: string, goalId: number | null): Promise<WriteResult> => {
    const result = await board.quickAddQuest(title, goalId);
    if (!result.ok) return result;
    const day = result.value.scheduledFor;
    if (day && board.today && day !== board.today) say(`Today is a rest day. Added for ${dayLabel(day)}.`);
    return { ok: true, value: undefined };
  };

  // Snapshot at open, so the sheet does not empty out while the delete is still settling.
  const startDelete = (target: Selection) => setOverlay({ kind: "delete", ...effectiveDelete(board, target) });
  const deleteTarget = overlay?.kind === "delete" ? overlay : null;

  const confirmDelete = async (mode: "delete" | "keep"): Promise<WriteResult> => {
    if (!deleteTarget) return { ok: true, value: undefined };
    const goalIds = deleteTarget.goals.map((g) => g.id);
    const questIds = deleteTarget.quests.map((q) => q.id);
    const explicit = new Set(questIds);
    const kept = deleteTarget.goals.reduce((sum, g) => sum + g.quests.filter((q) => !q.isPlanned && !explicit.has(q.id)).length, 0);
    const result = await board.remove({ goalIds, questIds }, mode);
    if (!result.ok) return result;
    say(describeRemoval(result.value, mode, kept));
    // The open goal is gone, so a ?goal= naming it would linger in the address.
    if (requested !== null && deleteTarget.goals.some((g) => g.id === requested)) {
      setGoalParam(null);
      setMobileGoalOpen(false);
    }
    leaveSelect();
    return { ok: true, value: undefined };
  };

  const confirmMove = async (goalId: number | null): Promise<WriteResult> => {
    const result = await moveTo([...selection.questIds], goalId);
    if (result.ok) leaveSelect();
    return result;
  };

  const submitGoal = async (
    goal: GoalWithQuests | null,
    ...args: Parameters<typeof board.createGoal>
  ): Promise<WriteResult> => {
    if (goal) return board.updateGoal(goal.id, args[0]);
    const result = await board.createGoal(...args);
    if (!result.ok) return result;
    setGoalParam(result.value.goalId);
    if (isMobile) setMobileGoalOpen(true);
    if (result.value.warning) say(result.value.warning);
    return { ok: true, value: undefined };
  };

  // ── Loading and errors ───────────────────────────────────────────────────
  const hasData = board.status === "ready";
  const deferred = useDeferredLoading(board.status === "loading", { hasData });

  if (board.status === "loading" && !hasData) {
    return deferred.showSkeleton ? <BoardSkeleton /> : <div className={styles.page} aria-busy="true" />;
  }

  const firstRun = board.goals.length === 0 && board.quests.length === 0;
  const clearance: CSSProperties = selecting
    ? ({ "--clear-phone": SELECTION_BAR_CLEARANCE.phone, "--clear-wide": SELECTION_BAR_CLEARANCE.wide } as CSSProperties)
    : {};

  const selectionProps = {
    selecting,
    selection,
    onToggleGoal: (id: number) => setRawSelection({ ...selection, goalIds: toggleId(selection.goalIds, id) }),
    onToggleQuest: (id: number) => setRawSelection({ ...selection, questIds: toggleId(selection.questIds, id) }),
  };
  const questActions = {
    today: board.today,
    busyQuestIds: board.busyQuestIds,
    onComplete: complete,
    onEditQuest: (quest: BoardQuest) => setOverlay({ kind: "quest", quest, goalId: quest.goalId }),
  };

  const newGoal = () => setOverlay({ kind: "goal", goal: null });
  const newQuest = (goalId: number | null) => setOverlay({ kind: "quest", quest: null, goalId });

  const selectFrom = (scope: SelectScope) => setRawSelection(selectScope(board, scope, openGoalId));

  return (
    <div className={styles.page}>
      <div ref={boardRef} className={styles.board}>
        <div className={styles.layout} style={clearance}>
          <BoardHeader
            summary={simple || board.status === "error" || firstRun ? null : summarise(board.goals, board.quests, board.today)}
            minimal={firstRun || board.status === "error"}
            selecting={selecting}
            simple={simple}
            onNewGoal={newGoal}
            onNewQuest={() => newQuest(openGoal && canLink(openGoal) ? openGoal.id : null)}
            onToggleSelect={() => (selecting ? leaveSelect() : setSelecting(true))}
          />

          {board.stale && board.status === "ready" ? (
            <p className={styles.saved} role="status">
              <span>Showing saved data</span>
              <Button size="small" onClick={board.refresh}>
                Retry
              </Button>
            </p>
          ) : null}

          {board.status === "error" ? (
            <div className={styles.state}>
              <HubState title="Objectives did not load" onRetry={board.refresh}>
                Check your connection and try again.
              </HubState>
            </div>
          ) : firstRun ? (
            <section className={styles.first} aria-labelledby="objectives-first-run">
              <span className={styles.firstIcon} aria-hidden="true">
                <Target size={28} />
              </span>
              <h2 id="objectives-first-run" className={styles.firstTitle}>
                Start with a goal
              </h2>
              <p className={styles.firstText}>A goal holds the quests that move you toward it. Quests can also stand on their own.</p>
              <div className={styles.firstActions}>
                <Button variant="emphasis" onClick={newGoal}>
                  Create a goal
                </Button>
                <Button onClick={() => newQuest(null)}>Add a quest</Button>
              </div>
            </section>
          ) : isMobile ? (
            <MobileObjectivesSplit
              {...selectionProps}
              {...questActions}
              goals={board.goals}
              standalone={board.standalone}
              weekly={board.weekly}
              openGoal={openGoal}
              goalDetailOpen={effectiveMobileGoalOpen}
              initialStandaloneFocus={wantsQuests}
              onOpenGoal={handleOpenGoal}
              onBackToGoals={handleBackToGoals}
              onNewGoal={newGoal}
              onNewQuest={newQuest}
              onEditGoal={(goal) => setOverlay({ kind: "goal", goal })}
              onDeleteGoal={(goal) => startDelete({ goalIds: new Set([goal.id]), questIds: new Set() })}
              onFinishGoal={finishGoal}
              onQuickAdd={quickAdd}
              onDropQuests={dropQuests}
            />
          ) : (
            <div className={styles.grid}>
              <div className={`${styles.cell} ${styles.goals}`}>
                <GoalsPane
                  {...selectionProps}
                  today={board.today}
                  goals={board.goals}
                  openGoalId={openGoalId}
                  onOpenGoal={handleOpenGoal}
                  onNewGoal={newGoal}
                  onDropQuests={dropQuests}
                />
              </div>
              <div className={`${styles.cell} ${styles.detail}`}>
                <GoalDetailPane
                  {...selectionProps}
                  {...questActions}
                  goal={openGoal}
                  onEditGoal={(goal) => setOverlay({ kind: "goal", goal })}
                  onDeleteGoal={(goal) => startDelete({ goalIds: new Set([goal.id]), questIds: new Set() })}
                  onFinishGoal={finishGoal}
                  onQuickAdd={quickAdd}
                  onNewQuest={newQuest}
                />
              </div>
              <div className={`${styles.cell} ${styles.standalone}`}>
                <StandalonePane
                  {...selectionProps}
                  {...questActions}
                  quests={board.standalone}
                  weekly={board.weekly}
                  onQuickAdd={(title) => quickAdd(title, null)}
                  onNewQuest={() => newQuest(null)}
                  onDropQuests={(ids) => dropQuests(ids, null)}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fixed layers live outside the size container: containment would trap position: fixed. */}
      {selecting ? (
        <SelectionBar
          goalCount={counts.goals}
          questCount={counts.quests}
          openGoalTitle={openGoal?.title ?? null}
          allSelected={isAllSelected(board, selection)}
          onSelect={selectFrom}
          onClear={() => setRawSelection(emptySelection())}
          onMove={() => setOverlay({ kind: "move" })}
          onDelete={() => startDelete(selection)}
          onDone={leaveSelect}
        />
      ) : null}

      <GoalSheet
        open={overlay?.kind === "goal"}
        goal={overlay?.kind === "goal" ? overlay.goal : null}
        standalone={board.standalone}
        today={board.today}
        onClose={closeOverlay}
        onSubmit={(draft, extras) => submitGoal(overlay?.kind === "goal" ? overlay.goal : null, draft, extras)}
      />
      <QuestSheet
        open={overlay?.kind === "quest"}
        quest={overlay?.kind === "quest" ? overlay.quest : null}
        goals={board.goals}
        initialGoalId={overlay?.kind === "quest" ? overlay.goalId : null}
        today={board.today}
        onClose={closeOverlay}
        onSubmit={(draft) => {
          const quest = overlay?.kind === "quest" ? overlay.quest : null;
          return quest ? board.updateQuest(quest.id, draft) : board.createQuest(draft);
        }}
        onDelete={(quest) => startDelete({ goalIds: new Set(), questIds: new Set([quest.id]) })}
      />
      <DeleteSheet
        open={overlay?.kind === "delete"}
        goals={deleteTarget?.goals ?? []}
        quests={deleteTarget?.quests ?? []}
        onClose={closeOverlay}
        onConfirm={confirmDelete}
      />
      <MoveSheet open={overlay?.kind === "move"} count={movableCount} goals={board.goals} onClose={closeOverlay} onMove={confirmMove} />

      <BoardNotice notice={notice} raised={selecting} onDismiss={dismissNotice} />
    </div>
  );
}

export default function GoalsScreen() {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <ObjectivesBoard />
    </Suspense>
  );
}
