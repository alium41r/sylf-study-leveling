/**
 * Buying, the story and jobs. A request names things by id only; every price, reward, level and task comes from our own data
 * files, and all money moves through world_pay_atomic, which pays each key once.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import type { Bag, TaskProgress, WorldPaid, WorldProgress } from "../contracts";
import { isOwned, itemOf, maxQuantityOf } from "../market/catalog";
import { SUPPLY_LIMITS } from "../market/goods";
import { CHAPTERS } from "../story/chapters";
import { JOBS } from "../story/jobs";
import { allDone, deedsOf, tasksOf } from "../story/progress";
import { SIDE_QUESTS } from "../story/sidequests";
import { withOwner, WorldError } from "./db";
import { countSince, currentJob, holdingsOf, readState, readUser, rewardOf } from "./progress";
import { readIsland } from "./service";
import { addSupply, countSupply } from "./stock";

type State = { progress: WorldProgress; allowance: Bag };
type Answer = State & { paid?: WorldPaid };

const DAY_MS = 24 * 60 * 60_000;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const invalid = () => new WorldError(400, "invalid-request", "The request could not be read.");
const noSuchThing = () => new WorldError(404, "unknown-item", "There is no such thing here.");
const tooLow = (level: number) => new WorldError(403, "level", `This opens at level ${level}.`, { level });
const tooPoor = () => new WorldError(409, "not-enough-sylph", "You do not have enough Sylph.");
const notReady = (tasks: readonly TaskProgress[]) =>
  new WorldError(409, "not-ready", "There is still something to do.", { missing: tasks.filter((task) => task.have < task.need) });

export const state = async (tx: Prisma.TransactionClient, userId: number): Promise<State> => readState(tx, userId, (await readIsland(tx, userId))?.doc ?? null);

/** What world_pay_atomic answers, and keeps on the receipt. */
interface Payment {
  sylph: number;
  stipend: number;
  xp: number;
  earth: number;
  timber: number;
  stone: number;
  lumen: number;
  levelsGained: number;
  didRankUp: boolean;
  requestId?: string;
}
interface Charge {
  key: string;
  kind: "PURCHASE" | "CHAPTER" | "QUEST" | "JOB" | "DEPOSIT" | "CANDLE";
  sku: string;
  quantity?: number;
  /** Negative to spend. */
  sylph: number;
  xp?: number;
  bag?: Partial<Bag>;
}

export async function pay(tx: Prisma.TransactionClient, userId: number, { key, kind, sku, quantity = 1, sylph, xp = 0, bag = {} }: Charge): Promise<Payment> {
  try {
    const rows = await tx.$queryRaw<{ result: Payment }[]>`SELECT public.world_pay_atomic(${userId}::int, ${key}::text, ${kind}::text, ${sku}::text, ${quantity}::int, ${sylph}::int, ${xp}::int, ${bag.earth ?? 0}::int, ${bag.timber ?? 0}::int, ${bag.stone ?? 0}::int, ${bag.lumen ?? 0}::int) AS result`;
    return rows[0].result;
  } catch (error) {
    if (error instanceof Error && error.message.includes("Insufficient Sylph")) throw tooPoor();
    throw error;
  }
}

const receiptFor = (tx: Prisma.TransactionClient, userId: number, key: string) =>
  tx.worldReceipt.findUnique({ where: { userId_key: { userId, key } }, select: { sku: true, quantity: true, result: true } });

/** The same words for a payment just made and for the same one asked about again. */
export function paidOf(payment: Payment, sku: string): WorldPaid {
  const bag: Partial<Bag> = {};
  for (const id of ["earth", "timber", "stone", "lumen"] as const) if (payment[id]) bag[id] = payment[id];
  return {
    xp: payment.xp,
    sylph: payment.sylph + payment.stipend,
    bag,
    items: [...(rewardOf(sku)?.items ?? [])],
    levelsGained: payment.levelsGained,
    didRankUp: payment.didRankUp,
  };
}

const paidAgain = async (tx: Prisma.TransactionClient, userId: number, receipt: { sku: string; result: unknown }): Promise<Answer> => ({
  ...(await state(tx, userId)),
  paid: paidOf(receipt.result as unknown as Payment, receipt.sku),
});

export async function buy(userId: number, body: Record<string, unknown>): Promise<Answer> {
  const { sku, quantity, requestId } = body;
  if (typeof sku !== "string" || sku.length > 80 || typeof requestId !== "string" || !REQUEST_ID.test(requestId)) throw invalid();
  const item = itemOf(sku);
  if (!item) throw noSuchThing();
  if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > maxQuantityOf(item)) throw invalid();
  const count = quantity as number;

  return withOwner(userId, async (tx) => {
    const key = item.once ? `own:${sku}` : `buy:${requestId}`;
    const receipt = await receiptFor(tx, userId, key);
    if (receipt) {
      // The same request again gets the same answer. Anything else under this key is a new wish for something already had.
      if (item.once && (receipt.result as unknown as Payment).requestId !== requestId) throw new WorldError(409, "already-owned", "You already have this.");
      if (!item.once && (receipt.sku !== sku || receipt.quantity !== count)) throw new WorldError(409, "request-reused", "That request was already used.");
      return state(tx, userId);
    }
    if (item.once && isOwned((await holdingsOf(tx, userId)).owned, sku)) throw new WorldError(409, "already-owned", "You already have this.");

    const user = await readUser(tx, userId);
    if (user.level < item.level) throw tooLow(item.level);
    const { supply } = item.gives;
    if (supply && (await countSupply(tx, userId, supply)) + count > SUPPLY_LIMITS[supply]) {
      throw new WorldError(409, "full", `You can keep ${SUPPLY_LIMITS[supply]} of these at most.`, { limit: SUPPLY_LIMITS[supply] });
    }
    const cost = item.price * count;
    if (user.sylph < cost) throw tooPoor();
    const bag: Partial<Bag> = {};
    for (const [id, amount] of Object.entries(item.gives.bag ?? {})) bag[id as keyof Bag] = (amount ?? 0) * count;
    const payment = await pay(tx, userId, { key, kind: "PURCHASE", sku, quantity: count, sylph: -cost, bag });
    if (supply) await addSupply(tx, userId, supply, count);
    if (item.once) await tx.worldReceipt.update({ where: { userId_key: { userId, key } }, data: { result: { ...payment, requestId } } });
    if (item.group === "quests") await tx.worldQuest.create({ data: { userId, quest: sku.slice("quest:".length), startedAt: new Date() } });
    return state(tx, userId);
  });
}

export async function story(userId: number, body: Record<string, unknown>): Promise<Answer> {
  const { action, chapter, quest } = body;
  if (action === "begin") {
    return withOwner(userId, async (tx) => {
      const row = await tx.worldProgress.findUnique({ where: { userId }, select: { startedAt: true } });
      if (!row?.startedAt) {
        const startedAt = new Date();
        await tx.worldProgress.upsert({ where: { userId }, create: { userId, chapter: 1, startedAt }, update: { startedAt } });
      }
      return state(tx, userId);
    });
  }
  if (action !== "finish" || (chapter === undefined) === (quest === undefined)) throw invalid();
  return chapter === undefined ? finishQuest(userId, quest) : finishChapter(userId, chapter);
}

async function finishChapter(userId: number, number: unknown): Promise<Answer> {
  if (!Number.isInteger(number) || (number as number) < 1 || (number as number) > CHAPTERS.length) throw invalid();
  const chapter = CHAPTERS[(number as number) - 1];
  const sku = `chapter:${chapter.number}`;

  return withOwner(userId, async (tx) => {
    const receipt = await receiptFor(tx, userId, sku);
    if (receipt) return paidAgain(tx, userId, receipt);
    const { progress } = await state(tx, userId);
    if (!progress.startedAt) throw new WorldError(409, "not-ready", "The story has not begun.", { missing: [] });
    if (progress.chapter !== chapter.number) throw new WorldError(409, "wrong-chapter", "That is not the page you are on.", { chapter: progress.chapter });
    if (!progress.levelMet) throw tooLow(chapter.level);
    if (!progress.ready) throw notReady(progress.tasks);

    const { xp, sylph, bag } = chapter.reward;
    const payment = await pay(tx, userId, { key: sku, kind: "CHAPTER", sku, sylph, xp, bag });
    await tx.worldProgress.update({ where: { userId }, data: { chapter: chapter.number + 1, startedAt: new Date() } });
    return { ...(await state(tx, userId)), paid: paidOf(payment, sku) };
  });
}

async function finishQuest(userId: number, id: unknown): Promise<Answer> {
  if (typeof id !== "string") throw invalid();
  const quest = SIDE_QUESTS.find((entry) => entry.id === id);
  if (!quest) throw noSuchThing();
  const sku = `quest:${quest.id}`;

  return withOwner(userId, async (tx) => {
    const receipt = await receiptFor(tx, userId, sku);
    if (receipt) return paidAgain(tx, userId, receipt);
    const row = await tx.worldQuest.findUnique({ where: { userId_quest: { userId, quest: quest.id } } });
    if (!row) throw new WorldError(409, "not-started", "You have not taken this on.");
    const user = await readUser(tx, userId);
    const doc = (await readIsland(tx, userId))?.doc;
    const tasks = tasksOf(quest.tasks, {
      deeds: doc ? deedsOf(doc) : new Set(),
      echoes: doc?.echoes.length ?? 0,
      ...(await countSince(tx, { id: userId, timezone: user.timezone }, quest.tasks, row.startedAt)),
    });
    if (!allDone(tasks)) throw notReady(tasks);

    const { xp, sylph, bag } = quest.reward;
    const payment = await pay(tx, userId, { key: sku, kind: "QUEST", sku, sylph, xp, bag });
    await tx.worldQuest.update({ where: { userId_quest: { userId, quest: quest.id } }, data: { finishedAt: new Date() } });
    return { ...(await state(tx, userId)), paid: paidOf(payment, sku) };
  });
}

export async function jobs(userId: number, body: Record<string, unknown>): Promise<Answer> {
  const { action, job: id } = body;
  if ((action !== "take" && action !== "finish" && action !== "leave") || typeof id !== "string") throw invalid();
  const job = JOBS.find((entry) => entry.id === id);
  if (!job) throw noSuchThing();
  const sku = `job:${job.id}`;

  // A refusal is returned, not thrown, so that a job just marked missed stays marked.
  const answer = await withOwner(userId, async (tx): Promise<Answer | WorldError> => {
    const now = new Date();
    const user = await readUser(tx, userId);
    const active = await currentJob(tx, { id: userId, timezone: user.timezone }, now);
    const mine = active?.row.job === job.id ? active : null;
    const latest = () => tx.worldJob.findFirst({ where: { userId, job: job.id }, orderBy: { takenAt: "desc" } });

    if (action === "take") {
      if (mine) return state(tx, userId);
      if (active) return new WorldError(409, "job-active", "You can only hold one job at a time.");
      if (user.level < job.level) return tooLow(job.level);
      if (user.sylph < job.deposit) return tooPoor();
      const row = await tx.worldJob.create({ data: { userId, job: job.id, takenAt: now, dueAt: new Date(now.getTime() + job.within * DAY_MS), status: "ACTIVE" } });
      await pay(tx, userId, { key: `deposit:${row.id}`, kind: "DEPOSIT", sku, sylph: -job.deposit });
      return state(tx, userId);
    }

    if (mine) {
      if (action === "leave") {
        await tx.worldJob.update({ where: { id: mine.row.id }, data: { status: "LEFT", finishedAt: now } });
        return state(tx, userId);
      }
      if (!mine.ready) return notReady(mine.tasks);
      const { xp, sylph, bag } = job.reward;
      const payment = await pay(tx, userId, { key: `job:${mine.row.id}`, kind: "JOB", sku, sylph: job.deposit + sylph, xp, bag });
      await tx.worldJob.update({ where: { id: mine.row.id }, data: { status: "DONE", finishedAt: now } });
      return { ...(await state(tx, userId)), paid: paidOf(payment, sku) };
    }

    const last = await latest();
    if (action === "leave" && last?.status === "LEFT") return state(tx, userId);
    if (action === "finish") {
      const receipt = last?.status === "DONE" ? await receiptFor(tx, userId, `job:${last.id}`) : null;
      if (receipt) return paidAgain(tx, userId, receipt);
      if (last?.status === "MISSED") return new WorldError(409, "missed", "This job ran out of time.");
    }
    return new WorldError(409, "not-taken", "You have not taken this job.");
  });
  if (answer instanceof WorldError) throw answer;
  return answer;
}
