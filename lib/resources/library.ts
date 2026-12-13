// My library: the Resources work a student has done (past papers, topicals and notes they wrote on, worksheets they made), the
// folders and names they gave it, and how it is searched and grouped. Pure: shared by the server, the web screen and mobile.
import type { PaperSession } from "./filenames";

export type MyLibraryKind = "past-paper" | "topical" | "note" | "worksheet";

export const MY_LIBRARY_KINDS: readonly { value: MyLibraryKind; label: string; plural: string }[] = [
  { value: "past-paper", label: "Past paper", plural: "Past papers" },
  { value: "topical", label: "Topical", plural: "Topicals" },
  { value: "note", label: "Note", plural: "Notes" },
  { value: "worksheet", label: "Worksheet", plural: "Worksheets" },
];
export const myLibraryKindLabel = (kind: MyLibraryKind): string => MY_LIBRARY_KINDS.find((k) => k.value === kind)?.label ?? "Document";

export const LIBRARY_LIMITS = {
  titleChars: 120,
  folderChars: 40,
  folders: 50,
} as const;

/** One piece of the student's work, as My library shows it. */
export interface MyLibraryEntry {
  /** `pdf:<sha256>` or `worksheet:<id>`: what the student's ink is attached to, and the entry's identity. */
  key: string;
  kind: MyLibraryKind;
  /** What is shown: the student's own name if they gave one, else the document's. */
  title: string;
  /** The document's own title, so a rename can be undone. */
  originalTitle: string;
  renamed: boolean;
  subjectCode: string | null;
  /** One line under the title: the sitting, the paper, the kind of file. */
  detail: string;
  /** Where it opens. */
  href: string;
  pageCount: number | null;
  /** Pages the student has written on. */
  inkedPages: number;
  pinned: boolean;
  folderId: string | null;
  /** ISO time of the student's last change, or when the worksheet was made. */
  updatedAt: string;
}

export interface MyLibraryFolder {
  id: string;
  name: string;
  position: number;
}

export interface MyLibrarySnapshot {
  entries: MyLibraryEntry[];
  folders: MyLibraryFolder[];
}

/** What a student may change about one entry. A field left out stays as it is; `title: null` restores the document's own name. */
export interface MyLibraryEdit {
  title?: string | null;
  folderId?: string | null;
  pinned?: boolean;
}

const SESSION_SHORT: Record<PaperSession, string> = { m: "Feb/Mar", s: "May/Jun", w: "Oct/Nov" };
const FILE_TYPES: Record<string, string> = { qp: "Question paper", ms: "Mark scheme", in: "Insert", sf: "Source files", pm: "Pre-release material", ci: "Confidential instructions", ir: "Information", er: "Examiner report", gt: "Grade thresholds" };

/** The line under a library document's title, from what the library knows of it. */
export function documentDetail(doc: { year: number | null; session: PaperSession | null; component: string | null; variant: string | null; fileType: string | null }): string {
  const sitting = doc.session && doc.year ? `${SESSION_SHORT[doc.session]} ${doc.year}` : doc.year ? String(doc.year) : null;
  const paper = doc.component ? `Paper ${doc.component}${doc.variant ?? ""}` : null;
  return [sitting, paper, doc.fileType ? FILE_TYPES[doc.fileType] ?? null : null].filter(Boolean).join(" · ");
}

/** A name as stored: trimmed, inner whitespace collapsed. Null when nothing is left or it is too long. */
export function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= max ? name : null;
}

export function validateEdit(input: unknown): { ok: true; edit: MyLibraryEdit } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Nothing to change." };
  const body = input as Record<string, unknown>;
  const edit: MyLibraryEdit = {};
  if ("title" in body) {
    if (body.title === null) edit.title = null;
    else {
      const title = cleanName(body.title, LIBRARY_LIMITS.titleChars);
      if (!title) return { ok: false, error: `A name is 1 to ${LIBRARY_LIMITS.titleChars} characters.` };
      edit.title = title;
    }
  }
  if ("folderId" in body) {
    if (body.folderId !== null && (typeof body.folderId !== "string" || !/^[0-9a-f-]{36}$/.test(body.folderId))) return { ok: false, error: "Unknown folder." };
    edit.folderId = body.folderId as string | null;
  }
  if ("pinned" in body) {
    if (typeof body.pinned !== "boolean") return { ok: false, error: "Pinned is true or false." };
    edit.pinned = body.pinned;
  }
  return Object.keys(edit).length ? { ok: true, edit } : { ok: false, error: "Nothing to change." };
}

export type LibrarySort = "recent" | "name" | "subject";
export type FolderFilter = "all" | "unfiled" | (string & {});

export interface LibraryFilters {
  kind: MyLibraryKind | "all";
  /** "all", "unfiled" or a folder id. */
  folder: FolderFilter;
  query: string;
  sort: LibrarySort;
}
export const DEFAULT_LIBRARY_FILTERS: LibraryFilters = { kind: "all", folder: "all", query: "", sort: "recent" };

/** The entries to show: filtered by kind, folder and words, pinned first, then in the chosen order. */
export function visibleEntries(entries: readonly MyLibraryEntry[], filters: LibraryFilters, subjectName: (code: string | null) => string = () => ""): MyLibraryEntry[] {
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  const order: Record<LibrarySort, (a: MyLibraryEntry, b: MyLibraryEntry) => number> = {
    recent: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }),
    subject: (a, b) => subjectName(a.subjectCode).localeCompare(subjectName(b.subjectCode)) || b.updatedAt.localeCompare(a.updatedAt),
  };
  return entries
    .filter((e) => filters.kind === "all" || e.kind === filters.kind)
    .filter((e) => filters.folder === "all" || (filters.folder === "unfiled" ? e.folderId === null : e.folderId === filters.folder))
    .filter((e) => {
      if (!words.length) return true;
      const haystack = `${e.title} ${e.originalTitle} ${e.detail} ${e.subjectCode ?? ""} ${subjectName(e.subjectCode)} ${myLibraryKindLabel(e.kind)}`.toLowerCase();
      return words.every((w) => haystack.includes(w));
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || order[filters.sort](a, b));
}

/** How many entries each kind and each folder holds, for the counts beside the filters. */
export function libraryCounts(entries: readonly MyLibraryEntry[]) {
  const kinds: Record<string, number> = {}, folders: Record<string, number> = {};
  let unfiled = 0;
  for (const e of entries) {
    kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    if (e.folderId) folders[e.folderId] = (folders[e.folderId] ?? 0) + 1;
    else unfiled++;
  }
  return { all: entries.length, kinds, folders, unfiled };
}

/** "5 minutes ago", "yesterday", "12 Dec": how long ago the student last worked on something. */
export function whenWorked(iso: string, now: number = Date.now()): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(time).getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
}
