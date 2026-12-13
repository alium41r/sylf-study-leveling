import "server-only";
// A student's My library on the server: their ink and worksheets, joined to the published documents they are on, with the names,
// folders and pins they chose. Every query is scoped to the student whose id the caller passes from the session.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { documentDetail, LIBRARY_LIMITS, type MyLibraryEdit, type MyLibraryEntry, type MyLibraryFolder, type MyLibraryKind, type MyLibrarySnapshot } from "@/lib/resources/library";
import type { PaperSession } from "@/lib/resources/filenames";

const KINDS: Record<string, MyLibraryKind> = { PAST_PAPER: "past-paper", TOPICAL: "topical", NOTE: "note" };
const SHA = /^pdf:([0-9a-f]{64})$/;
const WORKSHEET = /^worksheet:([0-9a-f-]{36})$/;
const isUnique = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const toFolder = (row: { id: string; name: string; position: number }): MyLibraryFolder => ({ id: row.id, name: row.name, position: row.position });

export async function listLibrary(userId: number): Promise<MyLibrarySnapshot> {
  const [ink, worksheets, overlays, folderRows] = await Promise.all([
    prisma.resourceAnnotation.groupBy({ by: ["documentKey", "page"], where: { userId }, _max: { createdAt: true } }),
    prisma.resourceWorksheet.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, title: true, subjectCode: true, items: true, createdAt: true } }),
    prisma.resourceLibraryItem.findMany({ where: { userId }, select: { documentKey: true, title: true, pinned: true, folderId: true } }),
    prisma.resourceLibraryFolder.findMany({ where: { userId }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, position: true } }),
  ]);

  // Ink by document: how many pages carry any, and when the last stroke was saved.
  const worked = new Map<string, { pages: number; last: Date }>();
  for (const row of ink) {
    const at = row._max.createdAt ?? new Date(0);
    const seen = worked.get(row.documentKey);
    worked.set(row.documentKey, { pages: (seen?.pages ?? 0) + 1, last: seen && seen.last > at ? seen.last : at });
  }
  const hashes = [...worked.keys()].flatMap((key) => SHA.exec(key)?.[1] ?? []);
  const documents = hashes.length
    ? await prisma.resourceDocument.findMany({
        where: { sha256: { in: hashes }, status: "PUBLISHED" },
        select: { id: true, kind: true, title: true, sha256: true, pageCount: true, subjectCode: true, year: true, session: true, component: true, variant: true, fileType: true },
      })
    : [];
  const overlay = new Map(overlays.map((o) => [o.documentKey, o]));
  const entries: MyLibraryEntry[] = [];
  const add = (entry: Omit<MyLibraryEntry, "title" | "renamed" | "pinned" | "folderId">) => {
    const mine = overlay.get(entry.key);
    entries.push({ ...entry, title: mine?.title ?? entry.originalTitle, renamed: !!mine?.title, pinned: mine?.pinned ?? false, folderId: mine?.folderId ?? null });
  };

  for (const doc of documents) {
    const key = `pdf:${doc.sha256}`;
    const kind = KINDS[doc.kind];
    const mine = worked.get(key);
    if (!kind || !mine) continue;
    const session = doc.session === "m" || doc.session === "s" || doc.session === "w" ? (doc.session as PaperSession) : null;
    add({ key, kind, originalTitle: doc.title, subjectCode: doc.subjectCode, detail: documentDetail({ ...doc, session }), href: `/resources/read/${doc.id}`, pageCount: doc.pageCount, inkedPages: mine.pages, updatedAt: mine.last.toISOString() });
  }
  for (const sheet of worksheets) {
    const key = `worksheet:${sheet.id}`;
    const mine = worked.get(key);
    const questions = Array.isArray(sheet.items) ? sheet.items.length : 0;
    const last = mine && mine.last > sheet.createdAt ? mine.last : sheet.createdAt;
    add({ key, kind: "worksheet", originalTitle: sheet.title, subjectCode: sheet.subjectCode, detail: `${questions} ${questions === 1 ? "question" : "questions"}`, href: `/resources/worksheets/${sheet.id}`, pageCount: null, inkedPages: mine?.pages ?? 0, updatedAt: last.toISOString() });
  }
  return { entries, folders: folderRows.map(toFolder) };
}

/** Whether the key is one of this student's pieces of work: ink on it, or a worksheet of theirs. Nothing else may be decorated. */
async function owns(userId: number, key: string): Promise<boolean> {
  const sheet = WORKSHEET.exec(key)?.[1];
  if (sheet) return (await prisma.resourceWorksheet.count({ where: { id: sheet, userId } })) > 0;
  if (!SHA.test(key)) return false;
  return (await prisma.resourceAnnotation.count({ where: { userId, documentKey: key } })) > 0;
}

export type EditResult = "ok" | "missing" | "folder";

export async function editEntry(userId: number, key: string, edit: MyLibraryEdit): Promise<EditResult> {
  if (!(await owns(userId, key))) return "missing";
  if (edit.folderId && (await prisma.resourceLibraryFolder.count({ where: { id: edit.folderId, userId } })) === 0) return "folder";
  await prisma.resourceLibraryItem.upsert({
    where: { userId_documentKey: { userId, documentKey: key } },
    create: { userId, documentKey: key, title: edit.title ?? null, pinned: edit.pinned ?? false, folderId: edit.folderId ?? null },
    update: { ...(edit.title !== undefined ? { title: edit.title } : {}), ...(edit.pinned !== undefined ? { pinned: edit.pinned } : {}), ...(edit.folderId !== undefined ? { folderId: edit.folderId } : {}) },
  });
  return "ok";
}

/**
 * Deletes the student's work on one document: their ink (and, for a worksheet, the worksheet), with the name and folder they gave it.
 * The paper, topical or note itself stays in Resources.
 */
export async function deleteEntry(userId: number, key: string): Promise<boolean> {
  if (!(await owns(userId, key))) return false;
  const sheet = WORKSHEET.exec(key)?.[1];
  await prisma.$transaction([
    prisma.resourceAnnotation.deleteMany({ where: { userId, documentKey: key } }),
    ...(sheet ? [prisma.resourceWorksheet.deleteMany({ where: { userId, id: sheet } })] : []),
    prisma.resourceLibraryItem.deleteMany({ where: { userId, documentKey: key } }),
  ]);
  return true;
}

export type FolderResult = { ok: true; folder: MyLibraryFolder } | { ok: false; reason: "limit" | "exists" | "missing" };

export async function createFolder(userId: number, name: string): Promise<FolderResult> {
  if ((await prisma.resourceLibraryFolder.count({ where: { userId } })) >= LIBRARY_LIMITS.folders) return { ok: false, reason: "limit" };
  const last = await prisma.resourceLibraryFolder.aggregate({ where: { userId }, _max: { position: true } });
  try {
    return { ok: true, folder: toFolder(await prisma.resourceLibraryFolder.create({ data: { userId, name, position: (last._max.position ?? -1) + 1 } })) };
  } catch (error) {
    if (isUnique(error)) return { ok: false, reason: "exists" };
    throw error;
  }
}

export async function renameFolder(userId: number, id: string, name: string): Promise<FolderResult> {
  try {
    const { count } = await prisma.resourceLibraryFolder.updateMany({ where: { id, userId }, data: { name } });
    if (!count) return { ok: false, reason: "missing" };
    const row = await prisma.resourceLibraryFolder.findFirst({ where: { id, userId } });
    return row ? { ok: true, folder: toFolder(row) } : { ok: false, reason: "missing" };
  } catch (error) {
    if (isUnique(error)) return { ok: false, reason: "exists" };
    throw error;
  }
}

/** Deletes a folder only; what was in it goes back to unfiled (the foreign key clears it). */
export async function deleteFolder(userId: number, id: string): Promise<boolean> {
  return (await prisma.resourceLibraryFolder.deleteMany({ where: { id, userId } })).count > 0;
}
