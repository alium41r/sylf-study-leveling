// Objectives board: the shared contract between the data hook, the panes and the sheets.
// See documentation/web/objectives/README.md.
import type { GoalColorToken } from "@/lib/goal-theme";

export type QuestStatus = "PENDING" | "ACTIVE" | "IN_PROGRESS" | "COMPLETED" | "FAILED";
export type QuestDifficulty = "EASY" | "NORMAL" | "HARD" | "EXPERT";
export type GoalStatus = "ACTIVE" | "COMPLETED" | "FAILED";
export type EffortLevel = "RELAXED" | "NORMAL" | "INTENSE" | "EXTREME";

/** A row of GET /api/quests?all=true. `goalId: null` means standalone. Negative ids are optimistic. */
export interface BoardQuest {
  id: number;
  goalId: number | null;
  title: string;
  description: string | null;
  status: QuestStatus;
  difficulty: QuestDifficulty;
  requiredMinutes: number;
  elapsedSeconds: number;
  scheduledFor: string; // YYYY-MM-DD, or "" when unscheduled
  xpReward: number;
  sylphReward: number;
  createdAt: string;
  completedAt: string | null;
  subject?: { id: number; name: string; code: string | null; color: string | null } | null;
  /** Owned by the Planner: it can be completed here, but not moved, edited or deleted. */
  isPlanned: boolean;
  /** Required by the execution protocol when completing a planned quest. */
  plannedMinutes?: number | null;
  executionVersion?: number;
}

/** A row of GET /api/goals, without its nested quests: the board groups quests itself, so there is one source of truth. */
export interface BoardGoal {
  id: number;
  title: string;
  description: string | null;
  targetWeeks: number;
  targetDate: string | null;
  effortLevel: EffortLevel;
  status: GoalStatus;
  color: string;
  createdAt: string;
  /** Owned by the Planner: quests cannot be added, moved in, or deleted with it here. */
  isPlanned: boolean;
}

/** A goal with its quests already sorted (open first by date, then finished) and counted. */
export interface GoalWithQuests extends BoardGoal {
  quests: BoardQuest[];
  total: number;
  completed: number;
  open: number;
  /** 0-100, completed / total; 0 when the goal has no quests. */
  percent: number;
  minutesLeft: number;
  isOverdue: boolean;
}

export interface WeeklyQuest {
  daysRemaining: number;
  xpReward: number;
  sylphReward: number;
  isCompleted: boolean;
  progressMinutes: number;
  targetMinutes: number;
  percentComplete: number;
}

export interface BoardData {
  goals: GoalWithQuests[]; // active first (overdue, then soonest deadline, then newest), then finished
  standalone: BoardQuest[]; // same order as GoalWithQuests.quests
  quests: BoardQuest[];
  weekly: WeeklyQuest | null;
}

// ── Selection ──────────────────────────────────────────────────────────────
export interface Selection { goalIds: ReadonlySet<number>; questIds: ReadonlySet<number> }
/** "goal" needs the open goal's id. "finished" is completed and failed quests plus completed goals. */
export type SelectScope = "everything" | "goals" | "goal" | "standalone" | "finished";

// ── Writes ─────────────────────────────────────────────────────────────────
export interface GoalDraft {
  title: string;
  description: string;
  targetDate: string | null; // YYYY-MM-DD
  effortLevel: EffortLevel;
  color: GoalColorToken;
}
export interface QuestDraft {
  title: string;
  description: string;
  minutes: number; // 15-240
  difficulty: QuestDifficulty;
  scheduledFor: string; // YYYY-MM-DD
  goalId: number | null;
}

/** Every write resolves, never throws. `message` is ready to show. */
export type WriteResult<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

/** POST /api/objectives/bulk */
export type BulkRequest =
  | { action: "delete"; goalIds: number[]; questIds: number[]; goalQuests: "delete" | "keep" }
  | { action: "move"; questIds: number[]; goalId: number | null };
export interface BulkResponse {
  goals: number; // goals deleted
  quests: number; // quests deleted or moved
  /** Left untouched because the Planner owns them. Everything else was still applied, in one transaction. */
  skipped: { goalIds: number[]; questIds: number[] };
}

export interface ObjectivesBoard extends BoardData {
  status: "loading" | "ready" | "error";
  /** True when the last background refresh failed but older data is on screen. */
  stale: boolean;
  today: string; // YYYY-MM-DD in the user's timezone; "" until hydrated
  /** Ids with a write in flight. */
  busyQuestIds: ReadonlySet<number>;
  refresh: () => void;
  /** Creates the goal, then its first quests (titles) and adopts standalone quests. Partial failure is reported in `value.warning`. */
  createGoal: (draft: GoalDraft, extras?: { questTitles?: string[]; adoptQuestIds?: number[] }) => Promise<WriteResult<{ goalId: number; warning?: string }>>;
  updateGoal: (id: number, change: Partial<GoalDraft> & { status?: GoalStatus }) => Promise<WriteResult>;
  createQuest: (draft: QuestDraft) => Promise<WriteResult>;
  updateQuest: (id: number, change: Partial<QuestDraft>) => Promise<WriteResult>;
  completeQuest: (id: number) => Promise<WriteResult>;
  moveQuests: (ids: number[], goalId: number | null) => Promise<WriteResult<BulkResponse>>;
  remove: (target: { goalIds: number[]; questIds: number[] }, goalQuests: "delete" | "keep") => Promise<WriteResult<BulkResponse>>;
}

// ── Component props (all presentational; GoalsScreen owns state) ───────────
export interface SelectionProps {
  selecting: boolean;
  selection: Selection;
  onToggleGoal: (id: number) => void;
  onToggleQuest: (id: number) => void;
}
export interface GoalsPaneProps extends SelectionProps {
  today: string;
  goals: GoalWithQuests[];
  openGoalId: number | null;
  onOpenGoal: (id: number) => void;
  onNewGoal: () => void;
  /** Desktop drag and drop: quests dropped on a goal. */
  onDropQuests: (questIds: number[], goalId: number) => void;
}
export interface QuestActions {
  today: string;
  busyQuestIds: ReadonlySet<number>;
  onComplete: (id: number) => void;
  onEditQuest: (quest: BoardQuest) => void;
}
export interface GoalDetailPaneProps extends SelectionProps, QuestActions {
  goal: GoalWithQuests | null; // null: no goals yet, or none open
  onEditGoal: (goal: GoalWithQuests) => void;
  onDeleteGoal: (goal: GoalWithQuests) => void;
  onFinishGoal: (goal: GoalWithQuests) => void;
  onQuickAdd: (title: string, goalId: number) => Promise<WriteResult>;
  onNewQuest: (goalId: number) => void;
}
export interface StandalonePaneProps extends SelectionProps, QuestActions {
  quests: BoardQuest[];
  weekly: WeeklyQuest | null;
  onQuickAdd: (title: string) => Promise<WriteResult>;
  onNewQuest: () => void;
  onDropQuests: (questIds: number[]) => void;
}
export interface QuestRowProps extends SelectionProps, QuestActions {
  quest: BoardQuest;
  /** The goal's accent, as a CSS colour; omitted for standalone quests. */
  accent?: string;
  draggable?: boolean;
}
export interface QuestListProps extends SelectionProps, QuestActions {
  quests: BoardQuest[];
  accent?: string;
  draggable?: boolean;
  /** Rows shown before "Show all N" (default 6). */
  initial?: number;
}
export interface QuickAddProps {
  placeholder: string;
  label: string;
  disabledReason?: string;
  onAdd: (title: string) => Promise<WriteResult>;
  /** Opens the full form. */
  onMore: () => void;
}
export interface GoalSheetProps {
  open: boolean;
  goal: GoalWithQuests | null; // null creates
  standalone: BoardQuest[]; // candidates to adopt when creating
  today: string;
  onClose: () => void;
  onSubmit: (draft: GoalDraft, extras: { questTitles: string[]; adoptQuestIds: number[] }) => Promise<WriteResult>;
}
export interface QuestSheetProps {
  open: boolean;
  quest: BoardQuest | null; // null creates
  goals: GoalWithQuests[];
  initialGoalId: number | null;
  today: string;
  onClose: () => void;
  onSubmit: (draft: QuestDraft) => Promise<WriteResult>;
  onDelete?: (quest: BoardQuest) => void;
}
export interface DeleteSheetProps {
  open: boolean;
  goals: GoalWithQuests[]; // the goals about to go
  quests: BoardQuest[]; // quests selected on their own
  onClose: () => void;
  onConfirm: (goalQuests: "delete" | "keep") => Promise<WriteResult>;
}
export interface MoveSheetProps {
  open: boolean;
  count: number;
  goals: GoalWithQuests[];
  onClose: () => void;
  onMove: (goalId: number | null) => Promise<WriteResult>;
}
export interface SelectionBarProps {
  goalCount: number;
  questCount: number;
  openGoalTitle: string | null;
  allSelected: boolean;
  onSelect: (scope: SelectScope) => void;
  onClear: () => void;
  onMove: () => void;
  onDelete: () => void;
  onDone: () => void;
}

/** dataTransfer type for dragged quests: a JSON array of ids. */
export const QUEST_DRAG_TYPE = "application/x-sylf-quests";
