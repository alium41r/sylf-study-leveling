/**
 * Where a scholar has got to, worked out from records the server wrote itself: receipts, settled study sessions, completed
 * quests, finished jobs, and the island as it was last saved. Nothing here is taken from a request.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { TimezoneService } from "@/lib/timezone-service";
import type { Bag, JobProgress, QuestProgress, TaskProgress, WorldDoc, WorldProgress } from "../contracts";
import { allowance } from "../economy";
import { SUPPLY_LIMITS } from "../market/goods";
import { CHAPTERS } from "../story/chapters";
import { JOBS } from "../story/jobs";
import { allDone, deedsOf, tasksOf, type TaskFacts } from "../story/progress";
import { SIDE_QUESTS } from "../story/sidequests";
import type { StoryReward, StoryTask } from "../story/types";
import { burningOf, NO_STOCK, readCandles, readStock } from "./stock";

/** A day counts, and a quest counts, from this much study. */
const COUNTED_SECONDS = 600;
/** How long a job past its date waits for a session that was begun in time and is still running. */
const OPEN_SESSION_GRACE_MS = 24 * 60 * 60_000;

const userSelect = {
  name: true, username: true, level: true, hunterRank: true, totalStudyMinutes: true, sylph: true, currentXP: true, xpToNextLevel: true, timezone: true,
} as const;

export const readUser = (db: Prisma.TransactionClient, userId: number) => db.user.findUniqueOrThrow({ where: { id: userId }, select: userSelect });
export type Owner = Awaited<ReturnType<typeof readUser>>;

/** What the chapter, side quest or job with this id pays. */
export function rewardOf(sku: string): StoryReward | null {
  const [kind, id] = sku.split(":");
  if (kind === "chapter") return CHAPTERS[Number(id) - 1]?.reward ?? null;
  if (kind === "quest") return SIDE_QUESTS.find((quest) => quest.id === id)?.reward ?? null;
  return JOBS.find((job) => job.id === id)?.reward ?? null;
}

/** What the receipts add up to: everything owned, and the materials bought or given. */
export async function holdingsOf(tx: Prisma.TransactionClient, userId: number) {
  const rows = await tx.worldReceipt.findMany({ where: { userId }, select: { kind: true, sku: true, earth: true, timber: true, stone: true, lumen: true } });
  const owned = new Set<string>();
  const bought: Bag = { earth: 0, timber: 0, stone: 0, lumen: 0 };
  let boughtMaterial = false;
  for (const row of rows) {
    for (const id of ["earth", "timber", "stone", "lumen"] as const) bought[id] += row[id];
    if (row.kind === "PURCHASE") {
      if (row.sku.startsWith("material:")) boughtMaterial = true;
      // Side quests and supplies are bought but are not things kept: a supply is counted in the stock.
      else if (!row.sku.startsWith("quest:") && !Object.hasOwn(SUPPLY_LIMITS, row.sku)) owned.add(row.sku);
    } else if (row.kind !== "DEPOSIT" && row.kind !== "CANDLE") {
      for (const sku of rewardOf(row.sku)?.items ?? []) owned.add(sku);
    }
  }
  return { owned: [...owned], bought, boughtMaterial };
}

/**
 * What a list of tasks can count from `from`, and up to `to` for something with a deadline. A session belongs to when it
 * started and counts its focus seconds, never its breaks. A day is the scholar's own date.
 */
export async function countSince(tx: Prisma.TransactionClient, owner: { id: number; timezone: string }, tasks: readonly StoryTask[], from: Date | null, to?: Date) {
  const counts = { studyMinutes: 0, days: 0, quests: 0, jobs: 0 };
  if (!from) return counts;
  const userId = owner.id;
  const wants = (...kinds: StoryTask["kind"][]) => tasks.some((task) => kinds.includes(task.kind));
  const window = { gte: from, ...(to ? { lte: to } : {}) };
  if (wants("study", "days")) {
    const sessions = await tx.studySession.findMany({ where: { userId, startedAt: window, endedAt: { not: null } }, select: { startedAt: true, durationSeconds: true } });
    const days = new Map<string, number>();
    let total = 0;
    for (const session of sessions) {
      // Study that ran past a deadline counts only up to it.
      const seconds = to ? Math.min(session.durationSeconds, Math.floor((to.getTime() - session.startedAt.getTime()) / 1000)) : session.durationSeconds;
      const day = TimezoneService.getUserLocalDate(owner.timezone, session.startedAt);
      total += seconds;
      days.set(day, (days.get(day) ?? 0) + seconds);
    }
    counts.studyMinutes = Math.floor(total / 60);
    counts.days = [...days.values()].filter((seconds) => seconds >= COUNTED_SECONDS).length;
  }
  if (wants("quests")) counts.quests = await tx.quest.count({ where: { userId, status: "COMPLETED", completedAt: window, elapsedSeconds: { gte: COUNTED_SECONDS } } });
  if (wants("jobs")) counts.jobs = await tx.worldJob.count({ where: { userId, status: "DONE", finishedAt: window } });
  return counts;
}

const NOTHING: Pick<TaskFacts, "deeds" | "echoes"> = { deeds: new Set(), echoes: 0 };

/** The job under way. One past its date whose tasks were not met in time is marked missed here, and is no longer under way. */
export async function currentJob(tx: Prisma.TransactionClient, owner: { id: number; timezone: string }, now: Date) {
  const row = await tx.worldJob.findFirst({ where: { userId: owner.id, status: "ACTIVE" } });
  if (!row) return null;
  const def = JOBS.find((job) => job.id === row.job);
  const tasks = def ? tasksOf(def.tasks, { ...NOTHING, ...(await countSince(tx, owner, def.tasks, row.takenAt, row.dueAt)) }) : [];
  const ready = !!def && allDone(tasks);
  const late = now > row.dueAt;
  if (late && !ready) {
    const running =
      now.getTime() - row.dueAt.getTime() < OPEN_SESSION_GRACE_MS &&
      (await tx.studySession.findFirst({ where: { userId: owner.id, endedAt: null, startedAt: { gte: row.takenAt, lte: row.dueAt } }, select: { id: true } }));
    if (!running) {
      await tx.worldJob.update({ where: { id: row.id }, data: { status: "MISSED", finishedAt: now } });
      return null;
    }
  }
  return { row, def, tasks, ready, late };
}

const progressOfUser = (owner: Owner) => ({ sylph: owner.sylph, level: owner.level, rank: owner.hunterRank, currentXp: owner.currentXP, xpToNextLevel: owner.xpToNextLevel });

/** For when the tables do not exist: a story not yet begun. */
export const blankProgress = (owner: Owner): WorldProgress => ({
  chapter: 1, startedAt: null, tasks: [], levelMet: true, ready: false, ...progressOfUser(owner), owned: [], quests: [], questsDone: [], job: null, jobsDone: 0, stock: { ...NO_STOCK }, candle: null,
});

/** The scholar's progress and their materials, inside their own transaction. */
export async function readState(tx: Prisma.TransactionClient, userId: number, doc: WorldDoc | null, now = new Date()) {
  const user = await readUser(tx, userId);
  const owner = { id: userId, timezone: user.timezone };
  const active = await currentJob(tx, owner, now);
  const holdings = await holdingsOf(tx, userId);
  const row = await tx.worldProgress.findUnique({ where: { userId }, select: { chapter: true, startedAt: true } });
  const questRows = await tx.worldQuest.findMany({ where: { userId }, orderBy: { startedAt: "asc" } });
  const jobsDone = await tx.worldJob.count({ where: { userId, status: "DONE" } });
  const tookJob = !!active || !!(await tx.worldJob.findFirst({ where: { userId }, select: { id: true } }));

  const echoes = doc?.echoes ?? [];
  const deeds = doc ? deedsOf(doc) : new Set<string>();
  // Two deeds the server saw happen itself.
  if (holdings.boughtMaterial) deeds.add("buy-material");
  if (tookJob) deeds.add("take-job");

  const chapterNumber = row?.chapter ?? 1;
  const startedAt = row?.startedAt ?? null;
  const chapter = CHAPTERS[chapterNumber - 1];
  const tasks: TaskProgress[] = chapter ? tasksOf(chapter.tasks, { deeds, echoes: echoes.length, ...(await countSince(tx, owner, chapter.tasks, startedAt)) }) : [];
  const levelMet = !chapter || user.level >= chapter.level;

  const quests: QuestProgress[] = [];
  for (const quest of questRows) {
    const def = SIDE_QUESTS.find((entry) => entry.id === quest.quest);
    if (!def || quest.finishedAt) continue;
    const counted = tasksOf(def.tasks, { deeds, echoes: echoes.length, ...(await countSince(tx, owner, def.tasks, quest.startedAt)) });
    quests.push({ id: def.id, tasks: counted, ready: allDone(counted) });
  }

  const job: JobProgress | null = active
    ? { id: active.row.job, takenAt: active.row.takenAt.toISOString(), dueAt: active.row.dueAt.toISOString(), tasks: active.tasks, ready: active.ready, late: active.late }
    : null;

  const progress: WorldProgress = {
    chapter: chapterNumber,
    startedAt: startedAt?.toISOString() ?? null,
    tasks,
    levelMet,
    ready: !!chapter && !!startedAt && levelMet && allDone(tasks),
    ...progressOfUser(user),
    owned: holdings.owned,
    quests,
    questsDone: questRows.filter((quest) => quest.finishedAt).map((quest) => quest.quest),
    job,
    jobsDone,
    stock: await readStock(tx, userId),
    candle: burningOf(await readCandles(tx, userId, now), now),
  };
  return { progress, allowance: allowance({ level: user.level, echoes, bought: holdings.bought }) };
}
