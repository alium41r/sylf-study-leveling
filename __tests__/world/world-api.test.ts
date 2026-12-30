/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { B } from "@/lib/world/blocks";
import type { WorldDoc } from "@/lib/world/contracts";
import { defaultDoc } from "@/lib/world/doc";
import { ECHOES } from "@/lib/world/gen/echoes";
import { encodeDiff } from "@/lib/world/voxel/codec";

const mocks = vi.hoisted(() => {
  const prisma = {
    user: { findUniqueOrThrow: vi.fn() },
    worldIsland: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    worldIslandVersion: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    worldReceipt: { findMany: vi.fn() },
    worldProgress: { findUnique: vi.fn() },
    worldJob: { findFirst: vi.fn(), count: vi.fn() },
    worldQuest: { findMany: vi.fn() },
    inventoryItem: { findMany: vi.fn() },
    userInventory: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  return { prisma, getSession: vi.fn(), rateLimit: vi.fn() };
});
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth-server", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));

import { GET, PUT } from "@/app/api/world/route";
import { GET as HISTORY, POST as RESTORE } from "@/app/api/world/history/route";

const db = mocks.prisma;
const base = new Uint8Array(400_000);
/** A document with `count` placed stone cells, well away from the arrival anchor. */
const built = (count: number, over: Partial<WorldDoc> = {}): WorldDoc => {
  const data = base.slice();
  data.fill(B.stone, 0, count);
  return { ...defaultDoc("Home"), edits: encodeDiff(base, data), ...over };
};
const row = (data: WorldDoc, revision = 3) => ({ id: "isl", revision, data: structuredClone(data) });
const request = (method: string, body?: unknown, path = "/api/world") =>
  new NextRequest(`http://localhost${path}`, { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const save = async (doc: unknown, revision: number) => {
  const response = await PUT(request("PUT", { doc, revision }));
  return { status: response.status, body: await response.json() };
};
const missingTable = Object.assign(new Error("no table"), { code: "P2021" });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ userId: 7 });
  mocks.rateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  db.user.findUniqueOrThrow.mockResolvedValue({ name: null, username: "scholar", level: 1, hunterRank: "E", totalStudyMinutes: 0 });
  db.worldIsland.findUnique.mockResolvedValue(null);
  db.worldIsland.create.mockResolvedValue({ revision: 1 });
  db.worldIsland.update.mockResolvedValue({ revision: 4 });
  db.worldIslandVersion.findFirst.mockResolvedValue(null);
  db.worldIslandVersion.findMany.mockResolvedValue([]);
  db.worldReceipt.findMany.mockResolvedValue([]);
  db.worldQuest.findMany.mockResolvedValue([]);
  db.inventoryItem.findMany.mockResolvedValue([]);
  db.userInventory.findMany.mockResolvedValue([]);
  db.worldJob.count.mockResolvedValue(0);
});

describe("/api/world", () => {
  it("needs a session on every route", async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const response of [await GET(request("GET")), await PUT(request("PUT", {})), await HISTORY(request("GET")), await RESTORE(request("POST", {}))]) expect(response.status).toBe(401);
    expect(db.worldIsland.findUnique).not.toHaveBeenCalled();
  });

  it("loads a new player with no island, privately", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ doc: null, revision: 0, player: { name: "scholar", rank: "E", level: 1, studyMinutes: 0 } });
    expect(db.worldIsland.findUnique.mock.calls[0][0].where).toEqual({ userId: 7 });
  });

  it("answers 503 with the player while the tables do not exist", async () => {
    db.worldIsland.findUnique.mockRejectedValue(missingTable);
    const load = await GET(request("GET"));
    expect(load.status).toBe(503);
    expect(await load.json()).toMatchObject({ code: "world-unavailable", player: { name: "scholar" } });
    expect((await save(built(8), 0)).status).toBe(503);
  });

  it("hides internal errors and never treats an unreadable row as empty", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.worldIsland.findUnique.mockResolvedValue({ id: "isl", revision: 2, data: { v: 9 } });
    const response = await GET(request("GET"));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal Server Error" });
    expect((await save(built(8), 2)).status).toBe(500);
    expect(db.worldIsland.update).not.toHaveBeenCalled();
  });

  it("creates the first save after locking the owner", async () => {
    const { status, body } = await save(built(8), 0);
    expect([status, body]).toEqual([200, { revision: 1 }]);
    expect(db.$queryRaw).toHaveBeenCalled();
    expect(db.worldIsland.create.mock.calls[0][0].data).toMatchObject({ userId: 7, generator: 1 });
    expect(db.worldIslandVersion.create).not.toHaveBeenCalled();
  });

  it("answers an identical retry with the same revision and writes nothing", async () => {
    db.worldIsland.findUnique.mockResolvedValue(row(built(8), 3));
    expect((await save(built(8), 2)).body).toEqual({ revision: 3 });
    expect(db.worldIsland.update).not.toHaveBeenCalled();
  });

  it("refuses a stale revision and returns the current island", async () => {
    db.worldIsland.findUnique.mockResolvedValue(row(built(8), 3));
    const { status, body } = await save(built(16), 2);
    expect(status).toBe(409);
    expect(body).toMatchObject({ code: "revision-conflict", revision: 3, doc: built(8) });
  });

  it("refuses more than can be afforded, but lets an over built island shrink", async () => {
    const huge = 1300 * 8;
    const first = await save(built(huge), 0);
    expect(first.status).toBe(422);
    expect(first.body).toMatchObject({ code: "over-budget", missing: { stone: 100 } });
    db.worldIsland.findUnique.mockResolvedValue(row(built(huge)));
    expect((await save(built(huge - 800), 3)).status).toBe(200);
    expect((await save(built(huge + 8), 3)).status).toBe(422);
  });

  it("never loses an echo", async () => {
    const [a, b] = ECHOES;
    db.worldIsland.findUnique.mockResolvedValue(row(built(8, { echoes: [a.id] })));
    await save(built(8, { echoes: [b.id] }), 3);
    expect(db.worldIsland.update.mock.calls[0][0].data.data.echoes).toEqual([a.id, b.id]);
  });

  it("keeps one automatic copy per 20 minutes, and one before a big removal", async () => {
    db.worldIsland.findUnique.mockResolvedValue(row(built(800)));
    await save(built(808), 3);
    expect(db.worldIslandVersion.create.mock.calls[0][0].data).toMatchObject({ reason: "auto", revision: 3 });

    db.worldIslandVersion.create.mockClear();
    db.worldIslandVersion.findFirst.mockResolvedValue({ createdAt: new Date() });
    await save(built(760), 3);
    expect(db.worldIslandVersion.create).not.toHaveBeenCalled();
    await save(built(600), 3);
    expect(db.worldIslandVersion.create.mock.calls[0][0].data.reason).toBe("before-removal");
  });

  it("keeps the newest twelve copies", async () => {
    db.worldIsland.findUnique.mockResolvedValue(row(built(8)));
    db.worldIslandVersion.findMany.mockResolvedValue([{ id: "old" }]);
    await save(built(16), 3);
    expect(db.worldIslandVersion.findMany.mock.calls[0][0]).toMatchObject({ orderBy: { createdAt: "desc" }, skip: 12 });
    expect(db.worldIslandVersion.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["old"] } } });
  });

  it("rejects bad input before touching the database", async () => {
    expect((await PUT(request("PUT", "{nope"))).status).toBe(400);
    expect((await save(built(8), -1)).status).toBe(400);
    expect((await save({ v: 2 }, 0)).status).toBe(400);
    expect((await save(built(8, { edits: "!!" }), 0)).body.problems).toHaveLength(1);
    expect((await PUT(request("PUT", "x".repeat(1_600_000)))).status).toBe(413);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("limits how often a person can save", async () => {
    mocks.rateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 9 });
    const response = await PUT(request("PUT", { doc: built(8), revision: 0 }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("9");
    expect(mocks.rateLimit.mock.calls[0][0]).toBe("world-save:7");
  });
});

describe("/api/world/history", () => {
  const restore = async (body: unknown) => {
    const response = await RESTORE(request("POST", body, "/api/world/history"));
    return { status: response.status, body: await response.json() };
  };

  it("lists copies without their contents, for the owner only", async () => {
    db.worldIslandVersion.findMany.mockResolvedValue([{ id: "v1", revision: 2, reason: "auto", createdAt: new Date("2026-12-01T00:00:00Z") }]);
    const response = await HISTORY(request("GET"));
    expect(await response.json()).toEqual({ versions: [{ id: "v1", revision: 2, reason: "auto", createdAt: "2026-12-01T00:00:00.000Z" }] });
    expect(db.worldIslandVersion.findMany.mock.calls[0][0].where).toEqual({ island: { userId: 7 } });
    expect(db.worldIslandVersion.findMany.mock.calls[0][0].select).not.toHaveProperty("data");
  });

  it("restores a bigger island they once had, keeping the current one and today's name", async () => {
    db.worldIsland.findUnique.mockResolvedValue(row(built(8, { name: "Today" })));
    db.worldIslandVersion.findFirst.mockResolvedValue({ data: built(20_000, { name: "Before" }) });
    const { status, body } = await restore({ id: "v1", revision: 3 });
    expect(status).toBe(200);
    expect(body).toMatchObject({ revision: 4, doc: { name: "Today", edits: built(20_000).edits } });
    expect(db.worldIslandVersion.create.mock.calls[0][0].data.reason).toBe("before-restore");
    expect(db.worldIslandVersion.findFirst.mock.calls[0][0].where).toEqual({ id: "v1", islandId: "isl" });
  });

  it("refuses a stale revision or a copy that is not theirs", async () => {
    db.worldIsland.findUnique.mockResolvedValue(row(built(8)));
    expect((await restore({ id: "other", revision: 3 })).status).toBe(404);
    db.worldIslandVersion.findFirst.mockResolvedValue({ data: built(16) });
    expect((await restore({ id: "v1", revision: 1 })).status).toBe(409);
    expect((await restore({ revision: 3 })).status).toBe(400);
    expect(db.worldIsland.update).not.toHaveBeenCalled();
  });
});
