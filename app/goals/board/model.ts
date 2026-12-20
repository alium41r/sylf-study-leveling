// Objectives board: pure data helpers (normalising API rows, grouping, selection, dates).
// No React, no network: everything here is unit tested in __tests__/goals/board-model.test.ts.
import type {
  BoardData,
  BoardGoal,
  BoardQuest,
  EffortLevel,
  GoalStatus,
  GoalWithQuests,
  QuestDifficulty,
  QuestStatus,
  Selection,
  SelectScope,
  WeeklyQuest,
} from "./types";

const QUEST_STATUSES: readonly QuestStatus[] = ["PENDING", "ACTIVE", "IN_PROGRESS", "COMPLETED", "FAILED"];
const DIFFICULTIES: readonly QuestDifficulty[] = ["EASY", "NORMAL", "HARD", "EXPERT"];
const GOAL_STATUSES: readonly GoalStatus[] = ["ACTIVE", "COMPLETED", "FAILED"];
const EFFORTS: readonly EffortLevel[] = ["RELAXED", "NORMAL", "INTENSE", "EXTREME"];

export const MIN_QUEST_MINUTES = 15;
export const MAX_QUEST_MINUTES = 240;
export const DEFAULT_QUEST_MINUTES = 45;
export const TITLE_MAX = 200;

export const PLANNER_MESSAGE = "This belongs to a study plan. Change it in the Planner.";
export const PLANNER_GOAL_MESSAGE = "This goal belongs to a study plan. Add quests in the Planner.";

// ── Wording ────────────────────────────────────────────────────────────────

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 goals and 3 quests", leaving out a zero part; "" when both are zero. */
export function countLabel(goals: number, quests: number, joiner = " and "): string {
  const parts: string[] = [];
  if (goals > 0) parts.push(plural(goals, "goal", "goals"));
  if (quests > 0) parts.push(plural(quests, "quest", "quests"));
  return parts.join(joiner);
}

/** The Planner owns these, so a write leaves them where they are. */
export function plannedNote(count: number, tense: "stayed" | "will stay"): string {
  return `${count} belong${count === 1 ? "s" : ""} to a study plan and ${tense}.`;
}

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
function str(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
/** The API serialises dates as ISO strings; the board only uses the calendar day. */
function day(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 10) : "";
}

// ── Normalising ────────────────────────────────────────────────────────────

export function normaliseQuest(raw: unknown): BoardQuest | null {
  if (!isRow(raw) || typeof raw.id !== "number") return null;
  const goalRef = isRow(raw.goal) && typeof raw.goal.id === "number" ? raw.goal.id : null;
  const goalId = typeof raw.goalId === "number" ? raw.goalId : goalRef;
  const subject = isRow(raw.subject) && typeof raw.subject.id === "number"
    ? {
        id: raw.subject.id,
        name: str(raw.subject.name, ""),
        code: typeof raw.subject.code === "string" ? raw.subject.code : null,
        color: typeof raw.subject.color === "string" ? raw.subject.color : null,
      }
    : null;
  const plannedMinutes = typeof raw.plannedMinutes === "number" ? raw.plannedMinutes : null;
  const quest: BoardQuest = {
    id: raw.id,
    goalId,
    title: str(raw.title, ""),
    description: typeof raw.description === "string" ? raw.description : null,
    status: oneOf(raw.status, QUEST_STATUSES, "PENDING"),
    difficulty: oneOf(raw.difficulty, DIFFICULTIES, "NORMAL"),
    requiredMinutes: num(raw.requiredMinutes, num(raw.targetMinutes, DEFAULT_QUEST_MINUTES)),
    elapsedSeconds: num(raw.elapsedSeconds, 0),
    scheduledFor: day(raw.scheduledFor),
    xpReward: num(raw.xpReward, 0),
    sylphReward: num(raw.sylphReward, 0),
    createdAt: str(raw.createdAt, ""),
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt : null,
    subject,
    // Rows from before the API reported isPlanned still carry plannedMinutes, which is what the server checks.
    isPlanned: typeof raw.isPlanned === "boolean" ? raw.isPlanned : plannedMinutes !== null,
    plannedMinutes,
  };
  if (typeof raw.executionVersion === "number") quest.executionVersion = raw.executionVersion;
  return quest;
}

export function normaliseGoal(raw: unknown): BoardGoal | null {
  if (!isRow(raw) || typeof raw.id !== "number") return null;
  const targetDate = day(raw.targetDate);
  return {
    id: raw.id,
    title: str(raw.title, ""),
    description: typeof raw.description === "string" ? raw.description : null,
    targetWeeks: num(raw.targetWeeks, 4),
    targetDate: targetDate || null,
    effortLevel: oneOf(raw.effortLevel, EFFORTS, "NORMAL"),
    status: oneOf(raw.status, GOAL_STATUSES, "ACTIVE"),
    color: str(raw.color, "EMERALD"),
    createdAt: str(raw.createdAt, ""),
    isPlanned: raw.isPlanned === true,
  };
}

export function normaliseWeekly(raw: unknown): WeeklyQuest | null {
  if (!isRow(raw) || raw.error) return null;
  return {
    daysRemaining: num(raw.daysRemaining, 0),
    xpReward: num(raw.xpReward, 0),
    sylphReward: num(raw.sylphReward, 0),
    isCompleted: raw.isCompleted === true,
    progressMinutes: num(raw.progressMinutes, 0),
    targetMinutes: num(raw.targetMinutes, 0),
    percentComplete: num(raw.percentComplete, 0),
  };
}

export function normaliseList<T>(raw: unknown, one: (row: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const row of raw) {
    const item = one(row);
    if (item) out.push(item);
  }
  return out;
}

// ── Building the board ─────────────────────────────────────────────────────

export function isFinishedQuest(quest: Pick<BoardQuest, "status">): boolean {
  return quest.status === "COMPLETED" || quest.status === "FAILED";
}

/** Goals a quest can be filed under: active and not owned by the Planner. */
export function canLink(goal: Pick<BoardGoal, "status" | "isPlanned">): boolean {
  return goal.status === "ACTIVE" && !goal.isPlanned;
}

// Optimistic quests have negative ids: keep them after real ones so a new row lands at the end of its day.
function idRank(id: number): number {
  return id < 0 ? Number.MAX_SAFE_INTEGER - id : id;
}

function compareOpen(a: BoardQuest, b: BoardQuest): number {
  if (a.scheduledFor !== b.scheduledFor) {
    if (!a.scheduledFor) return 1;
    if (!b.scheduledFor) return -1;
    return a.scheduledFor < b.scheduledFor ? -1 : 1;
  }
  return idRank(a.id) - idRank(b.id);
}

function compareFinished(a: BoardQuest, b: BoardQuest): number {
  const ac = a.completedAt ?? "";
  const bc = b.completedAt ?? "";
  if (ac !== bc) return ac < bc ? 1 : -1;
  return b.id - a.id;
}

/** Open quests by date first, then finished ones, newest first. */
function sortQuests(quests: readonly BoardQuest[]): BoardQuest[] {
  const open = quests.filter((q) => !isFinishedQuest(q)).sort(compareOpen);
  const finished = quests.filter(isFinishedQuest).sort(compareFinished);
  return [...open, ...finished];
}

function newestFirst(a: BoardGoal, b: BoardGoal): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return b.id - a.id;
}

export function buildBoard(
  goals: readonly BoardGoal[],
  quests: readonly BoardQuest[],
  weekly: WeeklyQuest | null,
  today: string,
): BoardData {
  const goalIds = new Set(goals.map((g) => g.id));
  const byGoal = new Map<number, BoardQuest[]>();
  const standalone: BoardQuest[] = [];
  for (const quest of quests) {
    if (quest.goalId !== null && goalIds.has(quest.goalId)) {
      const list = byGoal.get(quest.goalId);
      if (list) list.push(quest);
      else byGoal.set(quest.goalId, [quest]);
    } else {
      standalone.push(quest);
    }
  }

  const built: GoalWithQuests[] = goals.map((goal) => {
    const own = sortQuests(byGoal.get(goal.id) ?? []);
    const completed = own.filter((q) => q.status === "COMPLETED").length;
    const openQuests = own.filter((q) => !isFinishedQuest(q));
    const minutesLeft = openQuests.reduce(
      (sum, q) => sum + Math.max(0, q.requiredMinutes - Math.floor(q.elapsedSeconds / 60)),
      0,
    );
    return {
      ...goal,
      quests: own,
      total: own.length,
      completed,
      open: openQuests.length,
      percent: own.length === 0 ? 0 : Math.round((completed / own.length) * 100),
      minutesLeft,
      isOverdue: goal.status === "ACTIVE" && !!goal.targetDate && !!today && goal.targetDate < today,
    };
  });

  const active = built
    .filter((g) => g.status === "ACTIVE")
    .sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.targetDate !== b.targetDate) {
        if (!a.targetDate) return 1;
        if (!b.targetDate) return -1;
        return a.targetDate < b.targetDate ? -1 : 1;
      }
      return newestFirst(a, b);
    });
  const finished = built.filter((g) => g.status !== "ACTIVE").sort(newestFirst);

  return { goals: [...active, ...finished], standalone: sortQuests(standalone), quests: [...quests], weekly };
}

/** Open goal for the page: the requested one if it exists, else the first active goal, else the first goal. */
export function pickOpenGoal(goals: readonly Pick<BoardGoal, "id" | "status">[], requestedId: number | null): number | null {
  if (requestedId !== null && goals.some((g) => g.id === requestedId)) return requestedId;
  const firstActive = goals.find((g) => g.status === "ACTIVE");
  return (firstActive ?? goals[0])?.id ?? null;
}

// ── Selection ──────────────────────────────────────────────────────────────

export function emptySelection(): Selection {
  return { goalIds: new Set<number>(), questIds: new Set<number>() };
}

export function toggleId(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function selectScope(board: BoardData, scope: SelectScope, openGoalId: number | null): Selection {
  switch (scope) {
    case "everything":
      return { goalIds: new Set(board.goals.map((g) => g.id)), questIds: new Set(board.quests.map((q) => q.id)) };
    case "goals":
      return { goalIds: new Set(board.goals.map((g) => g.id)), questIds: new Set<number>() };
    case "goal": {
      const goal = board.goals.find((g) => g.id === openGoalId);
      return { goalIds: new Set<number>(), questIds: new Set((goal?.quests ?? []).map((q) => q.id)) };
    }
    case "standalone":
      return { goalIds: new Set<number>(), questIds: new Set(board.standalone.map((q) => q.id)) };
    case "finished":
      return {
        goalIds: new Set(board.goals.filter((g) => g.status === "COMPLETED").map((g) => g.id)),
        questIds: new Set(board.quests.filter(isFinishedQuest).map((q) => q.id)),
      };
  }
}

/** True when every goal and every quest is selected. An empty board is never "all selected". */
export function allSelected(board: BoardData, selection: Selection): boolean {
  if (board.goals.length === 0 && board.quests.length === 0) return false;
  return board.goals.every((g) => selection.goalIds.has(g.id)) && board.quests.every((q) => selection.questIds.has(q.id));
}

/** Drops ids that no longer exist. Returns the same object when nothing changed. */
export function pruneSelection(selection: Selection, board: BoardData): Selection {
  const goalIds = new Set(board.goals.map((g) => g.id));
  const questIds = new Set(board.quests.map((q) => q.id));
  const keptGoals = [...selection.goalIds].filter((id) => goalIds.has(id));
  const keptQuests = [...selection.questIds].filter((id) => questIds.has(id));
  if (keptGoals.length === selection.goalIds.size && keptQuests.length === selection.questIds.size) return selection;
  return { goalIds: new Set(keptGoals), questIds: new Set(keptQuests) };
}

export function selectionCounts(selection: Selection): { goals: number; quests: number; total: number } {
  return {
    goals: selection.goalIds.size,
    quests: selection.questIds.size,
    total: selection.goalIds.size + selection.questIds.size,
  };
}

/** What a delete would remove. Every selected quest stays listed, even inside a selected goal: the sheet only asks about the ones that were not selected. */
export function effectiveDelete(
  board: BoardData,
  selection: Selection,
): { goals: GoalWithQuests[]; quests: BoardQuest[] } {
  const goals = board.goals.filter((g) => selection.goalIds.has(g.id));
  const quests = board.quests.filter((q) => selection.questIds.has(q.id));
  return { goals, quests };
}

// ── Dates and minutes ──────────────────────────────────────────────────────

/** Today as YYYY-MM-DD in the given IANA timezone, never the device zone. */
export function todayIn(timezone: string | null | undefined, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Milliseconds until the next midnight in the given IANA timezone (at least 1s, so a timer never spins). */
export function msUntilNextDay(timezone: string | null | undefined, now: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone || "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const elapsed = ((at("hour") * 60 + at("minute")) * 60 + at("second")) * 1000 + now.getMilliseconds();
    return Math.max(1000, 86_400_000 - elapsed);
  } catch {
    return 60_000;
  }
}

/** Accepts the raw text of a number field: blank means the default, not the minimum. */
export function clampMinutes(value: number | string): number {
  const n = typeof value === "string" && value.trim() === "" ? NaN : Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_QUEST_MINUTES;
  return Math.min(MAX_QUEST_MINUTES, Math.max(MIN_QUEST_MINUTES, n));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** YYYY-MM-DD plus n days, computed in UTC so daylight saving never shifts the date. */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Calendar months, clamped to the month's last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export function questDueLabel(scheduledFor: string, today: string): string {
  if (!YMD.test(scheduledFor)) return "";
  if (!YMD.test(today)) return shortDate(scheduledFor);
  const diff = dayNumber(scheduledFor) - dayNumber(today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff < 0) return `${-diff} days late`;
  return shortDate(scheduledFor);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Tue 22 Dec". */
export function dayLabel(ymd: string): string {
  if (!YMD.test(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${shortDate(ymd)}`;
}

function shortDate(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  return `${d} ${MONTHS[m - 1] ?? ""}`.trim();
}

export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
