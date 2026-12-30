/** world_pay_atomic on real PostgreSQL: one payment per key, no negative balance, levels and ledgers. */
import { afterAll, describe, expect, it } from "vitest";
import { createUser, db } from "./support";

const pool = db();
afterAll(() => pool.end());

const CALL = "SELECT public.world_pay_atomic($1::int, $2::text, $3::text, $4::text, 1, $5::int, $6::int, $7::int, 0, 0, 0) AS result";
const pay = async (userId: number, key: string, { kind = "PURCHASE", sylph = 0, xp = 0, earth = 0 } = {}) =>
  (await pool.query(CALL, [userId, key, kind, "test:thing", sylph, xp, earth])).rows[0].result;

/** An account whose two balances already differ, as they can after Sylph is put into an attribute. */
async function account(sylph: number) {
  const user = await createUser(pool, { sylph });
  await pool.query(`INSERT INTO "UserStats" ("userId", currency, "updatedAt") VALUES ($1, $2, now())`, [user.id, sylph + 500]);
  return user.id;
}
const read = async (userId: number) =>
  (await pool.query(`SELECT u.sylph, s.currency, u.level, u."currentXP", u."hunterRank", s.level AS "statsLevel", s."skillPoints" FROM "User" u JOIN "UserStats" s ON s."userId" = u.id WHERE u.id = $1`, [userId])).rows[0];
const count = async (table: string, userId: number) => Number((await pool.query(`SELECT count(*) FROM "${table}" WHERE "userId" = $1`, [userId])).rows[0].count);

describe("world_pay_atomic", () => {
  it("charges once when the same key arrives several times at once", async () => {
    const id = await account(100);
    const results = await Promise.all([1, 2, 3].map(() => pay(id, "buy:same-request", { sylph: -30, earth: 120 })));
    expect(results.filter((result) => !result.repeated)).toHaveLength(1);
    expect(new Set(results.map((result) => result.balance))).toEqual(new Set([70]));
    expect(await read(id)).toMatchObject({ sylph: 70, currency: 70 });
    expect(await count("WorldReceipt", id)).toBe(1);
    expect(await count("SylphLedger", id)).toBe(1);
  });

  it("refuses to go below zero and records nothing", async () => {
    const id = await account(10);
    await expect(pay(id, "buy:too-dear", { sylph: -11 })).rejects.toThrow("Insufficient Sylph");
    expect(await read(id)).toMatchObject({ sylph: 10 });
    expect(await count("WorldReceipt", id)).toBe(0);
    const spent = await Promise.allSettled([pay(id, "buy:one", { sylph: -8 }), pay(id, "buy:two", { sylph: -8 })]);
    expect(spent.map((entry) => entry.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await read(id)).toMatchObject({ sylph: 2, currency: 2 });
  });

  it("levels up over two levels with the stipend, skill points and both ledgers", async () => {
    const id = await account(0);
    const need = (await pool.query("SELECT public.canonical_xp_for_next_level(1) + public.canonical_xp_for_next_level(2) AS xp")).rows[0].xp;
    const result = await pay(id, "chapter:1", { kind: "CHAPTER", sylph: 60, xp: need });
    expect(result).toMatchObject({ levelsGained: 2, stipend: 900, balance: 960, repeated: false });
    expect(await read(id)).toMatchObject({ sylph: 960, currency: 960, level: 3, statsLevel: 3, currentXP: 0, skillPoints: 4 });
    expect(await count("XpLedger", id)).toBe(1);
    expect(await count("SylphLedger", id)).toBe(2);
    expect(await pay(id, "chapter:1", { kind: "CHAPTER", sylph: 60, xp: need })).toMatchObject({ repeated: true, balance: 960 });
    expect(await read(id)).toMatchObject({ sylph: 960, level: 3 });
  });

  it("cannot be run by the client roles", async () => {
    const { rows } = await pool.query(
      `SELECT has_function_privilege(role, 'public.world_pay_atomic(int,text,text,text,int,int,int,int,int,int,int)', 'EXECUTE') AS allowed FROM unnest(ARRAY['anon', 'authenticated']) AS role`,
    );
    expect(rows.map((row) => row.allowed)).toEqual([false, false]);
  });
});
