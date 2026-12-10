import "server-only";
// Library documents as students reach them: only PUBLISHED ones, and only so many different files a day, so bulk downloading is
// both visible (ResourceFileOpen) and stopped.
import { prisma } from "@/lib/prisma";

export const FILE_OPEN_LIMITS = {
  /** Different documents one student may open in any rolling 24 hours. Reopening one already opened in that time is free. */
  distinctPerDay: 60,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isDocumentId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export interface PublishedDocument {
  id: string;
  sha256: string;
  bytes: number;
  pageCount: number | null;
}

/** The document if a student may see it: it exists and is PUBLISHED. Drafts look exactly like missing documents. */
export async function publishedDocument(id: string): Promise<PublishedDocument | null> {
  if (!isDocumentId(id)) return null;
  return prisma.resourceDocument.findFirst({
    where: { id, status: "PUBLISHED" },
    select: { id: true, sha256: true, bytes: true, pageCount: true },
  });
}

/** Whether one more open is within the cap, given the different documents already opened in the window. */
export function withinDailyCap(openedRecently: readonly string[], documentId: string, cap: number = FILE_OPEN_LIMITS.distinctPerDay): boolean {
  return openedRecently.includes(documentId) || new Set(openedRecently).size < cap;
}

/** Records that the student opened the document, unless that would pass the daily cap. */
export async function recordFileOpen(userId: number, documentId: string, now: Date = new Date()): Promise<"recorded" | "capped"> {
  const since = new Date(now.getTime() - FILE_OPEN_LIMITS.windowMs);
  const recent = await prisma.resourceFileOpen.findMany({
    where: { userId, openedAt: { gte: since } },
    distinct: ["documentId"],
    select: { documentId: true },
    take: FILE_OPEN_LIMITS.distinctPerDay + 1,
  });
  if (!withinDailyCap(recent.map((row) => row.documentId), documentId)) return "capped";
  await prisma.resourceFileOpen.create({ data: { userId, documentId, openedAt: now } });
  return "recorded";
}
