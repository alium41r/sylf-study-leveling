"use client";
// My library: the Resources work the student has done, in one place. Past papers, topicals and notes they have written on, and the
// worksheets they made, arranged their way: folders, their own names, pins. Opening one continues where they left off; deleting
// one removes their work on it (never the document, which stays in Resources).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FolderPlus, LibraryBig, Pencil, Pin, Search, Trash2 } from "lucide-react";
import { Button, ChipGroup, IconButton, Segmented } from "@/app/components/aloft/ui";
import { apiFetch } from "@/lib/api-transport";
import { resourcesHref, RESOURCE_SUBJECTS, type ResourceSectionId } from "@/lib/resources/catalog";
import {
  DEFAULT_LIBRARY_FILTERS,
  libraryCounts,
  myLibraryKindLabel,
  visibleEntries,
  whenWorked,
  type LibraryFilters,
  type LibrarySort,
  type MyLibraryEdit,
  type MyLibraryEntry,
  type MyLibraryFolder,
  type MyLibraryKind,
  type MyLibrarySnapshot,
} from "@/lib/resources/library";
import { SimpleSwap } from "@/app/components/super-simple";
import s from "./MyLibrary.module.css";
import { DeleteEntryDialog, DeleteFolderDialog, EditDialog, FolderDialog } from "./MyLibraryDialogs";
import { SECTION_ICONS } from "./resource-icons";
import { CardGridSkeleton, InlineLoading } from "./ResourceSkeletons";

const KIND_SECTION: Record<MyLibraryKind, ResourceSectionId> = { "past-paper": "past-papers", topical: "topicals", note: "notes", worksheet: "worksheet-generator" };
const subjectName = (code: string | null) => RESOURCE_SUBJECTS.find((subject) => subject.code === code)?.name ?? "";
const API = "/api/resources/library";
const JSON_HEADERS = { "Content-Type": "application/json" };

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: MyLibrarySnapshot };
type Dialog =
  | { kind: "edit"; key: string }
  | { kind: "delete"; key: string }
  | { kind: "folder"; folderId: string | null }
  | { kind: "delete-folder"; folderId: string };

/** The server's own words if it gave any, else a line of ours. Null when the call worked. */
async function outcome(request: Promise<Response>, fallback: string): Promise<{ error: string | null; body: unknown }> {
  const response = await request.catch(() => null);
  if (!response) return { error: "You seem to be offline. Try again.", body: null };
  const body = await response.json().catch(() => null);
  if (response.ok) return { error: null, body };
  return { error: (body as { error?: string } | null)?.error ?? fallback, body };
}

export default function MyLibraryScreen() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [filters, setFilters] = useState<LibraryFilters>(DEFAULT_LIBRARY_FILTERS);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    apiFetch(API, { cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as MyLibrarySnapshot) : null))
      .catch(() => null)
      .then((data) => live && setLoad(data ? { state: "ready", data } : { state: "error" }));
    return () => {
      live = false;
    };
  }, [attempt]);

  const data = load.state === "ready" ? load.data : null;
  const update = useCallback((change: (current: MyLibrarySnapshot) => MyLibrarySnapshot) => setLoad((l) => (l.state === "ready" ? { state: "ready", data: change(l.data) } : l)), []);
  const patch = useCallback((key: string, edit: MyLibraryEdit) => update((d) => ({ ...d, entries: d.entries.map((e) => (e.key === key ? applyEdit(e, edit) : e)) })), [update]);

  const counts = useMemo(() => libraryCounts(data?.entries ?? []), [data]);
  const folderById = useMemo(() => new Map((data?.folders ?? []).map((f) => [f.id, f])), [data]);
  // A filter whose last item was deleted, or whose folder is gone, would show nothing and no way back: it falls back to "all".
  const effective = useMemo<LibraryFilters>(
    () => ({ ...filters, kind: filters.kind === "all" || counts.kinds[filters.kind] ? filters.kind : "all", folder: filters.folder === "all" || filters.folder === "unfiled" || folderById.has(filters.folder) ? filters.folder : "all" }),
    [filters, counts, folderById],
  );
  const shown = useMemo(() => visibleEntries(data?.entries ?? [], effective, subjectName), [data, effective]);
  const activeFolder = effective.folder !== "all" && effective.folder !== "unfiled" ? folderById.get(effective.folder) ?? null : null;
  const filtered = effective.kind !== "all" || effective.folder !== "all" || effective.query.trim() !== "";
  const set = (next: Partial<LibraryFilters>) => setFilters((f) => ({ ...f, ...next }));

  // A pin is one tap with nothing to confirm: it shows at once and goes back if the server says no.
  const togglePin = async (entry: MyLibraryEntry) => {
    patch(entry.key, { pinned: !entry.pinned });
    const { error } = await outcome(apiFetch(`${API}/items`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ key: entry.key, pinned: !entry.pinned }) }), "The pin could not be saved.");
    if (error) {
      patch(entry.key, { pinned: entry.pinned });
      setNotice(error);
    }
  };

  const saveEdit = (entry: MyLibraryEntry) => async (edit: MyLibraryEdit) => {
    const { error } = await outcome(apiFetch(`${API}/items`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ key: entry.key, ...edit }) }), "The change could not be saved.");
    if (error) return error;
    patch(entry.key, edit);
    setDialog(null);
    return null;
  };

  const removeEntry = (entry: MyLibraryEntry) => async () => {
    const { error } = await outcome(apiFetch(`${API}/items?key=${encodeURIComponent(entry.key)}`, { method: "DELETE" }), "It could not be deleted.");
    if (error) return error;
    update((d) => ({ ...d, entries: d.entries.filter((e) => e.key !== entry.key) }));
    setDialog(null);
    setNotice(`Deleted “${entry.title}”.`);
    return null;
  };

  const saveFolder = (folder: MyLibraryFolder | null) => async (name: string) => {
    const { error, body } = await outcome(folder ? apiFetch(`${API}/folders/${folder.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ name }) }) : apiFetch(`${API}/folders`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name }) }), "The folder could not be saved.");
    const saved = (body as { folder?: MyLibraryFolder } | null)?.folder;
    if (error || !saved) return error ?? "The folder could not be saved.";
    update((d) => ({ ...d, folders: folder ? d.folders.map((f) => (f.id === saved.id ? saved : f)) : [...d.folders, saved] }));
    if (!folder) set({ folder: saved.id });
    setDialog(null);
    return null;
  };

  const removeFolder = (folder: MyLibraryFolder) => async () => {
    const { error } = await outcome(apiFetch(`${API}/folders/${folder.id}`, { method: "DELETE" }), "The folder could not be deleted.");
    if (error) return error;
    update((d) => ({ folders: d.folders.filter((f) => f.id !== folder.id), entries: d.entries.map((e) => (e.folderId === folder.id ? { ...e, folderId: null } : e)) }));
    set({ folder: "all" });
    setDialog(null);
    return null;
  };

  const dialogEntry = dialog && "key" in dialog ? data?.entries.find((e) => e.key === dialog.key) ?? null : null;
  const dialogFolder = dialog && "folderId" in dialog && dialog.folderId ? folderById.get(dialog.folderId) ?? null : null;

  return (
    <div className={s.root}>
      <nav className={s.trail} aria-label="Breadcrumb">
        <Link href={resourcesHref()} className={s.back}>
          <ArrowLeft size={16} aria-hidden="true" />
          Resources
        </Link>
      </nav>
      <header className={s.pageHeader}>
        <span className={s.icon} aria-hidden="true">
          <LibraryBig size={22} />
        </span>
        <div className={s.heading}>
          <h1>My library</h1>
          <p className={s.subtitle} data-simple-text="secondary">Everything you have written on, in one place.</p>
        </div>
      </header>

      {load.state === "loading" ? (
        <InlineLoading label="Loading your library">
          <CardGridSkeleton kind="doc" count={6} />
        </InlineLoading>
      ) : null}

      {load.state === "error" ? (
        <section className={s.empty}>
          <p>
            Your library could not be loaded.{" "}
            <button type="button" className={s.linkButton} onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1); }}>
              Try again
            </button>
          </p>
        </section>
      ) : null}

      {data && data.entries.length === 0 ? (
        <section className={s.empty} aria-label="Your library is empty">
          <div className={s.emptyBody}>
            <p><SimpleSwap simple="Nothing here yet">Nothing here yet. Past papers, topicals and notes you write on, and worksheets you make, collect here.</SimpleSwap></p>
            <Link href={resourcesHref()} className={s.linkButton}>
              Browse Resources
            </Link>
          </div>
        </section>
      ) : null}

      {data && data.entries.length > 0 ? (
        <>
          <section className={`aloft-surface ${s.bar}`} data-level="raised" aria-label="Find and organise">
            <label className={s.search}>
              <Search size={16} aria-hidden="true" />
              <input type="search" value={filters.query} onChange={(event) => set({ query: event.target.value })} placeholder="Search your library" aria-label="Search your library" autoComplete="off" />
            </label>
            <div className={s.filter}>
              <span className={s.filterLabel}>Type</span>
              <Segmented
                label="Type"
                value={effective.kind}
                options={[
                  { value: "all", label: "All" },
                  ...(["past-paper", "topical", "note", "worksheet"] as const).filter((k) => counts.kinds[k]).map((k) => ({ value: k, label: k === "past-paper" ? "Past papers" : `${myLibraryKindLabel(k)}s`, detail: `${counts.kinds[k]}` })),
                ]}
                onChange={(kind) => set({ kind: kind as LibraryFilters["kind"] })}
              />
            </div>
            <div className={s.filter}>
              <span className={s.filterLabel}>Sort</span>
              <Segmented label="Sort" value={filters.sort} options={[{ value: "recent", label: "Recent" }, { value: "name", label: "Name" }, { value: "subject", label: "Subject" }]} onChange={(sort) => set({ sort: sort as LibrarySort })} />
            </div>
            <div className={`${s.filter} ${s.filterWide}`}>
              <span className={s.filterLabel}>Folder</span>
              <div className={s.folderRow}>
                <ChipGroup
                  label="Folder"
                  value={effective.folder}
                  options={[
                    { value: "all", label: `All (${counts.all})` },
                    { value: "unfiled", label: `No folder (${counts.unfiled})` },
                    ...data.folders.map((f) => ({ value: f.id, label: `${f.name} (${counts.folders[f.id] ?? 0})` })),
                  ]}
                  onChange={(folder) => set({ folder })}
                />
                <Button size="small" icon={<FolderPlus size={15} aria-hidden="true" />} onClick={() => setDialog({ kind: "folder", folderId: null })}>
                  New folder
                </Button>
                {activeFolder ? (
                  <>
                    <IconButton label={`Rename ${activeFolder.name}`} icon={<Pencil size={15} aria-hidden="true" />} onClick={() => setDialog({ kind: "folder", folderId: activeFolder.id })} />
                    <IconButton label={`Delete ${activeFolder.name}`} icon={<Trash2 size={15} aria-hidden="true" />} onClick={() => setDialog({ kind: "delete-folder", folderId: activeFolder.id })} />
                  </>
                ) : null}
              </div>
            </div>
          </section>

          <div className={s.resultLine}>
            <span aria-live="polite">
              {shown.length} {shown.length === 1 ? "item" : "items"}
            </span>
            {filtered ? (
              <button type="button" className={s.linkButton} onClick={() => setFilters(DEFAULT_LIBRARY_FILTERS)}>
                Clear filters
              </button>
            ) : null}
          </div>

          {shown.length === 0 ? (
            <section className={s.empty}>
              <p>Nothing matches. Try another word or filter.</p>
            </section>
          ) : (
            <ul className={s.grid} aria-label="Your work">
              {shown.map((entry) => (
                <EntryCard
                  key={entry.key}
                  entry={entry}
                  folder={entry.folderId ? folderById.get(entry.folderId)?.name ?? null : null}
                  onPin={() => void togglePin(entry)}
                  onEdit={() => setDialog({ kind: "edit", key: entry.key })}
                  onDelete={() => setDialog({ kind: "delete", key: entry.key })}
                />
              ))}
            </ul>
          )}
        </>
      ) : null}

      {notice ? (
        <div className={`aloft-surface ${s.notice}`} data-level="float" role="status">
          <span>{notice}</span>
          <button type="button" className={s.linkButton} onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {data && dialog?.kind === "edit" && dialogEntry ? <EditDialog entry={dialogEntry} folders={data.folders} onSave={saveEdit(dialogEntry)} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "delete" && dialogEntry ? <DeleteEntryDialog entry={dialogEntry} onDelete={removeEntry(dialogEntry)} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "folder" && (dialog.folderId === null || dialogFolder) ? <FolderDialog folder={dialogFolder} onSave={saveFolder(dialogFolder)} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "delete-folder" && dialogFolder ? <DeleteFolderDialog folder={dialogFolder} count={counts.folders[dialogFolder.id] ?? 0} onDelete={removeFolder(dialogFolder)} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

/** What a saved edit does to the entry on screen, the same as the server's answer to the next load. */
function applyEdit(entry: MyLibraryEntry, edit: MyLibraryEdit): MyLibraryEntry {
  const next = { ...entry };
  if (edit.title !== undefined) {
    next.title = edit.title ?? entry.originalTitle;
    next.renamed = edit.title !== null;
  }
  if (edit.folderId !== undefined) next.folderId = edit.folderId;
  if (edit.pinned !== undefined) next.pinned = edit.pinned;
  return next;
}

function EntryCard({ entry, folder, onPin, onEdit, onDelete }: { entry: MyLibraryEntry; folder: string | null; onPin: () => void; onEdit: () => void; onDelete: () => void }) {
  const Icon = SECTION_ICONS[KIND_SECTION[entry.kind]];
  const subject = subjectName(entry.subjectCode);
  const progress = [entry.inkedPages ? `${entry.inkedPages} ${entry.inkedPages === 1 ? "page" : "pages"} written on` : entry.kind === "worksheet" ? "Not started" : null, whenWorked(entry.updatedAt)].filter(Boolean).join(" · ");
  return (
    <li className={s.cell}>
      <article className={`aloft-surface ${s.card}`} data-level="raised" data-pinned={entry.pinned ? "true" : undefined}>
        <div className={s.cardTop}>
          <span className={s.kindIcon} aria-hidden="true">
            <Icon size={18} />
          </span>
          <div className={s.cardTags}>
            <span className={s.tag}>{myLibraryKindLabel(entry.kind)}</span>
            {subject ? <span className={s.tag}>{subject}</span> : null}
            {folder ? <span className={s.tag} data-folder="true">{folder}</span> : null}
          </div>
        </div>
        <Link href={entry.href} className={s.open} aria-label={`Open ${entry.title}`}>
          <span className={s.cardTitle}>{entry.title}</span>
          {entry.detail ? <span className={s.cardDetail} data-simple-text="secondary">{entry.detail}</span> : null}
        </Link>
        <div className={s.cardFoot}>
          <span className={s.progress}>{progress}</span>
          <div className={s.actions}>
            <IconButton label={entry.pinned ? `Unpin ${entry.title}` : `Pin ${entry.title}`} aria-pressed={entry.pinned} icon={<Pin size={15} aria-hidden="true" fill={entry.pinned ? "currentColor" : "none"} />} onClick={onPin} />
            <IconButton label={`Edit ${entry.title}`} icon={<Pencil size={15} aria-hidden="true" />} onClick={onEdit} />
            <IconButton label={`Delete ${entry.title}`} icon={<Trash2 size={15} aria-hidden="true" />} onClick={onDelete} />
          </div>
        </div>
      </article>
    </li>
  );
}
