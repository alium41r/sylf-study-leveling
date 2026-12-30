/**
 * Supplies from the Market are ordinary rows the rest of Sylf already reads (the streak freeze, the recovery flask), plus the
 * burning candle. Callers that change stock hold the scholar's economic lock (`withOwner` or `executionTransaction`).
 */
import type { Prisma } from "@prisma/client";
import { CANDLE, type SupplyId, type WorldGoods } from "../market/goods";

/** The HP penalty takes the damage with this item and gives back 50 health. */
const TEA_SKU = "epic-recovery-flask";
const KEYS = { "good:streak-shield": "STREAK_FREEZE", "good:day-off": "REST_DAY_PASS", "good:candle": "FOCUS_CANDLE" } as const;
type Kept = keyof typeof KEYS;

export const NO_STOCK: Readonly<Record<SupplyId, number>> = { "good:streak-shield": 0, "good:warm-tea": 0, "good:day-off": 0, "good:candle": 0 };

const total = (rows: readonly { quantity: number }[]) => rows.reduce((sum, row) => sum + Math.max(0, row.quantity), 0);

export async function countSupply(db: Prisma.TransactionClient, userId: number, supply: SupplyId): Promise<number> {
  if (supply === "good:warm-tea") return total(await db.userInventory.findMany({ where: { userId, item: { sku: TEA_SKU } }, select: { quantity: true } }));
  return total(await db.inventoryItem.findMany({ where: { userId, itemKey: KEYS[supply] }, select: { quantity: true } }));
}

export async function readStock(db: Prisma.TransactionClient, userId: number): Promise<Record<SupplyId, number>> {
  const rows = await db.inventoryItem.findMany({ where: { userId, itemKey: { in: Object.values(KEYS) } }, select: { itemKey: true, quantity: true } });
  const kept = (supply: Kept) => total(rows.filter((row) => row.itemKey === KEYS[supply]));
  return {
    "good:streak-shield": kept("good:streak-shield"),
    "good:warm-tea": await countSupply(db, userId, "good:warm-tea"),
    "good:day-off": kept("good:day-off"),
    "good:candle": kept("good:candle"),
  };
}

export async function addSupply(tx: Prisma.TransactionClient, userId: number, supply: SupplyId, quantity: number): Promise<void> {
  if (supply === "good:warm-tea") {
    // The row the shop seed makes; made here too for a database that was never seeded.
    await tx.item.createMany({
      data: [{ sku: TEA_SKU, name: "Greater Recovery Flask", description: "Restores 50 HP to quickly rebound from intense study weeks.", category: "CONSUMABLE", slot: "NONE", rarity: "EPIC", rankRequirement: "RANK C", costSylph: 400, effectPayload: { restoreHp: 50 } }],
      skipDuplicates: true,
    });
    const item = await tx.item.findUniqueOrThrow({ where: { sku: TEA_SKU }, select: { id: true } });
    await tx.userInventory.upsert({ where: { userId_itemId: { userId, itemId: item.id } }, create: { userId, itemId: item.id, quantity }, update: { quantity: { increment: quantity } } });
    return;
  }
  // One row is added to, never a second one made: the readers of the streak freeze look at whichever row comes first.
  const row = await tx.inventoryItem.findFirst({ where: { userId, itemKey: KEYS[supply] }, orderBy: [{ quantity: "desc" }, { id: "asc" }], select: { id: true } });
  if (row) await tx.inventoryItem.update({ where: { id: row.id }, data: { quantity: { increment: quantity } } });
  else await tx.inventoryItem.create({ data: { userId, itemKey: KEYS[supply], quantity } });
}

/** Uses one up. False when there is none. */
export async function takeSupply(tx: Prisma.TransactionClient, userId: number, supply: Kept): Promise<boolean> {
  const row = await tx.inventoryItem.findFirst({ where: { userId, itemKey: KEYS[supply], quantity: { gt: 0 } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!row) return false;
  await tx.inventoryItem.update({ where: { id: row.id }, data: { quantity: { decrement: 1 } } });
  return true;
}

/* ── The candle: one receipt when it is lit, which remembers the minutes already paid for ── */

export const CANDLE_LIT = "candle:lit:";
const LOOK_BACK_MS = 7 * 24 * 60 * 60_000;

export interface Candle { id: number; day: string; litAt: Date; endsAt: Date; paid: number; minutes: number }

/** Candles lit lately, oldest first, each with the minutes of settled focus study inside its day (never above the cap). */
export async function readCandles(db: Prisma.TransactionClient, userId: number, now = new Date()): Promise<Candle[]> {
  const rows = await db.worldReceipt.findMany({
    where: { userId, kind: "CANDLE", key: { startsWith: CANDLE_LIT }, createdAt: { gte: new Date(now.getTime() - LOOK_BACK_MS) } },
    orderBy: { id: "asc" },
    select: { id: true, key: true, result: true },
  });
  const candles: Candle[] = [];
  for (const row of rows) {
    const { litAt: stamp, paidMinutes } = row.result as { litAt: string; paidMinutes: number };
    const litAt = new Date(stamp);
    const endsAt = new Date(litAt.getTime() + CANDLE.hours * 60 * 60_000);
    let minutes = paidMinutes;
    if (paidMinutes < CANDLE.maxMinutes) {
      const sessions = await db.studySession.findMany({
        where: { userId, startedAt: { lt: endsAt }, endedAt: { gt: litAt } },
        select: { startedAt: true, endedAt: true, durationSeconds: true },
      });
      let seconds = 0;
      for (const session of sessions) {
        // Only the part inside the candle's day, and never more than the focus time the session was given.
        const inside = Math.min(session.endedAt!.getTime(), endsAt.getTime()) - Math.max(session.startedAt.getTime(), litAt.getTime());
        seconds += Math.max(0, Math.min(session.durationSeconds, Math.floor(inside / 1000)));
      }
      minutes = Math.max(paidMinutes, Math.min(CANDLE.maxMinutes, Math.floor(seconds / 60)));
    }
    candles.push({ id: row.id, day: row.key.slice(CANDLE_LIT.length), litAt, endsAt, paid: paidMinutes, minutes });
  }
  return candles;
}

export function burningOf(candles: readonly Candle[], now = new Date()): WorldGoods["candle"] {
  const lit = candles.find((candle) => candle.endsAt > now);
  return lit ? { litAt: lit.litAt.toISOString(), endsAt: lit.endsAt.toISOString(), minutes: lit.minutes } : null;
}
