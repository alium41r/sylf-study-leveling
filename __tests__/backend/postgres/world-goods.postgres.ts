/**
 * The Market's goods on real rows: supplies and their limits, the candle's XP, the day off on the calendar, block sets on
 * save and reset-progress. PGlite runs one transaction at a time, so the "at once" cases show that a second request gets
 * the right answer, not that the locks hold under contention: that needs a full PostgreSQL server. Its one connection also
 * cannot take an unlocked read in the middle of other requests, so no GET is sent at the same time as anything.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { createUser, db, request, tokenFor } from "./support";
import { GET as load, PUT as put } from "@/app/api/world/route";
import { POST as market } from "@/app/api/world/market/route";
import { GET as readGoods, POST as goods } from "@/app/api/world/goods/route";
import { GET as restStatus, POST as restDay } from "@/app/api/user/study-schedule/floating-rest-day/route";
import { POST as resetProgress } from "@/app/api/user/reset-progress/route";
import { HpPenaltyService } from "@/lib/hp-penalty-service";
import { BLOCKS } from "@/lib/world/blocks";
import { defaultDoc } from "@/lib/world/doc";
import { itemOf } from "@/lib/world/market/catalog";
import { CANDLE, SUPPLY_LIMITS, type SupplyId } from "@/lib/world/market/goods";
import { encodeDiff } from "@/lib/world/voxel/codec";
import type { WorldDoc } from "@/lib/world/contracts";

const pool = db();
const price = (sku: string) => itemOf(sku)!.price;
const START = 1_000_000;
const PASSWORD = "reset-me-please";

let id: number;
let token: string;
let requests = 0;
const requestId = () => `pg-goods-${String(++requests).padStart(4, "0")}`;

beforeAll(async () => {
  await pool.query("SET TIME ZONE 'UTC'");
  const user = await createUser(pool, { sylph: START, password: await bcrypt.hash(PASSWORD, 4), verificationStatus: "UNVERIFIED" });
  id = user.id;
  token = await tokenFor(user);
  await pool.query(`UPDATE "User" SET level = 20, timezone = 'UTC', "restDays" = '{}' WHERE id = $1`, [id]);
});
afterAll(() => pool.end());

type Route = (req: ReturnType<typeof request>) => Promise<Response>;
async function call(route: Route, path: string, method = "GET", body?: unknown) {
  const response = await route(request(path, { token, method, body }));
  return { status: response.status, body: await response.json() };
}
const buy = (sku: string, quantity = 1, key = requestId()) => call(market, "/api/world/market", "POST", { sku, quantity, requestId: key });
const mine = () => call(readGoods, "/api/world/goods");
const act = (action: string) => call(goods, "/api/world/goods", "POST", { action });
const one = async (sql: string, values: unknown[] = [id]) => (await pool.query(sql, values)).rows[0];
const sylph = async () => (await one(`SELECT sylph FROM "User" WHERE id = $1`)).sylph;
const stock = async (supply: SupplyId) => (await mine()).body.stock[supply];
const candleXp = async () => Number((await one(`SELECT COALESCE(sum(amount), 0) AS xp FROM "XpLedger" WHERE "userId" = $1 AND reason = 'WORLD_CANDLE'`)).xp);
/** A settled session that ended just now, `ago` minutes after it began, with `focus` minutes counted. */
const studied = (ago: number, focus = ago) =>
  pool.query(
    `INSERT INTO "StudySession" ("userId", "startedAt", "endedAt", "durationMinutes", "durationSeconds")
     VALUES ($1, (now() AT TIME ZONE 'utc') - make_interval(mins => $2), now() AT TIME ZONE 'utc', $3, $3 * 60)`,
    [id, ago, focus],
  );
/** Moves the burning candle back, so that there is time after it was lit. */
const age = (minutes: number) =>
  pool.query(
    `UPDATE "WorldReceipt" SET "createdAt" = "createdAt" - make_interval(mins => $2),
       result = jsonb_set(result, '{litAt}', to_jsonb(to_char((result->>'litAt')::timestamptz - make_interval(mins => $2), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
     WHERE "userId" = $1 AND key LIKE 'candle:lit:%'`,
    [id, minutes],
  );

describe("supplies", () => {
  it("puts each where the rest of Sylf looks, and stops at the limit", async () => {
    for (const supply of Object.keys(SUPPLY_LIMITS) as SupplyId[]) {
      const bought = await buy(supply, SUPPLY_LIMITS[supply] - 1);
      expect(bought.status).toBe(200);
      expect(bought.body.progress.stock[supply]).toBe(SUPPLY_LIMITS[supply] - 1);
      expect(bought.body.progress.owned).not.toContain(supply);
      const held = await sylph();
      if (SUPPLY_LIMITS[supply] > 2) expect((await buy(supply, 2)).body.code).toBe("full");
      expect(await sylph()).toBe(held);
    }
    expect((await one(`SELECT quantity FROM "InventoryItem" WHERE "userId" = $1 AND "itemKey" = 'STREAK_FREEZE'`)).quantity).toBe(1);
    expect((await one(`SELECT i.sku, u.quantity FROM "UserInventory" u JOIN "Item" i ON i.id = u."itemId" WHERE u."userId" = $1`))).toEqual({ sku: "epic-recovery-flask", quantity: 2 });
  });

  it("gives one for the same purchase sent twice at once, and only up to the limit for different ones", async () => {
    const before = await sylph();
    const same = requestId();
    const twins = await Promise.all([buy("good:streak-shield", 1, same), buy("good:streak-shield", 1, same)]);
    expect(twins.map((answer) => answer.status)).toEqual([200, 200]);
    expect(await stock("good:streak-shield")).toBe(2);
    expect(await sylph()).toBe(before - price("good:streak-shield"));

    const rivals = await Promise.all([buy("good:warm-tea"), buy("good:warm-tea")]);
    expect(rivals.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(await stock("good:warm-tea")).toBe(3);
    expect(await sylph()).toBe(before - price("good:streak-shield") - price("good:warm-tea"));
  });

  it("lets warm tea take a missed day's damage", async () => {
    await pool.query(`UPDATE "User" SET hp = 40, "maxHp" = 100, "lastDailyPenaltyEvaluatedDate" = to_char((now() AT TIME ZONE 'utc') - interval '2 days', 'YYYY-MM-DD') WHERE id = $1`, [id]);
    await HpPenaltyService.reconcileDailyHpPenalty(id);
    expect((await one(`SELECT hp FROM "User" WHERE id = $1`)).hp).toBe(90);
    expect(await stock("good:warm-tea")).toBe(2);
  });
});

describe("the candle", () => {
  it("lights once for two presses at once, and uses one", async () => {
    const before = await stock("good:candle");
    const both = await Promise.all([act("light-candle"), act("light-candle")]);
    expect(both.map((answer) => answer.status)).toEqual([200, 200]);
    expect(both[0].body.goods.candle).toEqual(both[1].body.goods.candle);
    expect(both[0].body).toMatchObject({ progress: { candle: { minutes: 0 } }, goods: { candle: { minutes: 0 } } });
    expect(both[0].body.allowance).toBeTruthy();
    expect(await stock("good:candle")).toBe(before - 1);
  });

  it("pays only for study after it was lit, once, and never above its cap", async () => {
    await studied(90);
    // Lit a moment ago: none of that session was after it, beyond the moment.
    expect((await act("collect-candle")).body.paid).toBeUndefined();

    await pool.query(`DELETE FROM "StudySession" WHERE "userId" = $1`, [id]);
    await age(600);
    await studied(30);
    const both = await Promise.all([act("collect-candle"), act("collect-candle")]);
    expect(both.map((answer) => answer.status)).toEqual([200, 200]);
    expect(both.map((answer) => answer.body.paid?.xp).filter(Boolean)).toEqual([30 * CANDLE.xpPerMinute]);
    expect(await candleXp()).toBe(30 * CANDLE.xpPerMinute);
    expect((await mine()).body.candle.minutes).toBe(30);

    // A pause is not study: 100 minutes long, 20 of them focused.
    await studied(100, 20);
    // Reading the goods pays too.
    expect((await mine()).body.paid.xp).toBe(20 * CANDLE.xpPerMinute);

    await studied(200);
    await studied(200);
    expect((await act("collect-candle")).body.paid.xp).toBe((CANDLE.maxMinutes - 50) * CANDLE.xpPerMinute);
    await studied(60);
    expect((await act("collect-candle")).body.paid).toBeUndefined();
    expect(await candleXp()).toBe(CANDLE.maxMinutes * CANDLE.xpPerMinute);
    expect((await call(load, "/api/world")).body.progress.candle.minutes).toBe(CANDLE.maxMinutes);
  });

  it("refuses a second the same day once the first is out", async () => {
    await pool.query(`UPDATE "WorldReceipt" SET result = jsonb_set(result, '{litAt}', '"2000-01-01T00:00:00Z"') WHERE "userId" = $1 AND key LIKE 'candle:lit:%'`, [id]);
    const before = await stock("good:candle");
    expect((await act("light-candle")).body).toMatchObject({ code: "candle-today" });
    expect(await stock("good:candle")).toBe(before);
  });
});

describe("the day off", () => {
  // Monday to Wednesday of a week well ahead.
  const [first, second, third] = ["2030-03-04", "2030-03-05", "2030-03-06"];
  const set = (dateKey: string, enabled: boolean) => call(restDay, "/api/user/study-schedule/floating-rest-day", "POST", { dateKey, enabled });
  const status = (dateKey: string) => call(restStatus, `/api/user/study-schedule/floating-rest-day?dateKey=${dateKey}`);

  it("allows one extra day in a week, and is given back exactly once", async () => {
    await pool.query(`UPDATE "InventoryItem" SET quantity = 2 WHERE "userId" = $1 AND "itemKey" = 'REST_DAY_PASS'`, [id]);
    expect((await set(first, true)).body).toMatchObject({ action: "added", usedPass: false, passes: 2 });
    expect((await status(second)).body).toMatchObject({ canAdd: true, passes: 2, weekUsage: 1 });
    const twice = await Promise.all([set(second, true), set(second, true)]);
    expect(twice.map((answer) => answer.status)).toEqual([200, 200]);
    expect(await stock("good:day-off")).toBe(1);
    expect((await set(third, true)).body.error).toBe("WEEKLY_REST_DAY_LIMIT_REACHED");
    expect(await stock("good:day-off")).toBe(1);

    const removed = await Promise.all([set(second, false), set(second, false)]);
    expect(removed.map((answer) => answer.body.passReturned).filter(Boolean)).toHaveLength(1);
    expect(await stock("good:day-off")).toBe(2);
    await set(first, false);
    expect(await stock("good:day-off")).toBe(2);
  });

  it("does not give a pass back for a day already past", async () => {
    await set("2020-03-02", true);
    await set("2020-03-03", true);
    expect(await stock("good:day-off")).toBe(1);
    expect((await set("2020-03-03", false)).body.passReturned).toBe(false);
    expect(await stock("good:day-off")).toBe(1);
  });
});

describe("block sets", () => {
  const marble = BLOCKS.find((block) => block?.key === "marble")!.id;
  const edits = (cells: number[]) => {
    const data = new Uint8Array(2000);
    for (const cell of cells) data[cell] = marble;
    return encodeDiff(new Uint8Array(data.length), data);
  };
  let revision = 0;
  async function save(over: Partial<WorldDoc>) {
    const answer = await call(put, "/api/world", "PUT", { doc: { ...defaultDoc("Home"), ...over }, revision });
    if (answer.status === 200) revision = answer.body.revision;
    return answer;
  }

  it("refuses new blocks of a set that was not bought, and keeps what is already placed", async () => {
    expect((await save({ edits: edits([1000]) })).body).toMatchObject({ code: "not-owned", items: ["blocks:marble"] });
    expect((await buy("blocks:marble")).status).toBe(200);
    expect((await save({ edits: edits([1000, 1001]) })).status).toBe(200);
    await pool.query(`DELETE FROM "WorldReceipt" WHERE "userId" = $1 AND sku = 'blocks:marble'`, [id]);
    expect((await save({ edits: edits([1001]), name: "Still mine" })).status).toBe(200);
    expect((await save({ edits: edits([1001, 1002]) })).body.items).toEqual(["blocks:marble"]);
  });

  it("checks gliders and trails as clothes", async () => {
    const wear = { ...defaultDoc("a").wear, glider: "wear:glider-paper", trail: "wear:trail-stars" };
    expect((await save({ edits: edits([1001]), wear })).body.items).toEqual(["wear:glider-paper", "wear:trail-stars"]);
  });
});

describe("reset-progress", () => {
  it("puts the candle out and keeps what is in stock", async () => {
    const before = (await mine()).body.stock;
    expect((await call(resetProgress, "/api/user/reset-progress", "POST", { password: PASSWORD })).status).toBe(200);
    token = await tokenFor({ ...(await one(`SELECT id, email, username, "tokenVersion" FROM "User" WHERE id = $1`)) });
    expect((await mine()).body).toMatchObject({ stock: before, candle: null });
    expect(Number((await one(`SELECT count(*) FROM "WorldReceipt" WHERE "userId" = $1 AND kind = 'CANDLE'`)).count)).toBe(0);
  });
});
