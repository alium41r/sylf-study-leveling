"use client";
// The small dialogs of My library: rename and file a piece of work, confirm deleting it, name a folder, confirm deleting a folder.
// One native <dialog> underneath, so focus is held inside, Escape closes it and the page behind is inert, as the browser does it.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, ChipGroup, Field, TextField, Toggle } from "@/app/components/aloft/ui";
import { LIBRARY_LIMITS, myLibraryKindLabel, type MyLibraryEdit, type MyLibraryEntry, type MyLibraryFolder } from "@/lib/resources/library";
import s from "./MyLibrary.module.css";

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`aloft-surface ${s.dialog}`}
      data-level="float"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // The sheet fills the dialog, so a click that lands on the dialog itself is a click on its backdrop.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={s.sheet}>
        <h2 id={titleId} className={s.dialogTitle}>
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

function Buttons({ children }: { children: ReactNode }) {
  return <div className={s.dialogButtons}>{children}</div>;
}

/** A reply the dialog shows under its fields, and tells assistive technology about. */
function Problem({ message }: { message: string | null }) {
  return message ? (
    <p className={s.problem} role="alert">
      {message}
    </p>
  ) : null;
}

/** Rename a piece of work, put it in a folder, pin it. Every field is optional; only what changed is sent. */
export function EditDialog({ entry, folders, onSave, onClose }: { entry: MyLibraryEntry; folders: readonly MyLibraryFolder[]; onSave: (edit: MyLibraryEdit) => Promise<string | null>; onClose: () => void }) {
  const [title, setTitle] = useState(entry.title);
  const [folder, setFolder] = useState(entry.folderId ?? "none");
  const [pinned, setPinned] = useState(entry.pinned);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = title.replace(/\s+/g, " ").trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name || busy) return;
    const edit: MyLibraryEdit = {};
    // Typing the document's own name back is the same as having no name of your own.
    if (name !== entry.title) edit.title = name === entry.originalTitle ? null : name;
    if ((folder === "none" ? null : folder) !== entry.folderId) edit.folderId = folder === "none" ? null : folder;
    if (pinned !== entry.pinned) edit.pinned = pinned;
    if (!Object.keys(edit).length) return onClose();
    setBusy(true);
    const error = await onSave(edit);
    setBusy(false);
    if (error) setProblem(error);
  };

  return (
    <Modal title={`Edit ${myLibraryKindLabel(entry.kind).toLowerCase()}`} onClose={onClose}>
      <form onSubmit={submit} className={s.form}>
        <TextField label="Name" value={title} onChange={setTitle} maxLength={LIBRARY_LIMITS.titleChars} autoFocus autoComplete="off" />
        {entry.renamed || title !== entry.originalTitle ? (
          <p className={s.hint}>
            Original name: {entry.originalTitle}{" "}
            <button type="button" className={s.linkButton} onClick={() => setTitle(entry.originalTitle)}>
              Use it
            </button>
          </p>
        ) : null}
        <Field label="Folder" note={folders.length ? undefined : "Make a folder from the library page to sort your work."}>
          <ChipGroup label="Folder" value={folder} options={[{ value: "none", label: "No folder" }, ...folders.map((f) => ({ value: f.id, label: f.name }))]} onChange={setFolder} />
        </Field>
        <Toggle label="Pin to the top" value={pinned} onChange={setPinned} />
        <Problem message={problem} />
        <Buttons>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="emphasis" disabled={!name || busy}>
            {busy ? "Saving" : "Save"}
          </Button>
        </Buttons>
      </form>
    </Modal>
  );
}

/** Deleting is the student's ink (and a worksheet itself), never the paper: the dialog says so before it asks. */
export function DeleteEntryDialog({ entry, onDelete, onClose }: { entry: MyLibraryEntry; onDelete: () => Promise<string | null>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const worksheet = entry.kind === "worksheet";
  const confirm = async () => {
    setBusy(true);
    const error = await onDelete();
    setBusy(false);
    if (error) setProblem(error);
  };
  return (
    <Modal title={worksheet ? "Delete this worksheet?" : "Delete your work?"} onClose={onClose}>
      <div className={s.form}>
        <p className={s.body}>
          <strong>{entry.title}</strong>
        </p>
        <p className={s.body}>
          {worksheet
            ? "The worksheet and everything you wrote on it will be deleted. You can make another from the worksheet generator."
            : `Everything you wrote and drew on this ${myLibraryKindLabel(entry.kind).toLowerCase()} will be deleted. The ${myLibraryKindLabel(entry.kind).toLowerCase()} itself stays in Resources.`}{" "}
          This cannot be undone.
        </p>
        <Problem message={problem} />
        <Buttons>
          <Button onClick={onClose} autoFocus>
            Keep it
          </Button>
          <Button variant="emphasis" onClick={confirm} disabled={busy} data-danger="true">
            {busy ? "Deleting" : "Delete"}
          </Button>
        </Buttons>
      </div>
    </Modal>
  );
}

/** Making a folder, or renaming one. */
export function FolderDialog({ folder, onSave, onClose }: { folder: MyLibraryFolder | null; onSave: (name: string) => Promise<string | null>; onClose: () => void }) {
  const [name, setName] = useState(folder?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const clean = name.replace(/\s+/g, " ").trim();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!clean || busy) return;
    if (folder && clean === folder.name) return onClose();
    setBusy(true);
    const error = await onSave(clean);
    setBusy(false);
    if (error) setProblem(error);
  };
  return (
    <Modal title={folder ? "Rename folder" : "New folder"} onClose={onClose}>
      <form onSubmit={submit} className={s.form}>
        <TextField label="Folder name" value={name} onChange={setName} maxLength={LIBRARY_LIMITS.folderChars} autoFocus autoComplete="off" placeholder="Mechanics, Mock exams, Weak topics" />
        <Problem message={problem} />
        <Buttons>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="emphasis" disabled={!clean || busy}>
            {busy ? "Saving" : folder ? "Rename" : "Make folder"}
          </Button>
        </Buttons>
      </form>
    </Modal>
  );
}

export function DeleteFolderDialog({ folder, count, onDelete, onClose }: { folder: MyLibraryFolder; count: number; onDelete: () => Promise<string | null>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    const error = await onDelete();
    setBusy(false);
    if (error) setProblem(error);
  };
  return (
    <Modal title="Delete folder?" onClose={onClose}>
      <div className={s.form}>
        <p className={s.body}>
          <strong>{folder.name}</strong> will be deleted.{" "}
          {count ? `The ${count} ${count === 1 ? "item" : "items"} in it stay in your library, with no folder.` : "It is empty."}
        </p>
        <Problem message={problem} />
        <Buttons>
          <Button onClick={onClose} autoFocus>
            Keep it
          </Button>
          <Button variant="emphasis" onClick={confirm} disabled={busy} data-danger="true">
            {busy ? "Deleting" : "Delete folder"}
          </Button>
        </Buttons>
      </div>
    </Modal>
  );
}
