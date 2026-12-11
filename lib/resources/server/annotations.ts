import "server-only";
// A student's ink on Resources documents. Rows are Yjs updates appended as the student writes; a page with many is merged into one.
// Every query is scoped to the student it belongs to: the caller passes the session's user id, never one from the request.
import * as Y from "yjs";
import { prisma } from "@/lib/prisma";
import { ANNOTATION_LIMITS, isAnnotationKey } from "../annotation-keys";

export interface PageUpdate { page: number; update: Uint8Array }
export type AnnotationError = "bad-key" | "bad-page" | "bad-update" | "too-large";

/** True when the bytes are a Yjs update that applies cleanly, so a damaged one can never be merged into a page's history. */
function readable(update: Uint8Array) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, update);
    return true;
  } catch {
    return false;
  } finally {
    doc.destroy();
  }
}

export function checkUpdates(key: unknown, updates: readonly PageUpdate[]): AnnotationError | null {
  if (!isAnnotationKey(key)) return "bad-key";
  if (!updates.length || updates.length > ANNOTATION_LIMITS.updatesPerRequest) return "too-large";
  let total = 0;
  for (const { page, update } of updates) {
    if (!Number.isInteger(page) || page < 0 || page > ANNOTATION_LIMITS.maxPage) return "bad-page";
    if (!update.length) return "bad-update";
    total += update.length;
  }
  if (total > ANNOTATION_LIMITS.requestBytes) return "too-large";
  return updates.every(({ update }) => readable(update)) ? null : "bad-update";
}

/** Each page's ink, merged into one update. Pages without ink are absent. */
export async function readAnnotations(userId: number, documentKey: string): Promise<Map<number, Uint8Array>> {
  const rows = await prisma.resourceAnnotation.findMany({
    where: { userId, documentKey },
    select: { page: true, update: true },
    orderBy: [{ page: "asc" }, { createdAt: "asc" }],
  });
  const byPage = new Map<number, Uint8Array[]>();
  for (const row of rows) {
    const list = byPage.get(row.page) ?? [];
    list.push(new Uint8Array(row.update));
    byPage.set(row.page, list);
  }
  const pages = new Map<number, Uint8Array>();
  for (const [page, updates] of byPage) pages.set(page, updates.length === 1 ? updates[0] : Y.mergeUpdates(updates));
  return pages;
}

/**
 * Appends updates and merges any page that has grown past `mergeAfter` rows. Merging deletes exactly the rows it read, so ink sent
 * meanwhile is never lost; two merges that overlap only leave the same strokes twice, which Yjs keeps as one.
 */
export async function appendAnnotations(userId: number, documentKey: string, updates: readonly PageUpdate[]): Promise<"ok" | "too-large" | "account-full"> {
  const pages = [...new Set(updates.map((u) => u.page))];
  const adding = updates.reduce((sum, u) => sum + u.update.length, 0);
  return prisma.$transaction(async (tx) => {
    const account = await tx.resourceAnnotation.aggregate({ where: { userId }, _sum: { bytes: true } });
    if ((account._sum.bytes ?? 0) + adding > ANNOTATION_LIMITS.accountBytes) return "account-full";
    const sizes = await tx.resourceAnnotation.groupBy({
      by: ["page"],
      where: { userId, documentKey, page: { in: pages } },
      _sum: { bytes: true },
      _count: { _all: true },
    });
    const stored = new Map(sizes.map((s) => [s.page, { bytes: s._sum.bytes ?? 0, rows: s._count._all }]));
    for (const page of pages) {
      const adding = updates.filter((u) => u.page === page).reduce((sum, u) => sum + u.update.length, 0);
      if ((stored.get(page)?.bytes ?? 0) + adding > ANNOTATION_LIMITS.pageBytes) return "too-large";
    }
    await tx.resourceAnnotation.createMany({
      data: updates.map(({ page, update }) => ({ userId, documentKey, page, update: Buffer.from(update), bytes: update.length })),
    });
    for (const page of pages) {
      const rows = (stored.get(page)?.rows ?? 0) + updates.filter((u) => u.page === page).length;
      if (rows <= ANNOTATION_LIMITS.mergeAfter) continue;
      const all = await tx.resourceAnnotation.findMany({ where: { userId, documentKey, page }, select: { id: true, update: true }, orderBy: { createdAt: "asc" } });
      const merged = Y.mergeUpdates(all.map((row) => new Uint8Array(row.update)));
      await tx.resourceAnnotation.deleteMany({ where: { userId, id: { in: all.map((row) => row.id) } } });
      await tx.resourceAnnotation.create({ data: { userId, documentKey, page, update: Buffer.from(merged), bytes: merged.length } });
    }
    return "ok";
  });
}
