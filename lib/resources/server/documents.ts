import "server-only";
// Library documents as students reach them: only PUBLISHED ones, and only so many different files a day, so bulk downloading is
// both visible (ResourceFileOpen) and stopped.
import { prisma } from "@/lib/prisma";
import type { LibraryKind } from "@/lib/resources/filenames";
import { isDocumentId, type LibraryDocument } from "@/lib/resources/papers";

export type { LibraryKind };

export const FILE_OPEN_LIMITS = {
  /** Different documents one student may open in any rolling 24 hours. Reopening one already opened in that time is free. */
  distinctPerDay: 60,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

export { isDocumentId };

export interface PublishedDocument {
  id: string;
  title: string;
  sha256: string;
  bytes: number;
  pageCount: number | null;
}

/** The document if a student may see it: it exists and is PUBLISHED. Drafts look exactly like missing documents. */
export async function publishedDocument(id: string): Promise<PublishedDocument | null> {
  if (!isDocumentId(id)) return null;
  return prisma.resourceDocument.findFirst({
    where: { id, status: "PUBLISHED" },
    select: { id: true, title: true, sha256: true, bytes: true, pageCount: true },
  });
}

/** A subject's published documents of one kind, for its list. Never the hash or size: those come with the file itself. */
export async function listPublishedDocuments(kind: LibraryKind, subjectCode: string): Promise<LibraryDocument[]> {
  const rows = await prisma.resourceDocument.findMany({
    where: { status: "PUBLISHED", kind, subjectCode },
    select: { id: true, title: true, pageCount: true, year: true, session: true, component: true, variant: true, fileType: true },
    orderBy: [{ year: "desc" }, { title: "asc" }],
    take: 5000,
  });
  return rows.map((row) => ({ ...row, session: row.session === "m" || row.session === "s" || row.session === "w" ? row.session : null }));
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
