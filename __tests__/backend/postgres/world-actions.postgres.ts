/**
 * The World's routes with real rows: signing in, buying, a chapter paid from a settled study session, jobs, ownership on
 * save and reset-progress. On PGlite only one transaction runs at a time, so the "at once" cases here show that a second
 * request gets the right answer, not that the locks hold under contention: that needs a full PostgreSQL server.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { createUser, db, request, tokenFor } from "./support";
import { GET as load, PUT as put } from "@/app/api/world/route";
import { POST as market } from "@/app/api/world/market/route";
import { POST as story } from "@/app/api/world/story/route";
import { POST as jobs } from "@/app/api/world/jobs/route";
import { PATCH as settle, POST as start } from "@/app/api/sessions/route";
import { POST as resetProgress } from "@/app/api/user/reset-progress/route";
import { GET as achievements } from "@/app/api/achievements/route";
import { defaultDoc } from "@/lib/world/doc";
import { itemOf } from "@/lib/world/market/catalog";
import { CHAPTERS } from "@/lib/world/story/chapters";
import { JOBS } from "@/lib/world/story/jobs";
import type { WorldDoc } from "@/lib/world/contracts";

const pool = db();
const price = (sku: string) => itemOf(sku)!.price;
const lamp = JOBS.find((job) => job.id === "lamplighter")!;
const START = 100_000;
const PASSWORD = "reset-me-please";

let id: number;
let token: string;
let requests = 0;
const requestId = () => `pg-request-${String(++requests).padStart(4, "0")}`;

beforeAll(async () => {
  // The timer's SQL stamps sessions with NOW() into columns that hold UTC, as the live server's clock is. PGlite takes this machine's zone.
  await pool.query("SET TIME ZONE 'UTC'");
  const user = await createUser(pool, { sylph: START, password: await bcrypt.hash(PASSWORD, 4), verificationStatus: "UNVERIFIED" });
  id = user.id;
  token = await tokenFor(user);
});
afterAll(() => pool.end());

type Route = (req: ReturnType<typeof request>) => Promise<Response>;
async function call(route: Route, path: string, method = "GET", body?: unknown) {
  const response = await route(request(path, { token, method, body }));
  return { status: response.status, body: await response.json() };
}
const buy = (sku: string, key = requestId()) => call(market, "/api/world/market", "POST", { sku, quantity: 1, requestId: key });
const job = (action: string) => call(jobs, "/api/world/jobs", "POST", { action, job: lamp.id });
const finishOne = () => call(story, "/api/world/story", "POST", { action: "finish", chapter: 1 });
const world = () => call(load, "/api/world");
let revision = 0;
async function save(over: Partial<WorldDoc>) {
  const answer = await call(put, "/api/world", "PUT", { doc: { ...defaultDoc("Home"), ...over }, revision });
  if (answer.status === 200) revision = answer.body.revision;
  return answer;
}
const one = async (sql: string, values: unknown[] = [id]) => (await pool.query(sql, values)).rows[0];
const balances = () => one(`SELECT u.sylph, s.currency FROM "User" u JOIN "UserStats" s ON s."userId" = u.id WHERE u.id = $1`);
const receipts = async (kind: string) => Number((await one(`SELECT count(*) FROM "WorldReceipt" WHERE "userId" = $1 AND kind = $2`, [id, kind])).count);
const items = async () => {
  const { body } = await call(achievements, "/api/achievements");
  return body.achievements.find((entry: { id: string }) => entry.id === "exploration_inventory").currentProgress;
};

describe("the World on real rows", () => {
  it("loads a new player and begins the story", async () => {
    const first = await world();
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ doc: null, revision: 0, progress: { chapter: 1, startedAt: null, sylph: START, owned: [] } });
    expect((await call(story, "/api/world/story", "POST", { action: "begin" })).body.progress.startedAt).toBeTruthy();
    expect(await items()).toBe(0);
  });

  it("buys a material and a design", async () => {
    const material = await buy("material:earth");
    expect(material.status).toBe(200);
    expect(material.body.progress.sylph).toBe(START - price("material:earth"));
    expect(await items()).toBe(0);
    const design = await buy("design:arched-bridge");
    // Level 4 opens it, and a new player is level 1.
    expect(design.body.code).toBe("level");
    await pool.query(`UPDATE "User" SET level = 4 WHERE id = $1`, [id]);
    const bought = await buy("design:arched-bridge");
    expect(bought.body.progress.owned).toEqual(["design:arched-bridge"]);
    expect(await items()).toBe(1);
    const after = START - price("material:earth") - price("design:arched-bridge");
    expect(await balances()).toEqual({ sylph: after, currency: after });
  });

  it("charges once for two identical requests at once", async () => {
    const before = (await balances()).sylph;
    const same = requestId();
    const [a, b] = await Promise.all([buy("pet:bell", same), buy("pet:bell", same)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await balances()).sylph).toBe(before - price("pet:bell"));
    const again = requestId();
    await Promise.all([buy("material:timber", again), buy("material:timber", again)]);
    expect((await balances()).sylph).toBe(before - price("pet:bell") - price("material:timber"));
    expect(await receipts("PURCHASE")).toBe(4);
  });

  it("sells only one of two things when there is money for one", async () => {
    const held = (await balances()).sylph;
    await pool.query(`UPDATE "User" SET sylph = $2 WHERE id = $1`, [id, price("material:stone")]);
    const answers = await Promise.all([buy("material:stone"), buy("material:stone")]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(answers.find((answer) => answer.status === 409)!.body.code).toBe("not-enough-sylph");
    expect(await balances()).toEqual({ sylph: 0, currency: 0 });
    await pool.query(`UPDATE "User" SET sylph = $2 WHERE id = $1`, [id, held]);
  });

  it("refuses an unowned object and saves a bought one", async () => {
    const sofa = { id: "p1", kind: "sofa" as const, x: -80, y: 0, z: 0, rot: 0 as const };
    expect((await save({ props: [sofa] })).body).toMatchObject({ code: "not-owned", items: ["prop:sofa"] });
    await pool.query(`UPDATE "User" SET level = 6 WHERE id = $1`, [id]);
    await buy("prop:sofa");
    const saved = await save({ props: [sofa], promise: "A doctor.", guide: ["cross-home", "greet-pet"], pet: { ...defaultDoc("a").pet, wear: ["pet:bell"] } });
    expect(saved.status).toBe(200);
    expect((await world()).body).toMatchObject({ revision: 1, doc: { props: [sofa], pet: { wear: ["pet:bell"] } } });
  });

  it("pays chapter 1 once, from a session the timer settled", async () => {
    expect((await finishOne()).body).toMatchObject({ code: "not-ready", missing: [{ id: "study", have: 0 }] });
    // A session can only be credited for time that has passed, so both it and the chapter are moved half an hour back.
    await pool.query(`UPDATE "WorldProgress" SET "startedAt" = "startedAt" - interval '1 hour' WHERE "userId" = $1`, [id]);
    // The timer's SQL trusts the role "postgres". PGlite's role has another name, so it is told whose session this is.
    await pool.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [String(id)]);
    const session = await call(start, "/api/sessions", "POST", {});
    expect(session.status).toBe(201);
    await pool.query(`UPDATE "StudySession" SET "startedAt" = "startedAt" - interval '30 minutes' WHERE id = $1`, [session.body.id]);
    expect((await call(settle, "/api/sessions", "PATCH", { id: session.body.id, durationMinutes: 26, durationSeconds: 1560, final: true })).status).toBe(200);
    expect((await world()).body.progress).toMatchObject({ ready: true });

    const before = (await balances()).sylph;
    const [a, b] = await Promise.all([finishOne(), finishOne()]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.paid).toEqual(b.body.paid);
    expect(a.body.progress).toMatchObject({ chapter: 2 });
    expect(a.body.progress.owned).toContain("prop:pet-bed");
    expect(await receipts("CHAPTER")).toBe(1);
    // The reward, plus the stipend for any level it brought.
    expect(a.body.paid.sylph).toBeGreaterThanOrEqual(CHAPTERS[0].reward.sylph);
    expect(await balances()).toEqual({ sylph: before + a.body.paid.sylph, currency: before + a.body.paid.sylph });
  });

  it("takes a job, pays it once, and misses the next", async () => {
    const before = (await balances()).sylph;
    expect((await job("take")).body.progress.job).toMatchObject({ id: lamp.id, ready: false });
    expect((await balances()).sylph).toBe(before - lamp.deposit);
    // Three days of study inside a window that opened four days ago.
    await pool.query(`UPDATE "WorldJob" SET "takenAt" = "takenAt" - interval '4 days', "dueAt" = "dueAt" - interval '4 days' WHERE "userId" = $1`, [id]);
    await pool.query(
      `INSERT INTO "StudySession" ("userId", "startedAt", "endedAt", "durationMinutes", "durationSeconds")
       SELECT $1, (now() AT TIME ZONE 'utc') - (d || ' days')::interval, (now() AT TIME ZONE 'utc') - (d || ' days')::interval + interval '15 minutes', 15, 900 FROM generate_series(1, 3) d`,
      [id],
    );
    const paid = await job("finish");
    expect(paid.status).toBe(200);
    expect((await job("finish")).body.paid).toEqual(paid.body.paid);
    expect((await balances()).sylph).toBe(before - lamp.deposit + paid.body.paid.sylph);
    expect(await receipts("JOB")).toBe(1);

    await job("take");
    await pool.query(`UPDATE "WorldJob" SET "takenAt" = "takenAt" - interval '1 day', "dueAt" = (now() AT TIME ZONE 'utc') - interval '1 hour' WHERE "userId" = $1 AND status = 'ACTIVE'`, [id]);
    const held = (await balances()).sylph;
    expect((await job("finish")).body.code).toBe("missed");
    expect((await one(`SELECT status FROM "WorldJob" WHERE "userId" = $1 ORDER BY "takenAt" DESC LIMIT 1`)).status).toBe("MISSED");
    expect((await balances()).sylph).toBe(held);
  });

  it("starts the story again on reset-progress and keeps what was bought", async () => {
    const held = (await balances()).sylph;
    const reset = await call(resetProgress, "/api/user/reset-progress", "POST", { password: PASSWORD });
    expect(reset.status).toBe(200);
    expect(await receipts("CHAPTER")).toBe(0);
    // Resetting signs the browser in again.
    token = await tokenFor({ ...(await one(`SELECT id, email, username, "tokenVersion" FROM "User" WHERE id = $1`)) });
    const { body } = await world();
    expect(body.progress).toMatchObject({ chapter: 1, startedAt: null, sylph: held });
    expect(body.progress.owned.sort()).toEqual(["design:arched-bridge", "pet:bell", "prop:sofa"]);
  });
});
