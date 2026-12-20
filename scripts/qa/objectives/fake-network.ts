/**
 * QA-only network for the Objectives board: answers the page's own /api calls from an in-memory dataset, so the real
 * GoalsScreen renders without Next or a database. Imported first by main.tsx; never by production.
 *
 * Query parameters: ?data=full|empty|one|many|error (default full), ?latency=<ms> (default 40).
 * Writes mutate the dataset, so a reload starts from the seed again.
 */
import type { BulkRequest, BulkResponse } from "@/app/goals/board/types";

type Status = "PENDING" | "ACTIVE" | "IN_PROGRESS" | "COMPLETED" | "FAILED";
type Difficulty = "EASY" | "NORMAL" | "HARD" | "EXPERT";
type Color = "EMERALD" | "CYAN" | "BLUE" | "VIOLET" | "ROSE" | "AMBER";

interface QuestRow {
  id: number; userId: number; goalId: number | null; subjectId: number | null; title: string; description: string | null;
  difficulty: Difficulty; status: Status; xpReward: number; sylphReward: number; targetMinutes: number; requiredMinutes: number;
  elapsedSeconds: number; plannedMinutes: number | null; executionVersion: number; scheduledFor: string; completedAt: string | null;
  createdAt: string; subject: { id: number; name: string; code: string | null; color: string | null } | null; isPlanned: boolean; todaySeconds: number;
}
interface GoalRow {
  id: number; userId: number; title: string; description: string | null; targetWeeks: number; targetDate: string | null;
  effortLevel: "RELAXED" | "NORMAL" | "INTENSE" | "EXTREME"; status: "ACTIVE" | "COMPLETED" | "FAILED"; color: Color;
  createdAt: string; updatedAt: string; isPlanned: boolean;
}

const params = new URLSearchParams(location.search);
const dataMode = params.get("data") ?? "full";
const latency = Math.max(0, Number(params.get("latency") ?? 40) || 0);
const COLORS: Color[] = ["EMERALD", "CYAN", "BLUE", "VIOLET", "ROSE", "AMBER"];
const PLANNER_MESSAGE = "The Planner manages this plan. Review it in the Planner first.";
const SUBJECTS = [
  { id: 1, name: "Further Mathematics", code: "9231", color: "#6366f1" },
  { id: 2, name: "Physics", code: "9702", color: "#0ea5e9" },
  { id: 3, name: "Computer Science", code: "9618", color: "#10b981" },
];

// Dates are relative to the real today, in the browser's own calendar.
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const utcMidnight = (date: string) => `${date}T00:00:00.000Z`;
const isoAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

// Small seeded generator: the same data on every load.
let seed = 20260101;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];

const user = {
  id: 1, email: "synthetic@example.test", username: "objectives_qa", name: "Objectives QA", hunterRank: "E", level: 7,
  currentXP: 240, xpToNextLevel: 600, hp: 100, maxHp: 100, streakDays: 4, totalStudyMinutes: 1260, sylph: 320,
  hasCompletedOnboarding: true, createdAt: "2026-01-10T00:00:00Z", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};

let goals: GoalRow[] = [];
let quests: QuestRow[] = [];
let nextGoalId = 1;
let nextQuestId = 1;

const TITLES = [
  "Past paper 9231 P1", "Revise differentiation rules", "Mechanics flashcards", "Summarise chapter notes", "Mark scheme review",
  "Proof by induction drills", "Vectors worksheet", "Complex numbers practice", "Series and sequences", "Matrices topic test",
  "Write up lab report", "Error analysis notes", "Algorithms revision", "Data structures quiz", "Binary trees practice",
];

function addGoal(over: Partial<GoalRow> & { title: string }): GoalRow {
  const id = nextGoalId++;
  const goal: GoalRow = {
    id, userId: 1, description: null, targetWeeks: 8, targetDate: null, effortLevel: "NORMAL", status: "ACTIVE",
    color: COLORS[(id - 1) % COLORS.length], createdAt: isoAgo(30 - id), updatedAt: isoAgo(1), isPlanned: false, ...over,
  };
  goals.push(goal);
  return goal;
}

function addQuest(over: Partial<QuestRow> & { title: string }): QuestRow {
  const id = nextQuestId++;
  const difficulty = over.difficulty ?? pick<Difficulty>(["EASY", "NORMAL", "NORMAL", "HARD", "EXPERT"]);
  const minutes = over.requiredMinutes ?? pick([15, 30, 45, 45, 60, 90, 120]);
  const subject = pick([...SUBJECTS, null]);
  const quest: QuestRow = {
    id, userId: 1, goalId: null, subjectId: subject?.id ?? null, description: null, difficulty, status: "PENDING",
    xpReward: Math.round(minutes * 1.6), sylphReward: Math.round(minutes / 6), targetMinutes: minutes, requiredMinutes: minutes,
    elapsedSeconds: 0, plannedMinutes: null, executionVersion: 1, scheduledFor: ymd(Math.floor(rand() * 21) - 6), completedAt: null,
    createdAt: isoAgo(20), subject, isPlanned: false, todaySeconds: 0, ...over,
  };
  if (quest.status === "COMPLETED") {
    quest.completedAt = quest.completedAt ?? isoAgo(Math.floor(rand() * 5));
    quest.elapsedSeconds = quest.requiredMinutes * 60;
  }
  if (quest.status === "IN_PROGRESS") quest.elapsedSeconds = Math.round(quest.requiredMinutes * 60 * (0.2 + rand() * 0.6));
  quests.push(quest);
  return quest;
}

const MIX: Status[] = ["COMPLETED", "PENDING", "ACTIVE", "IN_PROGRESS", "PENDING", "FAILED", "COMPLETED", "PENDING"];
function fill(goal: GoalRow, count: number, statuses: readonly Status[] = MIX, planned = false) {
  for (let i = 0; i < count; i++) {
    const status = statuses[i % statuses.length];
    addQuest({
      goalId: goal.id,
      title: `${TITLES[(goal.id * 3 + i) % TITLES.length]}${i >= TITLES.length ? ` (${Math.floor(i / TITLES.length) + 1})` : ""}`,
      status,
      scheduledFor: ymd(status === "COMPLETED" || status === "FAILED" ? -(1 + (i % 9)) : i % 12),
      ...(planned ? { isPlanned: true, plannedMinutes: 45, requiredMinutes: 45, targetMinutes: 45, executionVersion: 3 } : {}),
    });
  }
}

function seedFull() {
  fill(addGoal({
    title: "Submit the physics coursework", description: "Draft, test and write up the practical.",
    color: "ROSE", targetDate: utcMidnight(ymd(-6)), targetWeeks: 4, effortLevel: "NORMAL",
  }), 8, ["COMPLETED", "FAILED", "PENDING", "PENDING", "IN_PROGRESS", "COMPLETED", "PENDING", "ACTIVE"]);
  fill(addGoal({ title: "Read ahead for computer science", color: "BLUE", targetDate: null, effortLevel: "RELAXED" }), 3, ["PENDING", "COMPLETED", "PENDING"]);
  fill(addGoal({
    title: "Planner: mock exam block", description: "Managed by the Planner.", color: "VIOLET", isPlanned: true,
    targetDate: utcMidnight(ymd(21)), targetWeeks: 3, effortLevel: "EXTREME",
  }), 10, ["PENDING", "PENDING", "COMPLETED", "PENDING", "IN_PROGRESS"], true);
  fill(addGoal({
    title: "Learn the whole of Chapter 4", description: "Done.", color: "AMBER", status: "COMPLETED",
    targetDate: utcMidnight(ymd(-20)), targetWeeks: 2,
  }), 6, ["COMPLETED"]);
  fill(addGoal({
    title: "Prepare thoroughly for the end of year examinations across every subject including the optional practical papers and the oral assessments",
    description: "A deliberately long description to check wrapping and clamping. ".repeat(6).trim(),
    color: "CYAN", targetDate: utcMidnight(ymd(90)), targetWeeks: 13, effortLevel: "INTENSE",
  }), 18);
  // The goal with no quests.
  addGoal({ title: "Plan next term", description: "Nothing scheduled yet.", color: "EMERALD", targetDate: utcMidnight(ymd(45)) });
  for (let i = 0; i < 9; i++) {
    const status = MIX[i % MIX.length];
    addQuest({
      title: ["Tidy notes", "Anki review", "Read one paper", "Flashcard sprint", "Plan the week", "Formula sheet", "Past paper section", "Listen to lecture", "Summarise a chapter"][i],
      status, scheduledFor: ymd(status === "COMPLETED" || status === "FAILED" ? -(i % 4) - 1 : i % 5),
    });
  }
}

function seedOne() {
  fill(addGoal({ title: "Pass the January mock", description: "One goal, a few quests.", color: "VIOLET", targetDate: utcMidnight(ymd(30)) }), 3, ["COMPLETED", "PENDING", "IN_PROGRESS"]);
  addQuest({ title: "Tidy notes", status: "PENDING", scheduledFor: ymd(0) });
}

function seedMany() {
  for (let g = 0; g < 30; g++) {
    const kind = g % 5;
    const goal = addGoal({
      title: `Goal ${g + 1}: ${["Algebra", "Mechanics", "Statistics", "Programming", "Revision"][kind]} ${kind === 4 ? "sprint and consolidation across every term" : "block"}`,
      description: g % 3 === 0 ? "A short description." : null,
      color: COLORS[g % COLORS.length],
      targetDate: g % 7 === 0 ? null : utcMidnight(ymd(g % 4 === 0 ? -(g % 9) - 1 : 7 + g * 3)),
      status: g % 11 === 10 ? "COMPLETED" : "ACTIVE",
    });
    fill(goal, goal.status === "COMPLETED" ? 5 : 6 + (g % 8), goal.status === "COMPLETED" ? ["COMPLETED"] : MIX);
  }
  while (quests.length < 300) {
    const status = MIX[quests.length % MIX.length];
    addQuest({ title: `Standalone ${quests.length + 1}`, status, scheduledFor: ymd(quests.length % 14) });
  }
}

if (dataMode === "full") seedFull();
else if (dataMode === "one") seedOne();
else if (dataMode === "many") seedMany();
// "empty" and "error" start with nothing.

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const problem = (status: number, error: string, message?: string) => json({ error, ...(message ? { message } : {}) }, status);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const goalBody = (goal: GoalRow) => ({
  ...goal,
  quests: quests.filter((q) => q.goalId === goal.id).map(({ id, title, status, xpReward, requiredMinutes, scheduledFor }) => ({ id, title, status, xpReward, requiredMinutes, scheduledFor })),
});
const goalLinked = (id: number) => goals.some((g) => g.id === id);

function weekly() {
  const day = new Date().getDay();
  const progressMinutes = 95;
  return {
    targetMinutes: 180, targetSeconds: 10_800, progressMinutes, progressSeconds: progressMinutes * 60,
    percentComplete: Math.round((progressMinutes / 180) * 100), isCompleted: false, weekKey: "qa-week",
    weekStart: isoAgo(day), weekEnd: new Date(Date.now() + (7 - day) * 86_400_000).toISOString(),
    timeRemainingMs: (7 - day) * 86_400_000, daysRemaining: Math.max(1, 7 - day), xpReward: 250, sylphReward: 40,
    streakWeeks: 4, hasStreakFreeze: false, freezeCount: 0,
  };
}

function applyBulk(request: BulkRequest): { status: number; body: BulkResponse | { error: string; message: string } } {
  const plannedGoal = (id: number) => goals.find((g) => g.id === id)?.isPlanned ?? false;
  if (request.action === "move") {
    if (request.goalId !== null) {
      if (!goalLinked(request.goalId)) return { status: 404, body: { error: "NOT_FOUND", message: "That goal no longer exists." } };
      if (plannedGoal(request.goalId)) return { status: 409, body: { error: "PLANNER_REVIEW_REQUIRED", message: PLANNER_MESSAGE } };
    }
    const skipped: number[] = [];
    let moved = 0;
    for (const id of request.questIds) {
      const quest = quests.find((q) => q.id === id);
      if (!quest) continue;
      if (quest.isPlanned) { skipped.push(id); continue; }
      if (quest.goalId !== request.goalId) { quest.goalId = request.goalId; moved++; }
    }
    return { status: 200, body: { goals: 0, quests: moved, skipped: { goalIds: [], questIds: skipped } } };
  }
  const skippedGoals = request.goalIds.filter(plannedGoal);
  const goalIds = request.goalIds.filter((id) => goalLinked(id) && !skippedGoals.includes(id));
  const skippedQuests = request.questIds.filter((id) => quests.find((q) => q.id === id)?.isPlanned);
  const doomed = new Set(request.questIds.filter((id) => quests.some((q) => q.id === id) && !skippedQuests.includes(id)));
  for (const quest of quests) {
    if (quest.goalId !== null && goalIds.includes(quest.goalId)) {
      if (request.goalQuests === "delete") doomed.add(quest.id);
      else if (!doomed.has(quest.id)) quest.goalId = null;
    }
  }
  quests = quests.filter((q) => !doomed.has(q.id));
  goals = goals.filter((g) => !goalIds.includes(g.id));
  return { status: 200, body: { goals: goalIds.length, quests: doomed.size, skipped: { goalIds: skippedGoals, questIds: skippedQuests } } };
}

const questBody = (quest: QuestRow) => {
  const goal = goals.find((g) => g.id === quest.goalId);
  return { ...quest, goal: goal ? { id: goal.id, title: goal.title, color: goal.color } : null };
};
const asObject = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const whole = (value: unknown) => (typeof value === "number" && Number.isInteger(value) ? value : undefined);

async function route(method: string, url: URL, request: Request): Promise<Response> {
  const path = url.pathname;
  const reads = method === "GET";
  if (path === "/api/user/stats") return json(user);
  if (path === "/api/subjects") return json(SUBJECTS.map(({ id, name }) => ({ id, name })));
  if (dataMode === "error" && (path.startsWith("/api/goals") || path.startsWith("/api/quests") || path.startsWith("/api/objectives"))) {
    return problem(500, "Internal server error");
  }

  if (path === "/api/goals" && reads) return json(goals.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(goalBody));
  if (path === "/api/quests/weekly" && reads) return json(weekly());
  if (path === "/api/quests" && reads) {
    const all = url.searchParams.get("all") === "true";
    const date = url.searchParams.get("date") ?? ymd(0);
    const goalId = url.searchParams.get("goalId");
    return json(quests.filter((q) => (all || q.scheduledFor === date) && (!goalId || q.goalId === Number(goalId))).map(questBody));
  }

  if (path === "/api/goals" && method === "POST") {
    const body = asObject(await request.json().catch(() => null));
    const title = text(body.title)?.trim();
    if (!title) return problem(400, "Invalid data", "Goal title is required");
    const targetDate = text(body.targetDate);
    if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return problem(400, "Invalid targetDate. Expected YYYY-MM-DD.");
    const color = COLORS.find((c) => c === body.color) ?? "EMERALD";
    const effort = (["RELAXED", "NORMAL", "INTENSE", "EXTREME"] as const).find((e) => e === body.effortLevel) ?? "NORMAL";
    const goal = addGoal({
      title, description: text(body.description) || null, color, effortLevel: effort, targetDate: targetDate ? utcMidnight(targetDate) : null,
      targetWeeks: whole(body.targetWeeks) ?? 4, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    return json(goal, 201);
  }

  const goalMatch = /^\/api\/goals\/(\d+)$/.exec(path);
  if (goalMatch) {
    const goal = goals.find((g) => g.id === Number(goalMatch[1]));
    if (!goal) return problem(404, "Goal not found");
    if (method === "GET") return json(goalBody(goal));
    if (method === "DELETE") {
      if (goal.isPlanned) return problem(409, "PLANNER_REVIEW_REQUIRED", PLANNER_MESSAGE);
      quests = quests.map((q) => (q.goalId === goal.id ? { ...q, goalId: null } : q));
      goals = goals.filter((g) => g !== goal);
      return json({ message: "Goal deleted" });
    }
    if (method === "PATCH") {
      const body = asObject(await request.json().catch(() => null));
      const onlyStatus = Object.keys(body).every((key) => key === "status");
      if (goal.isPlanned && !onlyStatus) return problem(409, "PLANNER_REVIEW_REQUIRED", PLANNER_MESSAGE);
      if (text(body.title) !== undefined) {
        if (!text(body.title)!.trim()) return problem(400, "Invalid data", "Goal title is required");
        goal.title = text(body.title)!.trim();
      }
      if (body.description !== undefined) goal.description = text(body.description) || null;
      if (body.targetDate === null) goal.targetDate = null;
      else if (text(body.targetDate)) goal.targetDate = utcMidnight(text(body.targetDate)!);
      const color = COLORS.find((c) => c === body.color);
      if (color) goal.color = color;
      const effort = (["RELAXED", "NORMAL", "INTENSE", "EXTREME"] as const).find((e) => e === body.effortLevel);
      if (effort) goal.effortLevel = effort;
      const status = (["ACTIVE", "COMPLETED", "FAILED"] as const).find((s) => s === body.status);
      if (status) goal.status = status;
      goal.updatedAt = new Date().toISOString();
      return json(goal);
    }
  }

  if (path === "/api/quests" && method === "POST") {
    const body = asObject(await request.json().catch(() => null));
    const title = text(body.title)?.trim();
    if (!title) return problem(400, "Quest title is required");
    const goalId = body.goalId === undefined || body.goalId === null || body.goalId === "" ? null : Number(body.goalId);
    if (goalId !== null && !goalLinked(goalId)) return problem(404, "Goal not found or unauthorized");
    if (goalId !== null && goals.find((g) => g.id === goalId)?.isPlanned) return problem(409, "PLANNER_REVIEW_REQUIRED", PLANNER_MESSAGE);
    const minutes = Math.min(240, Math.max(15, Math.round(Number(body.targetMinutes) || 45)));
    const scheduledFor = text(body.scheduledFor)?.trim() || ymd(0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledFor)) return problem(400, "Invalid scheduledFor. Expected YYYY-MM-DD.");
    const difficulty = (["EASY", "NORMAL", "HARD", "EXPERT"] as const).find((d) => d === body.difficulty) ?? "NORMAL";
    const quest = addQuest({
      title, goalId, description: text(body.description) || null, difficulty, requiredMinutes: minutes, targetMinutes: minutes,
      scheduledFor, status: "PENDING", createdAt: new Date().toISOString(),
    });
    return json(questBody(quest), 201);
  }

  const questMatch = /^\/api\/quests\/(\d+)$/.exec(path);
  if (questMatch) {
    const quest = quests.find((q) => q.id === Number(questMatch[1]));
    if (!quest) return problem(404, "Quest not found");
    if (method === "DELETE") {
      if (quest.isPlanned) return problem(409, "PLANNER_REVIEW_REQUIRED", "The Planner manages this quest. Review it in the Planner first.");
      quests = quests.filter((q) => q !== quest);
      return json({ message: "Quest deleted" });
    }
    if (method === "PATCH") {
      const body = asObject(await request.json().catch(() => null));
      const completing = body.status === "COMPLETED";
      const touchesMore = Object.keys(body).some((key) => key !== "status" && key !== "expectedExecutionVersion");
      if (quest.isPlanned && (!completing || touchesMore || body.expectedExecutionVersion === undefined)) {
        return problem(409, "PLANNER_REVIEW_REQUIRED", "Review plan changes in Planner.");
      }
      if (body.goalId !== undefined && body.goalId !== null) {
        const target = goals.find((g) => g.id === Number(body.goalId));
        if (!target) return problem(404, "Goal not found");
        if (target.isPlanned) return problem(409, "PLANNER_REVIEW_REQUIRED", PLANNER_MESSAGE);
      }
      const status = (["PENDING", "ACTIVE", "IN_PROGRESS", "COMPLETED", "FAILED"] as const).find((s) => s === body.status);
      if (status) {
        quest.status = status;
        quest.completedAt = status === "COMPLETED" ? new Date().toISOString() : null;
        if (status === "COMPLETED") quest.elapsedSeconds = Math.max(quest.elapsedSeconds, quest.requiredMinutes * 60);
      }
      if (text(body.title)?.trim()) quest.title = text(body.title)!.trim();
      if (body.description !== undefined) quest.description = text(body.description) || null;
      if (whole(body.requiredMinutes) !== undefined) { quest.requiredMinutes = whole(body.requiredMinutes)!; quest.targetMinutes = quest.requiredMinutes; }
      if (text(body.scheduledFor)) quest.scheduledFor = text(body.scheduledFor)!;
      if (whole(body.elapsedSeconds) !== undefined) quest.elapsedSeconds = whole(body.elapsedSeconds)!;
      const difficulty = (["EASY", "NORMAL", "HARD", "EXPERT"] as const).find((d) => d === body.difficulty);
      if (difficulty) quest.difficulty = difficulty;
      if (body.goalId === null) quest.goalId = null;
      else if (body.goalId !== undefined) quest.goalId = Number(body.goalId);
      quest.executionVersion += 1;
      return json({ quest: questBody(quest) });
    }
  }

  if (path === "/api/objectives/bulk" && method === "POST") {
    const body = asObject(await request.json().catch(() => null)) as unknown as BulkRequest;
    const valid =
      (body.action === "delete" && Array.isArray(body.goalIds) && Array.isArray(body.questIds) && body.goalIds.length + body.questIds.length > 0 && (body.goalQuests === "delete" || body.goalQuests === "keep")) ||
      (body.action === "move" && Array.isArray(body.questIds) && body.questIds.length > 0 && (body.goalId === null || typeof body.goalId === "number"));
    if (!valid) return problem(400, "Invalid data", "Select at least one goal or quest.");
    const result = applyBulk(body);
    return json(result.body, result.status);
  }

  // Everything else the shell polls: an empty answer of a believable shape.
  if (path === "/api/timer/state") return json({ session: null });
  if (/^\/api\/(invites|notifications|calendar\/reminders)/.test(path)) return json([]);
  if (path === "/api/dashboard/bootstrap") return json({});
  return json({ success: true, items: [], notifications: [], unreadCount: 0 });
}

const real = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const url = new URL(request.url, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return real(input, init);
  if (latency) await sleep(latency);
  return route(request.method.toUpperCase(), url, request);
};

export {};
