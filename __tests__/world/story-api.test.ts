/** @vitest-environment node */
/** Buying, the story and jobs through their routes, on a small stateful stand-in for the database and its payment function. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { WorldDoc } from "@/lib/world/contracts";
import { defaultDoc } from "@/lib/world/doc";
import { itemOf } from "@/lib/world/market/catalog";
import { CHAPTERS } from "@/lib/world/story/chapters";
import { JOBS as JOB_LIST } from "@/lib/world/story/jobs";
import { SIDE_QUESTS } from "@/lib/world/story/sidequests";

type Row = Record<string, unknown>;

/** More than anything here costs. Every amount comes from the data files, so prices can change freely. */
const RICH = 1_000_000;
const price = (sku: string) => itemOf(sku)!.price;
const chapterOne = CHAPTERS[0].reward;
const mitten = SIDE_QUESTS.find((quest) => quest.id === "lost-mitten")!;
const lamp = JOB_LIST.find((job) => job.id === "lamplighter")!;

const mocks = vi.hoisted(() => ({ prisma: {} as Record<string, unknown>, getSession: vi.fn(), rateLimit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth-server", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));

import { PUT, GET } from "@/app/api/world/route";
import { POST as JOBS } from "@/app/api/world/jobs/route";
import { POST as MARKET } from "@/app/api/world/market/route";
import { POST as STORY } from "@/app/api/world/story/route";

const matches = (row: Row, where: Row = {}): boolean =>
  Object.entries(where).every(([key, want]) => {
    const have = row[key] as never;
    if (want === null) return have === null;
    if (typeof want === "object" && !(want instanceof Date)) {
      const rule = want as { gte?: never; lte?: never; not?: unknown };
      return (rule.gte === undefined || have >= rule.gte) && (rule.lte === undefined || have <= rule.lte) && (!("not" in rule) || have !== rule.not);
    }
    return have === want;
  });

let db: { user: Row; island: Row | null; receipt: Row[]; progress: Row[]; job: Row[]; quest: Row[]; session: Row[]; sylfQuest: Row[] };

function table(rows: () => Row[]) {
  const where = (args: { where?: Row } = {}) => {
    const flat = Object.entries(args.where ?? {}).reduce((all, [key, value]) => (key.includes("_") ? { ...all, ...(value as Row) } : { ...all, [key]: value }), {} as Row);
    return rows().filter((row) => matches(row, flat));
  };
  return {
    findMany: async (args?: { where?: Row }) => where(args).map((row) => ({ ...row })),
    findFirst: async (args?: { where?: Row; orderBy?: Row }) => (args?.orderBy ? where(args).at(-1) : where(args)[0]) ?? null,
    findUnique: async (args: { where: Row }) => where(args)[0] ?? null,
    count: async (args?: { where?: Row }) => where(args).length,
    create: async ({ data }: { data: Row }) => {
      const row = { id: `row${rows().length + 1}`, finishedAt: null, ...data };
      rows().push(row);
      return row;
    },
    update: async (args: { where: Row; data: Row }) => Object.assign(where(args)[0], args.data),
    upsert: async (args: { where: Row; create: Row; update: Row }) => (where(args)[0] ? Object.assign(where(args)[0], args.update) : rows().push({ ...args.create })),
  };
}

/** What world_pay_atomic does, as far as these tests need. The real one is tested on PostgreSQL. */
function pay(values: unknown[]) {
  const [userId, key, kind, sku, quantity, sylph, xp, earth, timber, stone, lumen] = values as [number, string, string, string, number, number, number, number, number, number, number];
  const old = db.receipt.find((row) => row.key === key);
  if (old) return { ...(old.result as Row), repeated: true };
  const balance = (db.user.sylph as number) + sylph;
  if (balance < 0) throw new Error("Raw query failed. Message: `Insufficient Sylph`");
  db.user.sylph = balance;
  const result = { sku, quantity, sylph, stipend: 0, xp, earth, timber, stone, lumen, levelsGained: 0, didRankUp: false, balance };
  db.receipt.push({ userId, key, kind, sku, quantity, earth, timber, stone, lumen, result });
  return { ...result, repeated: false };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ userId: 7 });
  mocks.rateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  db = {
    user: { name: "Ada", username: "ada", level: 1, hunterRank: "E", totalStudyMinutes: 0, sylph: RICH, currentXP: 0, xpToNextLevel: 182, timezone: "UTC" },
    island: null, receipt: [], progress: [], job: [], quest: [], session: [], sylfQuest: [],
  };
  Object.assign(mocks.prisma, {
    user: { findUniqueOrThrow: async () => ({ ...db.user }) },
    worldIsland: {
      findUnique: async () => (db.island ? structuredClone(db.island) : null),
      create: async ({ data }: { data: Row }) => (db.island = { id: "isl", revision: 1, ...data }),
      update: async ({ data }: { data: Row }) => (db.island = { ...db.island, ...data, revision: (db.island!.revision as number) + 1 }),
    },
    worldIslandVersion: { findFirst: async () => null, findMany: async () => [], create: async () => ({}) },
    worldReceipt: table(() => db.receipt),
    worldProgress: table(() => db.progress),
    worldJob: table(() => db.job),
    worldQuest: table(() => db.quest),
    studySession: table(() => db.session),
    quest: table(() => db.sylfQuest),
    inventoryItem: table(() => []),
    userInventory: table(() => []),
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => (strings.join("").includes("world_pay_atomic") ? [{ result: pay(values) }] : []),
    $transaction: async (work: (tx: unknown) => unknown) => work(mocks.prisma),
  });
});

async function post(route: typeof MARKET, body: unknown) {
  const response = await route(new NextRequest("http://localhost/api/world/x", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}
const buy = (sku: string, quantity = 1, requestId = "request-0001", extra: object = {}) => post(MARKET, { sku, quantity, requestId, ...extra });
const island = (over: Partial<WorldDoc>) => (db.island = { id: "isl", revision: 1, data: { ...defaultDoc("Home"), ...over } });
const save = async (over: Partial<WorldDoc>) => {
  const response = await PUT(new NextRequest("http://localhost/api/world", { method: "PUT", body: JSON.stringify({ doc: { ...defaultDoc("Home"), ...over }, revision: (db.island?.revision as number) ?? 0 }) }));
  return { status: response.status, body: await response.json() };
};
const studied = (minutes: number, startedAt = new Date()) => db.session.push({ userId: 7, startedAt, endedAt: new Date(), durationSeconds: minutes * 60 });
const ready = { guide: ["cross-home", "greet-pet"], promise: "A doctor." };
const later = () => new Date(Date.now() + 1000);

describe("market", () => {
  it("charges the server's price once for one request, whatever the browser says", async () => {
    const first = await buy("material:earth", 3, "request-0001", { price: 0, sylph: 9999 });
    expect(first.status).toBe(200);
    const cost = price("material:earth") * 3;
    expect(first.body.progress.sylph).toBe(RICH - cost);
    expect(first.body.allowance.earth).toBe(2600 + 360);
    expect((await buy("material:earth", 3)).body).toEqual(first.body);
    expect(db.user.sylph).toBe(RICH - cost);
    expect((await buy("material:earth", 4)).body.code).toBe("request-reused");
    expect((await buy("material:earth", 3, "request-0002")).body.progress.sylph).toBe(RICH - 2 * cost);
  });

  it("sells a thing once, and answers a retry as it did the first time", async () => {
    const first = await buy("pet:bell");
    expect(first.body.progress.owned).toEqual(["pet:bell"]);
    expect((await buy("pet:bell")).body).toEqual(first.body);
    expect((await buy("pet:bell", 1, "request-0002")).body.code).toBe("already-owned");
    expect(db.user.sylph).toBe(RICH - price("pet:bell"));
  });

  it("starts a bought side quest", async () => {
    const { body } = await buy("quest:lost-mitten");
    expect(body.progress.quests).toEqual([{ id: "lost-mitten", tasks: [{ id: "study", need: 60, have: 0 }], ready: false }]);
    expect(body.progress.owned).toEqual([]);
  });

  it("refuses what is unknown, too high or too dear, and takes nothing", async () => {
    expect((await buy("prop:golden-tree")).body.code).toBe("unknown-item");
    expect((await buy("wear:scarf-red")).body.code).toBe("unknown-item");
    expect((await buy("prop:sofa")).body.code).toBe("level");
    db.user.sylph = price("material:lumen") * 6 - 1;
    expect((await buy("material:lumen", 6)).body.code).toBe("not-enough-sylph");
    for (const quantity of [0, -1, 1.5, 51, "2"]) expect((await buy("material:earth", quantity as number)).status).toBe(400);
    expect((await buy("pet:bell", 2)).status).toBe(400);
    expect((await buy("pet:bell", 1, "no:colons!")).status).toBe(400);
    expect(db.user.sylph).toBe(price("material:lumen") * 6 - 1);
    expect(db.receipt).toEqual([]);
  });

  it("needs a session", async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const route of [MARKET, STORY, JOBS]) expect((await post(route, {})).status).toBe(401);
  });
});

describe("story", () => {
  const finish = (chapter: number) => post(STORY, { action: "finish", chapter });

  it("begins once", async () => {
    const first = await post(STORY, { action: "begin" });
    expect(first.body.progress).toMatchObject({ chapter: 1, ready: false });
    expect((await post(STORY, { action: "begin" })).body.progress.startedAt).toBe(first.body.progress.startedAt);
  });

  it("pays a chapter only when everything in it is done, in order, and once", async () => {
    expect((await finish(1)).body.code).toBe("not-ready");
    await post(STORY, { action: "begin" });
    island(ready);
    // Study from before the chapter began does not count, and neither does a session still running.
    studied(60, new Date(Date.now() - 3_600_000));
    db.session.push({ userId: 7, startedAt: later(), endedAt: null, durationSeconds: 6000 });
    const early = await finish(1);
    expect(early.body).toMatchObject({ code: "not-ready", missing: [{ id: "study", need: 25, have: 0 }] });
    expect((await finish(2)).body.code).toBe("wrong-chapter");

    studied(25, later());
    const paid = await finish(1);
    expect(paid.body.paid).toEqual({ xp: chapterOne.xp, sylph: chapterOne.sylph, bag: chapterOne.bag, items: chapterOne.items, levelsGained: 0, didRankUp: false });
    expect(paid.body.progress).toMatchObject({ chapter: 2, sylph: RICH + chapterOne.sylph, owned: chapterOne.items });
    expect((await finish(1)).body.paid).toEqual(paid.body.paid);
    expect(db.user.sylph).toBe(RICH + chapterOne.sylph);
    expect(db.receipt).toHaveLength(1);
  });

  it("holds a chapter back until the level is reached", async () => {
    db.progress.push({ userId: 7, chapter: 2, startedAt: new Date(Date.now() - 1000) });
    island({ guide: ["buy-material", "starter-cottage", "pet-bed"] });
    db.sylfQuest.push({ userId: 7, status: "COMPLETED", completedAt: new Date(), elapsedSeconds: 600 });
    expect((await finish(2)).body.code).toBe("level");
    db.user.level = 3;
    expect((await finish(2)).body.progress.chapter).toBe(3);
  });

  it("pays a side quest that was bought and done, once", async () => {
    const done = () => post(STORY, { action: "finish", quest: "lost-mitten" });
    expect((await done()).body.code).toBe("not-started");
    await buy("quest:lost-mitten");
    expect((await done()).body.code).toBe("not-ready");
    studied(60, later());
    const paid = await done();
    expect(paid.body.paid.items).toEqual(mitten.reward.items);
    const after = RICH - mitten.price + mitten.reward.sylph;
    expect(paid.body.progress).toMatchObject({ questsDone: ["lost-mitten"], quests: [], sylph: after });
    expect((await done()).body.paid).toEqual(paid.body.paid);
    expect(db.user.sylph).toBe(after);
  });
});

describe("jobs", () => {
  const act = (action: string, job = "lamplighter") => post(JOBS, { action, job });
  const threeDays = () => [1, 2, 3].forEach((day) => studied(10, new Date(Date.now() - day * 86_400_000)));
  /** Moves the job's window back, so that it is over. */
  const age = (days: number) => {
    for (const key of ["takenAt", "dueAt"]) db.job[0][key] = new Date((db.job[0][key] as Date).getTime() - days * 86_400_000);
  };

  it("takes one at a time for a deposit, and pays once", async () => {
    expect((await act("take")).body.progress).toMatchObject({ sylph: RICH - lamp.deposit, job: { id: "lamplighter", ready: false, late: false } });
    expect((await act("take")).body.progress.sylph).toBe(RICH - lamp.deposit);
    db.user.level = 3;
    expect((await act("take", "library-assistant")).body.code).toBe("job-active");
    expect((await act("finish")).body.code).toBe("not-ready");
    age(4);
    threeDays();
    const paid = await act("finish");
    const after = RICH + lamp.reward.sylph;
    expect(paid.body.paid).toMatchObject({ sylph: lamp.deposit + lamp.reward.sylph, xp: lamp.reward.xp });
    expect(paid.body.progress).toMatchObject({ sylph: after, job: null, jobsDone: 1 });
    expect((await act("finish")).body.paid).toEqual(paid.body.paid);
    expect(db.user.sylph).toBe(after);
    // Taking it again is a new job with its own deposit.
    expect((await act("take")).body.progress.sylph).toBe(after - lamp.deposit);
    expect(db.job).toHaveLength(2);
  });

  it("pays late for work done in time, and marks the rest missed", async () => {
    await act("take");
    age(10);
    [6, 7, 8].forEach((day) => studied(10, new Date(Date.now() - day * 86_400_000)));
    expect((await act("finish")).body.paid.sylph).toBe(lamp.deposit + lamp.reward.sylph);

    await act("take");
    db.job[1].takenAt = new Date(Date.now() - 20 * 86_400_000);
    db.job[1].dueAt = new Date(Date.now() - 15 * 86_400_000);
    // These days are after the deadline, so they do not count for it.
    db.session.length = 0;
    threeDays();
    expect((await act("finish")).body.code).toBe("missed");
    expect(db.job[1].status).toBe("MISSED");
    expect((await GET(new NextRequest("http://localhost/api/world"))).status).toBe(200);
  });

  it("loses the deposit on leaving, and refuses what was never taken", async () => {
    expect((await act("finish")).body.code).toBe("not-taken");
    await act("take");
    expect((await act("leave")).body.progress).toMatchObject({ sylph: RICH - lamp.deposit, job: null });
    expect((await act("leave")).status).toBe(200);
    expect((await act("take", "nothing")).body.code).toBe("unknown-item");
    db.user.sylph = lamp.deposit - 1;
    expect((await act("take")).body.code).toBe("not-enough-sylph");
  });
});

describe("ownership on save", () => {
  const prop = (kind: "sofa" | "bench", id = "p1") => ({ id, kind, x: -80, y: 0, z: 0, rot: 0 as const });
  const project = (blueprint: string) => ({ id: "j1", blueprint, cx: 10, cy: 70, cz: 10, rot: 0 as const, done: [] });
  const wear = { head: "wear:hat-wool", neck: null, back: null, glider: null, trail: null };

  it("refuses what is not owned", async () => {
    for (const [over, items] of [
      [{ props: [prop("sofa")] }, ["prop:sofa"]],
      [{ projects: [project("forest-shrine")] }, ["design:forest-shrine"]],
      [{ wear }, ["wear:hat-wool"]],
    ] as const) {
      expect(await save(over as Partial<WorldDoc>)).toMatchObject({ status: 422, body: { code: "not-owned", items } });
    }
    expect(db.island).toBeNull();
  });

  it("lets what is free, bought or already saved stay", async () => {
    expect((await save({ props: [prop("bench")], projects: [project("cozy-cottage")] })).status).toBe(200);
    await buy("wear:hat-wool");
    expect((await save({ wear })).status).toBe(200);
    db.receipt.length = 0;
    island({ wear, props: [prop("sofa")], projects: [project("forest-shrine")] });
    expect((await save({ wear, props: [{ ...prop("sofa"), x: -79 }], projects: [project("forest-shrine")] })).status).toBe(200);
    expect((await save({ wear, props: [prop("sofa"), prop("sofa", "p2")] })).body.items).toEqual(["prop:sofa"]);
  });

  it("refuses a pet thing that was not bought, and lets a saved one stay", async () => {
    const pet = { ...defaultDoc("Home").pet, wear: ["pet:bell"] };
    expect(await save({ pet })).toMatchObject({ status: 422, body: { code: "not-owned", items: ["pet:bell"] } });
    await buy("pet:bell");
    expect((await save({ pet })).status).toBe(200);
    db.receipt.length = 0;
    expect((await save({ pet: { ...pet, mode: "follow" } })).status).toBe(200);
  });

  it("never loses a deed", async () => {
    island({ guide: ["glide"] });
    await save({ guide: ["cross-home"] });
    expect((db.island!.data as WorldDoc).guide).toEqual(["glide", "cross-home"]);
  });
});
