/**
 * Who may use whose World channel: the SQL function and the policies on realtime.messages. A plain PostgreSQL has no
 * Realtime, so this makes the two things the migration looks for and then runs the migration again.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser, db, request, tokenFor, type TestUser } from "./support";
import { GET } from "@/app/api/world/company/route";

const pool = db();
const migration = readFileSync(join(process.cwd(), "prisma/migrations/20261231120000_sylf_world_company/migration.sql"), "utf8");
let me: TestUser, asked: TestUser, asking: TestUser, stranger: TestUser, blocked: TestUser, blocker: TestUser, hidden: TestUser, bare: TestUser;

const befriend = (from: TestUser, to: TestUser) => pool.query('INSERT INTO "Friendship" ("userId", "friendId") VALUES ($1, $2)', [from.id, to.id]);
const block = (from: TestUser, to: TestUser) => pool.query('INSERT INTO "BlockedUser" ("userId", "blockedId") VALUES ($1, $2)', [from.id, to.id]);

beforeAll(async () => {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS realtime;
    CREATE TABLE IF NOT EXISTS realtime.messages (id BIGSERIAL PRIMARY KEY, topic TEXT, extension TEXT);
    CREATE OR REPLACE FUNCTION realtime.topic() RETURNS TEXT LANGUAGE sql STABLE AS $f$ SELECT NULLIF(current_setting('realtime.topic', true), '') $f$;
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA realtime TO authenticated;
    GRANT SELECT, INSERT ON realtime.messages TO authenticated;
    GRANT USAGE ON SEQUENCE realtime.messages_id_seq TO authenticated;
    -- A careless policy for some other feature, which must not open World's channels.
    DROP POLICY IF EXISTS "test_everyone" ON realtime.messages;
    CREATE POLICY "test_everyone" ON realtime.messages FOR ALL TO authenticated USING (true) WITH CHECK (true);
  `);
  await pool.query(migration);
  await pool.query(migration); // safe to run again

  // One at a time: the in-memory PostgreSQL some runs use has a single connection.
  [me, asked, asking, stranger, blocked, blocker, hidden, bare] = [await createUser(pool), await createUser(pool), await createUser(pool), await createUser(pool), await createUser(pool), await createUser(pool), await createUser(pool), await createUser(pool)];
  await befriend(me, asked);
  await befriend(asking, me);
  for (const other of [blocked, blocker, hidden, bare]) await befriend(me, other);
  await block(me, blocked);
  await block(blocker, me);
  await pool.query(`UPDATE "UserPrivacy" SET "showOnlineStatus" = 'PRIVATE' WHERE "userId" = $1`, [hidden.id]);
  await pool.query('DELETE FROM "UserPrivacy" WHERE "userId" = $1', [bare.id]);
});
afterAll(async () => {
  await pool.query('DROP POLICY IF EXISTS "test_everyone" ON realtime.messages');
  await pool.end();
});

/** As Realtime asks: the role, the token's claims and the topic are settings of the transaction. */
async function asUser<T>(sub: string, topic: string, work: (query: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)", [JSON.stringify({ sub }), topic]);
    await client.query("SET LOCAL ROLE authenticated");
    return await work((sql, values) => client.query(sql, values));
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}
const canRead = (viewer: TestUser | string, topic: string) =>
  asUser(typeof viewer === "string" ? viewer : String(viewer.id), topic, async (query) => (await query("SELECT public.can_read_world_topic($1) AS ok", [topic])).rows[0].ok);
const channel = (user: TestUser) => `world:${user.id}`;
const send = (sender: TestUser, topic: string, extension = "broadcast") =>
  asUser(String(sender.id), topic, async (query) => {
    // Written into the statement, not bound: some runs' in-memory server loses its place after a bound statement fails.
    await query(`INSERT INTO realtime.messages (topic, extension) VALUES ('${topic}', '${extension}')`);
    return true;
  });
/** Rows of the topic that the policies let this person see. The row is put there by the owner of the table. */
async function sees(viewer: TestUser, topic: string) {
  await pool.query("INSERT INTO realtime.messages (topic, extension) VALUES ($1, 'presence')", [topic]);
  return asUser(String(viewer.id), topic, async (query) => (await query("SELECT 1 FROM realtime.messages WHERE topic = $1", [topic])).rows.length > 0);
}

describe("reading a channel", () => {
  it("is for the owner and friends, whichever of them asked", async () => {
    expect(await canRead(me, channel(me))).toBe(true);
    expect(await canRead(me, channel(asked))).toBe(true);
    expect(await canRead(me, channel(asking))).toBe(true);
    expect(await canRead(asked, channel(me))).toBe(true);
    expect(await canRead(me, channel(bare))).toBe(true);
    expect(await sees(asked, channel(me))).toBe(true);
  });

  it("is not for strangers, either side of a block, or a friend who is private", async () => {
    expect(await canRead(stranger, channel(me))).toBe(false);
    expect(await canRead(me, channel(blocked))).toBe(false);
    expect(await canRead(blocked, channel(me))).toBe(false);
    expect(await canRead(me, channel(blocker))).toBe(false);
    expect(await canRead(blocker, channel(me))).toBe(false);
    expect(await canRead(me, channel(hidden))).toBe(false);
    expect(await canRead(hidden, channel(me))).toBe(true);
    expect(await canRead(hidden, channel(hidden))).toBe(true);
    expect(await sees(stranger, channel(me))).toBe(false);
  });

  it("cannot be asked without signing in", async () => {
    const { rows } = await pool.query("SELECT has_function_privilege('anon', 'public.can_read_world_topic(text)', 'execute') AS ok");
    expect(rows[0].ok).toBe(false);
  });

  it("refuses malformed topics and claims", async () => {
    for (const topic of ["", "world:", "world:abc", `world:0${me.id}`, `world:${me.id}x`, "world:1234567890", `World:${me.id}`]) expect(await canRead(me, topic)).toBe(false);
    for (const sub of ["", "abc", "1234567890123", "-1"]) expect(await canRead(sub, channel(me))).toBe(false);
  });
});

describe("sending on a channel", () => {
  it("is for its owner only, to broadcast and to be present", async () => {
    expect(await send(me, channel(me))).toBe(true);
    expect(await send(me, channel(me), "presence")).toBe(true);
    await expect(send(asked, channel(me))).rejects.toThrow(/row-level security/);
    await expect(send(asked, channel(me), "presence")).rejects.toThrow(/row-level security/);
    await expect(send(stranger, channel(me))).rejects.toThrow(/row-level security/);
  });

  it("leaves every other channel as it was", async () => {
    expect(await send(stranger, "presence:global", "presence")).toBe(true);
    expect(await sees(stranger, "presence:global")).toBe(true);
  });
});

describe("the list and the policy agree", () => {
  it("lists accepted, unblocked friends", async () => {
    const response = await GET(request("/api/world/company", { token: await tokenFor(me) }));
    const body = await response.json();
    expect(body.friends.map((friend: { id: number }) => friend.id).sort()).toEqual([asked.id, asking.id, hidden.id, bare.id].sort());
    expect(body.me).toEqual({ id: me.id, share: { online: true, session: true } });
  });
});
