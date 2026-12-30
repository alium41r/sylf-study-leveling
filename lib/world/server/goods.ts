/**
 * What a scholar has from the Market, read by the rest of Sylf, and the candle. A candle's XP is paid for the minutes not yet
 * paid, through world_pay_atomic, so reading twice or retrying never pays twice.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { TimezoneService } from "@/lib/timezone-service";
import type { Bag, WorldPaid, WorldProgress } from "../contracts";
import { CANDLE, type WorldGoods } from "../market/goods";
import { pay, paidOf, state } from "./actions";
import { isMissingTable, withOwner, WorldError, WorldUnavailableError } from "./db";
import { holdingsOf, readUser } from "./progress";
import { burningOf, CANDLE_LIT, readCandles, readStock, takeSupply, type Candle } from "./stock";

/** A POST's answer: what the World's other actions answer, and the goods the timer reads. */
export interface GoodsAction { progress: WorldProgress; allowance: Bag; paid?: WorldPaid; goods: WorldGoods }

async function collect(tx: Prisma.TransactionClient, userId: number): Promise<{ candles: Candle[]; paid?: WorldPaid }> {
  const candles = await readCandles(tx, userId);
  let paid: WorldPaid | undefined;
  for (const candle of candles) {
    if (candle.minutes <= candle.paid) continue;
    const xp = (candle.minutes - candle.paid) * CANDLE.xpPerMinute;
    const payment = paidOf(await pay(tx, userId, { key: `candle:${candle.day}:${candle.minutes}`, kind: "CANDLE", sku: "good:candle", sylph: 0, xp }), "good:candle");
    await tx.worldReceipt.update({ where: { id: candle.id }, data: { result: { litAt: candle.litAt.toISOString(), paidMinutes: candle.minutes } } });
    candle.paid = candle.minutes;
    paid = paid
      ? { ...paid, xp: paid.xp + payment.xp, sylph: paid.sylph + payment.sylph, levelsGained: paid.levelsGained + payment.levelsGained, didRankUp: paid.didRankUp || payment.didRankUp }
      : payment;
  }
  return { candles, paid };
}

async function answer(tx: Prisma.TransactionClient, userId: number, paid?: WorldPaid): Promise<GoodsAction> {
  const current = await state(tx, userId);
  const { owned, stock, candle } = current.progress;
  return { ...current, ...(paid ? { paid } : {}), goods: { owned, stock, candle } };
}

export const collectCandle = (userId: number): Promise<GoodsAction> =>
  withOwner(userId, async (tx) => answer(tx, userId, (await collect(tx, userId)).paid));

/**
 * Takes no lock and reads little unless a candle owes something: the whole app asks this often. `paid` is there when this
 * read paid it.
 */
export async function readGoods(userId: number): Promise<WorldGoods & { paid?: WorldPaid }> {
  try {
    const candles = await readCandles(prisma, userId);
    if (candles.some((candle) => candle.minutes > candle.paid)) {
      const { goods, paid } = await collectCandle(userId);
      return { ...goods, ...(paid ? { paid } : {}) };
    }
    return { owned: (await holdingsOf(prisma, userId)).owned, stock: await readStock(prisma, userId), candle: burningOf(candles) };
  } catch (error) {
    if (isMissingTable(error)) throw new WorldUnavailableError();
    throw error;
  }
}

export const lightCandle = (userId: number): Promise<GoodsAction> =>
  withOwner(userId, async (tx) => {
    const { candles, paid } = await collect(tx, userId);
    // Asking again while one burns (a double press, a lost answer) uses nothing up.
    if (burningOf(candles)) return answer(tx, userId, paid);
    const now = new Date();
    const key = CANDLE_LIT + TimezoneService.getUserLocalDate((await readUser(tx, userId)).timezone, now);
    if (await tx.worldReceipt.findUnique({ where: { userId_key: { userId, key } }, select: { id: true } })) {
      throw new WorldError(409, "candle-today", "One candle a day. Light the next one tomorrow.");
    }
    if (!(await takeSupply(tx, userId, "good:candle"))) throw new WorldError(409, "no-candle", "You have no candles left.");
    await tx.worldReceipt.create({
      data: { userId, key, kind: "CANDLE", sku: "good:candle", quantity: 1, sylph: 0, xp: 0, earth: 0, timber: 0, stone: 0, lumen: 0, createdAt: now, result: { litAt: now.toISOString(), paidMinutes: 0 } },
    });
    return answer(tx, userId, paid);
  });
