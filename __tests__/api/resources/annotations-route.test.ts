import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/resources/annotations/route";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { encodeUpdate, seededPageDoc } from "@/lib/resources/annotation-keys";

const tx = {
  resourceAnnotation: { aggregate: vi.fn(), groupBy: vi.fn(), createMany: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn(), create: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({
  prisma: { resourceAnnotation: { findMany: vi.fn() }, resourceWorksheet: { count: vi.fn() }, user: { findUnique: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock("@/lib/auth-server", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) }));

const KEY = `pdf:${"b".repeat(64)}`;
const update = () => { const doc = seededPageDoc(); doc.getMap("pdf").set("touch", 1); return Y.encodeStateAsUpdate(doc); };
const get = (key: string) => new NextRequest(`http://localhost/api/resources/annotations?key=${encodeURIComponent(key)}`);
const post = (body: Record<string, unknown>) => new NextRequest("http://localhost/api/resources/annotations", { method: "POST", body: JSON.stringify({ owner: "7", ...body }), headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ENABLE_RESOURCES", "true");
  vi.mocked(getSession).mockResolvedValue({ userId: 7 } as never);
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ isAdmin: false, resourcesAccess: "APPROVED" } as never);
  tx.resourceAnnotation.aggregate.mockResolvedValue({ _sum: { bytes: 0 } });
  vi.mocked(prisma.$transaction).mockImplementation(((fn: (t: typeof tx) => unknown) => fn(tx)) as never);
  tx.resourceAnnotation.groupBy.mockResolvedValue([]);
});

describe("/api/resources/annotations", () => {
  it("refuses anyone not signed in", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    expect((await GET(get(KEY))).status).toBe(401);
    expect((await POST(post({ key: KEY, updates: [] }))).status).toBe(401);
    expect(prisma.resourceAnnotation.findMany).not.toHaveBeenCalled();
  });

  it("reads only the signed-in student's ink, merged per page", async () => {
    const a = update(), b = update();
    vi.mocked(prisma.resourceAnnotation.findMany).mockResolvedValue([{ page: 0, update: Buffer.from(a) }, { page: 0, update: Buffer.from(b) }, { page: 3, update: Buffer.from(a) }] as never);
    const response = await GET(get(KEY));
    expect(response.status).toBe(200);
    expect(vi.mocked(prisma.resourceAnnotation.findMany).mock.calls[0][0]?.where).toEqual({ userId: 7, documentKey: KEY });
    const body = await response.json();
    expect(body.owner).toBe("7");
    expect(body.pages.map((p: { page: number }) => p.page)).toEqual([0, 3]);
  });

  it("hides itself from a signed-in student who is not approved", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ isAdmin: false, resourcesAccess: "PENDING" } as never);
    expect((await GET(get(KEY))).status).toBe(404);
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(404);
    expect(prisma.resourceAnnotation.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("refuses ink past the account's limit", async () => {
    tx.resourceAnnotation.aggregate.mockResolvedValue({ _sum: { bytes: 256 * 1024 * 1024 } });
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(413);
    expect(tx.resourceAnnotation.createMany).not.toHaveBeenCalled();
  });

  it("refuses an oversized body whatever its declared length", async () => {
    const big = "x".repeat(1_600_000);
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: big }] }))).status).toBe(413);
  });

  it("refuses an unknown document key", async () => {
    expect((await GET(get("note:1"))).status).toBe(400);
    expect((await POST(post({ key: "../other", updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(400);
  });

  it("keeps worksheet ink only on the student's own worksheets", async () => {
    const sheet = "worksheet:0b8f9a52-3c41-4d7e-9a0b-6f2e1c3d4b5a";
    vi.mocked(prisma.resourceWorksheet.count).mockResolvedValue(0);
    expect((await GET(get(sheet))).status).toBe(400);
    expect((await POST(post({ key: sheet, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(400);
    expect(vi.mocked(prisma.resourceWorksheet.count).mock.calls[0][0]?.where).toEqual({ id: "0b8f9a52-3c41-4d7e-9a0b-6f2e1c3d4b5a", userId: 7 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    vi.mocked(prisma.resourceWorksheet.count).mockResolvedValue(1);
    vi.mocked(prisma.resourceAnnotation.findMany).mockResolvedValue([] as never);
    expect((await GET(get(sheet))).status).toBe(200);
    expect((await POST(post({ key: sheet, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(200);
  });

  it("saves under the session's student, whatever the body says", async () => {
    const response = await POST(post({ key: KEY, userId: 99, updates: [{ page: 2, update: encodeUpdate(update()) }] }));
    expect(response.status).toBe(200);
    const rows = tx.resourceAnnotation.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: 7, documentKey: KEY, page: 2 });
  });

  it("refuses damaged updates and impossible pages without writing", async () => {
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: encodeUpdate(new Uint8Array([9, 9, 9, 9])) }] }))).status).toBe(400);
    expect((await POST(post({ key: KEY, updates: [{ page: 1000, update: encodeUpdate(update()) }] }))).status).toBe(400);
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: "not base64!" }] }))).status).toBe(400);
    expect(tx.resourceAnnotation.createMany).not.toHaveBeenCalled();
  });

  it("merges a page once it has many rows, deleting only the rows it merged", async () => {
    tx.resourceAnnotation.groupBy.mockResolvedValue([{ page: 0, _sum: { bytes: 100 }, _count: { _all: 48 } }]);
    const rows = Array.from({ length: 49 }, (_, i) => ({ id: `id-${i}`, update: Buffer.from(update()) }));
    tx.resourceAnnotation.findMany.mockResolvedValue(rows);
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(200);
    expect(tx.resourceAnnotation.deleteMany.mock.calls[0][0].where).toEqual({ userId: 7, id: { in: rows.map((r) => r.id) } });
    expect(tx.resourceAnnotation.create.mock.calls[0][0].data).toMatchObject({ userId: 7, documentKey: KEY, page: 0 });
  });

  it("refuses ink past a page's limit", async () => {
    tx.resourceAnnotation.groupBy.mockResolvedValue([{ page: 0, _sum: { bytes: 16 * 1024 * 1024 }, _count: { _all: 1 } }]);
    expect((await POST(post({ key: KEY, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(413);
    expect(tx.resourceAnnotation.createMany).not.toHaveBeenCalled();
  });

  it("saves nothing when the reader was opened for another account than the cookie's", async () => {
    const response = await POST(post({ owner: "8", key: KEY, updates: [{ page: 0, update: encodeUpdate(update()) }] }));
    expect(response.status).toBe(409);
    expect((await POST(post({ owner: undefined, key: KEY, updates: [{ page: 0, update: encodeUpdate(update()) }] }))).status).toBe(409);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("stops reading a body that has no length once it passes the limit", async () => {
    const chunk = new TextEncoder().encode("x".repeat(256 * 1024));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({ pull(controller) { sent += 1; controller.enqueue(chunk); if (sent > 100) controller.close(); } });
    const request = new NextRequest("http://localhost/api/resources/annotations", { method: "POST", body, duplex: "half", headers: { "content-type": "application/json" } } as ConstructorParameters<typeof NextRequest>[1]);
    expect((await POST(request)).status).toBe(413);
    expect(sent).toBeLessThan(20);
  });

  it("limits how often a document is read", async () => {
    const { rateLimit } = await import("@/lib/rate-limit");
    vi.mocked(rateLimit).mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 9 });
    const response = await GET(get(KEY));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("9");
    expect(prisma.resourceAnnotation.findMany).not.toHaveBeenCalled();
  });
});
