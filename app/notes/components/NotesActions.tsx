"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FolderInput,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
  Unlink,
} from "lucide-react";
import type {
  NotesCloudConnection,
  NotesLibrary,
  NoteSummary,
  NotesStorageMode,
} from "@/lib/notes/library";
import type { CalmStatusSnapshot } from "@/lib/notes/calm-status";
import type {
  AssetDescriptor,
  DocumentDescriptor,
  Revision,
} from "@/lib/notes/contracts";
import { textFragments } from "@/lib/notes/text-boxes";
import { exportNotes, exportNotesRecovery } from "@/lib/notes/portable";
import { exportLockedNotesDevice } from "@/lib/notes/device-recovery";
import NotesDialog from "./NotesDialog";
import { downloadNotesBytes as downloadBytes } from "@/lib/notes/download";
import s from "../Notes.module.css";

const InkThumbnail = lazy(() => import("./InkThumbnail"));
const PdfThumbnail = lazy(() => import("./PdfThumbnail"));

export interface NotesModal {
  type:
    | "folder"
    | "notebook"
    | "manage"
    | "history"
    | "account"
    | "recovery"
    | "conflict";
  id?: string;
  parentId?: string | null;
  ink?: boolean;
}

export interface NotesSubject {
  id: number;
  name: string;
}

function formatSyncTime(iso?: string): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export default function NotesActions({
  library,
  modal,
  subjects,
  storageMode = "local",
  connection,
  driveConfigured = false,
  canonicalNotesURL,
  localAccess = true,
  calmStatus,
  onConnect,
  onDisconnect,
  onSyncNow,
  onClose,
  onOpen,
  onError,
  onResolved,
}: {
  library: NotesLibrary;
  modal: NotesModal;
  subjects: NotesSubject[];
  storageMode?: NotesStorageMode;
  connection?: NotesCloudConnection | null;
  driveConfigured?: boolean;
  canonicalNotesURL?: string;
  localAccess?: boolean;
  calmStatus?: CalmStatusSnapshot;
  onConnect?: () => Promise<void>;
  onDisconnect?: () => Promise<void>;
  onSyncNow?: () => Promise<void>;
  onClose: () => void;
  onOpen: (id: string) => Promise<void>;
  onError: (error: string) => void;
  onResolved: () => void;
}) {
  const snapshot = library.snapshot(),
    note = snapshot.notes.find((n) => n.id === modal.id),
    folder = snapshot.folders.find((f) => f.id === modal.id);
  const [name, setName] = useState(
      folder?.name || note?.view.descriptor.title || ""
    ),
    [parent, setParent] = useState(
      folder?.parentId || note?.view.descriptor.folderId || modal.parentId || ""
    ),
    [subject, setSubject] = useState(note?.view.descriptor.subjectId || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmDisconnect, setConfirmDisconnect] = useState(false),
    [advancedOpen, setAdvancedOpen] = useState(
      modal.type === "recovery" || !!snapshot.memoryPending
    ),
    [history, setHistory] = useState<Revision[]>([]),
    [preview, setPreview] = useState(""),
    [inkPreview, setInkPreview] = useState<NoteSummary>(),
    [inkPreviewPage, setInkPreviewPage] = useState<string>(),
    [historyLimit, setHistoryLimit] = useState(100),
    [alternatives, setAlternatives] = useState<
      { hash: string; descriptor: DocumentDescriptor }[]
    >([]),
    [integrity, setIntegrity] = useState<string>(),
    [scanning, setScanning] = useState(false),
    [recoveryInfo, setRecoveryInfo] = useState<{
      stages: AssetDescriptor[];
      used?: number;
      quota?: number;
    }>();
  const scan = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => scan.current?.abort(), []);

  const isAccountModal = modal.type === "account" || modal.type === "recovery";

  useEffect(() => {
    let active = true;
    const id = modal.id;
    if (isAccountModal && advancedOpen)
      void Promise.all([
        library.repository.pendingAssets(),
        navigator.storage?.estimate?.() ||
          Promise.resolve({ usage: undefined, quota: undefined }),
      ])
        .then(([stages, estimate]) => {
          if (active)
            setRecoveryInfo({
              stages,
              used: estimate.usage,
              quota: estimate.quota,
            });
        })
        .catch(() => {});
    if (modal.type === "history" && id)
      void library.repository
        .listRevisions(id)
        .then((rows) => {
          if (active)
            setHistory(
              rows.sort((a, b) => b.commit.sequence - a.commit.sequence)
            );
        })
        .catch((error) => {
          if (active) setError(String(error.message));
        });
    if (modal.type === "conflict" && id)
      void library.repository
        .document(id)
        .then((view) =>
          Promise.all(
            view.alternatives.map(async (ref) => ({
              hash: ref.hash,
              descriptor: await library.repository.descriptor(ref),
            }))
          )
        )
        .then((rows) => {
          if (active) setAlternatives(rows);
        })
        .catch((error) => {
          if (active) setError(String(error.message));
        });
    return () => {
      active = false;
    };
  }, [library, modal.type, modal.id, isAccountModal, advancedOpen]);

  const run = async (fn: () => Promise<unknown>, close = true) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      if (close) onClose();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "This operation could not finish. Your notes were retained.";
      setError(message);
      onError(message);
    } finally {
      setBusy(false);
    }
  };

  const title = {
    folder: folder ? "Edit folder" : "New folder",
    notebook: modal.ink ? "Handwritten notebook" : "New notebook",
    manage: "Note details",
    history: "Version history",
    account: "Google Drive & Sync",
    recovery: "Google Drive & Sync",
    conflict: "Review preserved versions",
  }[modal.type];

  const exportSelection = async () => {
    await library.flushEditors();
    const file = await exportNotes(
      library.repository,
      note ? [note.id] : undefined
    );
    downloadBytes(
      file.bytes,
      `${note?.view.descriptor.title || "Sylf Notes library"}.sylfnote`
    );
  };

  const isConnected = storageMode === "google-drive";
  const accountEmail = connection?.label || "Google Drive";
  const needsReconnect =
    calmStatus?.kind === "reconnect" ||
    connection?.status === "RECONNECT" ||
    snapshot.errorCode === "AUTH";
  const isOffline = calmStatus?.kind === "offline";
  const syncedLabel = formatSyncTime(snapshot.lastSyncedAt || snapshot.verifiedAt);

  const badgeTone = needsReconnect
    ? "warning"
    : calmStatus?.kind === "error"
      ? "error"
      : isConnected && !isOffline
        ? "synced"
        : "local";

  const badgeText = needsReconnect
    ? "Reconnect needed"
    : calmStatus?.kind === "syncing"
      ? "Syncing…"
      : isOffline
        ? "Offline"
        : isConnected
          ? "Synced"
          : "Local only";

  return (
    <NotesDialog
      title={title}
      onClose={() => {
        if (scan.current) {
          scan.current.abort();
          onClose();
        } else if (!busy) onClose();
      }}
    >
      {error && (
        <p role="alert" className={s.inlineError}>
          {error}
        </p>
      )}
      {["folder", "notebook", "manage"].includes(modal.type) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              if (modal.type === "folder")
                await library.folder(name, parent || null, folder?.id);
              else if (modal.type === "notebook")
                await onOpen(
                  await library.create(
                    name || "Untitled notebook",
                    "notebook",
                    parent || null,
                    modal.ink ? "ink" : "typed"
                  )
                );
              else if (note)
                await library.mutate(note.id, (descriptor) => {
                  descriptor.title = name.trim() || "Untitled note";
                  descriptor.extensions.sylfTitleSet = !!name.trim();
                  descriptor.folderId = parent || null;
                  descriptor.subjectId = subject || null;
                });
            });
          }}
        >
          <label className={s.field}>
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={modal.type === "folder" ? 160 : 500}
              autoFocus
              placeholder={
                modal.type === "notebook"
                  ? "e.g. Lecture notebook"
                  : "Give it a name"
              }
            />
          </label>
          <label className={s.field}>
            <span>
              <FolderInput size={15} />
              Folder
            </span>
            <select
              value={parent}
              onChange={(event) => setParent(event.target.value)}
            >
              <option value="">Unfiled</option>
              {snapshot.folders
                .filter((f) => f.id !== folder?.id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </label>
          {modal.type === "manage" && (
            <label className={s.field}>
              Subject
              <select
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              >
                <option value="">No subject</option>
                {subjects.map((sub) => (
                  <option key={sub.id} value={String(sub.id)}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className={s.dialogActions}>
            <button
              type="button"
              className={s.secondary}
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button type="submit" className={s.primary} disabled={busy}>
              {busy ? <Loader2 size={17} className={s.spin} /> : "Save"}
            </button>
          </div>
        </form>
      )}
      {modal.type === "manage" && note && (
        <div className={s.actionList}>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(() =>
                library.mutate(note.id, (d) => {
                  d.extensions.favorite = !d.extensions.favorite;
                })
              )
            }
          >
            <Star size={17} />
            {note.view.descriptor.extensions.favorite
              ? "Remove from favorites"
              : "Add to favorites"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await library.flushEditors();
                await onOpen(await library.duplicate(note.id));
              })
            }
          >
            <Copy size={17} />
            Duplicate note
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(exportSelection, false)}
          >
            <Download size={17} />
            Export copy (.sylfnote)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await library.mutate(
                  note.id,
                  () => {},
                  note.view.state === "trashed" ? "restore" : "tombstone"
                );
              })
            }
          >
            <Trash2 size={17} />
            {note.view.state === "trashed" ? "Restore note" : "Move to Trash"}
          </button>
          <p>Notes in Trash keep their content until you restore them.</p>
        </div>
      )}
      {modal.type === "folder" && folder && (
        <button
          type="button"
          className={s.dangerButton}
          disabled={busy}
          onClick={() =>
            void run(() =>
              library.folder(folder.name, folder.parentId, folder.id, true)
            )
          }
        >
          <Trash2 size={16} />
          Remove folder, keep its notes
        </button>
      )}
      {modal.type === "history" && (
        <>
          <p className={s.hint}>
            Saved revisions are kept automatically. Restoring opens a separate
            copy so your current note stays intact.
          </p>
          <div className={s.historyList}>
            {history.slice(0, historyLimit).map((revision) => (
              <div key={revision.id} className={s.historyRow}>
                <History size={16} />
                <div>
                  <strong>
                    {revision.commit.kind === "create"
                      ? "Created"
                      : revision.commit.kind === "tombstone"
                        ? "Moved to Trash"
                        : revision.commit.kind === "restore"
                          ? "Restored"
                          : "Saved revision"}
                  </strong>
                  <small>
                    {new Date(revision.commit.createdAt).toLocaleString()}
                  </small>
                </div>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const descriptor = await library.repository.descriptor(
                          revision.commit.descriptor
                        ),
                        definition = descriptor.streams.find(
                          (stream) => stream.adapter === "blocknote/0.56.0"
                        );
                      setInkPreview(undefined);
                      {
                        const inkPage = descriptor.pages.find((p) =>
                          descriptor.streams.some(
                            (st) =>
                              (st.streamId === p.streamId ||
                                st.streamId === p.extensions.inkStreamId) &&
                              ["sylf-ink/1", "sylf-pdf/1"].includes(st.adapter)
                          )
                        );
                        if (inkPage) {
                          setInkPreview({
                            id: descriptor.documentId,
                            view: {
                              descriptor,
                              descriptorRef: revision.commit.descriptor,
                              heads: [revision.id],
                              state: "active",
                              alternatives: [],
                            },
                            updatedAt: revision.commit.createdAt,
                            preview: "",
                            searchText: "",
                          });
                          setInkPreviewPage(inkPage.pageId);
                          setPreview(
                            descriptor.kind === "pdf"
                              ? "Retained PDF pages and annotations. Restoring creates a separate document."
                              : "Retained handwriting at this revision. Restoring creates a separate notebook."
                          );
                        } else if (!definition)
                          setPreview(
                            "This revision requires its original reader."
                          );
                        if (!definition) return;
                      }
                      const loaded = await library.repository.loadStream(
                        revision.commit.documentId,
                        definition.streamId,
                        definition.epoch,
                        [revision.id]
                      );
                      try {
                        setPreview(
                          textFragments(loaded.doc)
                            .map((frag) =>
                              loaded.doc.getXmlFragment(frag).toString()
                            )
                            .join(" ")
                            .replace(/<[^>]*>/g, " ")
                            .slice(0, 10000) || "Empty document"
                        );
                      } finally {
                        loaded.doc.destroy();
                      }
                    }, false)
                  }
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={s.iconButton}
                  disabled={busy}
                  title="Restore as a new note"
                  aria-label={`Restore revision ${revision.commit.sequence} as new note`}
                  onClick={() =>
                    void run(async () => {
                      await onOpen(
                        await library.duplicate(
                          revision.commit.documentId,
                          revision.id
                        )
                      );
                    })
                  }
                >
                  <RotateCcw size={16} />
                </button>
              </div>
            ))}
          </div>
          {history.length > historyLimit && (
            <button
              type="button"
              className={s.secondary}
              onClick={() => setHistoryLimit((n) => n + 100)}
            >
              Show earlier revisions
            </button>
          )}
          {preview && (
            <div
              className={s.historyPreview}
              aria-label="Read-only revision preview"
            >
              {preview}
              {inkPreview && inkPreviewPage && (
                <div>
                  <label>
                    Retained page
                    <select
                      aria-label="History paper page"
                      value={inkPreviewPage}
                      onChange={(e) => setInkPreviewPage(e.target.value)}
                    >
                      {inkPreview.view.descriptor.pages.map((p, i) => (
                        <option key={p.pageId} value={p.pageId}>
                          Page {i + 1}
                          {p.extensions.archived ? " · removed" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Suspense fallback={<p>Loading retained ink…</p>}>
                    {inkPreview.view.descriptor.kind === "pdf" ? (
                      <PdfThumbnail
                        library={library}
                        note={inkPreview}
                        pageId={inkPreviewPage}
                        size={200}
                      />
                    ) : (
                      <InkThumbnail
                        library={library}
                        note={inkPreview}
                        pageId={inkPreviewPage}
                        size={200}
                      />
                    )}
                  </Suspense>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {modal.type === "conflict" && note && (
        <>
          <p className={s.hint}>
            All versions and text edits are preserved. Choose the title and
            organization to keep.
          </p>
          {alternatives.map((alt) => (
            <div key={alt.hash} className={s.conflictChoice}>
              <div>
                <strong>{alt.descriptor.title}</strong>
                <small>
                  {snapshot.folders.find(
                    (f) => f.id === alt.descriptor.folderId
                  )?.name || "Unfiled"}{" "}
                  · {alt.descriptor.assets.length} attachments
                </small>
              </div>
              <button
                type="button"
                className={s.secondary}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await library.resolveConflict(note.id, alt.hash);
                    onResolved();
                  })
                }
              >
                Keep this version
              </button>
            </div>
          ))}
        </>
      )}
      {isAccountModal && (
        <div className={s.accountModal}>
          <div className={s.accountSummary}>
            <div className={s.accountHeader}>
              <div className={s.accountIdentity}>
                <span className={s.accountIcon} data-tone={badgeTone}>
                  {isConnected ? (
                    needsReconnect ? (
                      <CloudOff size={18} />
                    ) : (
                      <Cloud size={18} />
                    )
                  ) : (
                    <HardDrive size={18} />
                  )}
                </span>
                <div className={s.accountMeta}>
                  <strong>
                    {isConnected ? accountEmail : "Saved on this device"}
                  </strong>
                  <span>
                    {isConnected
                      ? needsReconnect
                        ? "Google Drive sync paused"
                        : syncedLabel
                          ? `Last synced ${syncedLabel}`
                          : "Connected to Google Drive"
                      : "Stored in this browser"}
                  </span>
                </div>
              </div>
              <span className={s.accountStatusBadge} data-tone={badgeTone}>
                <i className={s.statusDot} data-tone={badgeTone} />
                {badgeText}
              </span>
            </div>
            <p className={s.accountDescription}>
              {isConnected
                ? needsReconnect
                  ? `Reconnect ${accountEmail} to resume Google Drive backup. Your notes stay saved locally on this device.`
                  : isOffline
                    ? "You appear to be offline. Your edits are saved locally and will sync automatically when you reconnect."
                    : "Your notes save automatically on this device and back up to your Google Drive in the background."
                : "Your notes work offline right here. Connect Google Drive anytime to back them up safely and sync across devices."}
            </p>
            <div className={s.accountActions}>
              {!isConnected ? (
                canonicalNotesURL && !localAccess ? (
                  <a className={s.primary} href={canonicalNotesURL}>
                    Continue to Sylf to connect <ArrowUpRight size={15} />
                  </a>
                ) : driveConfigured && onConnect ? (
                  <button
                    type="button"
                    className={s.primary}
                    disabled={busy}
                    onClick={() => void run(onConnect, false)}
                  >
                    {busy ? (
                      <Loader2 size={16} className={s.spin} />
                    ) : (
                      <Cloud size={16} />
                    )}
                    Connect Google Drive
                  </button>
                ) : (
                  <span className={s.hint}>
                    Google Drive sync isn’t enabled on this server.
                  </span>
                )
              ) : (
                <>
                  {needsReconnect && onConnect && (
                    <button
                      type="button"
                      className={s.primary}
                      disabled={busy}
                      onClick={() => void run(onConnect, false)}
                    >
                      {busy ? (
                        <Loader2 size={16} className={s.spin} />
                      ) : (
                        <Cloud size={16} />
                      )}
                      Reconnect Google Drive
                    </button>
                  )}
                  {onSyncNow && (
                    <button
                      type="button"
                      className={s.secondary}
                      disabled={busy}
                      onClick={() => void run(onSyncNow, false)}
                    >
                      <RefreshCw size={15} className={busy ? s.spin : ""} />
                      Sync now
                    </button>
                  )}
                  {onDisconnect && !confirmDisconnect && (
                    <button
                      type="button"
                      className={s.ghostDanger}
                      disabled={busy}
                      onClick={() => setConfirmDisconnect(true)}
                    >
                      <Unlink size={15} />
                      Disconnect
                    </button>
                  )}
                </>
              )}
            </div>
            {confirmDisconnect && onDisconnect && (
              <div className={s.disconnectConfirm}>
                <p>
                  Disconnect Google Drive? Your notes stay saved in this
                  browser, and cloud sync will pause until you reconnect.
                </p>
                <div className={s.dialogActions}>
                  <button
                    type="button"
                    className={s.secondary}
                    disabled={busy}
                    onClick={() => setConfirmDisconnect(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={s.primary}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await onDisconnect();
                        setConfirmDisconnect(false);
                      })
                    }
                  >
                    {busy ? (
                      <Loader2 size={15} className={s.spin} />
                    ) : (
                      "Disconnect Google Drive"
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {!!snapshot.memoryPending && (
            <div role="alert" className={s.inlineError}>
              Unsaved edits are retained in this tab. Retry saving or export a
              backup before closing.
              <div className={s.dialogActions}>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const snapshots = library.recoverySnapshots();
                      downloadBytes(
                        await exportNotesRecovery(
                          library.repository,
                          snapshots
                        ),
                        "Sylf Notes pending recovery.sylfnote"
                      );
                    }, false)
                  }
                >
                  Export pending backup
                </button>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={busy}
                  onClick={() =>
                    void run(() => library.retryMemoryRecovery(), false)
                  }
                >
                  Retry saving
                </button>
              </div>
            </div>
          )}

          <details
            className={s.advancedDetails}
            open={advancedOpen}
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
          >
            <summary>
              <ChevronRight size={15} />
              Advanced &amp; local backup
            </summary>
            <div className={s.advancedBody}>
              <div className={s.actionList}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(exportSelection, false)}
                >
                  <Download size={16} />
                  Export library (.sylfnote)
                </button>
                {isConnected && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () =>
                          downloadBytes(
                            await exportLockedNotesDevice(
                              library.session.ownerId,
                              library.repository.libraryId,
                              () => !library.session.signal.aborted
                            ),
                            "Sylf encrypted device recovery.sylfdevice.json"
                          ),
                        false
                      )
                    }
                  >
                    <Download size={16} />
                    Export encrypted device backup
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const controller = new AbortController();
                      scan.current = controller;
                      setScanning(true);
                      setIntegrity("Checking local notes…");
                      try {
                        const result =
                          await library.repository.inspectIntegrity({
                            signal: controller.signal,
                            onProgress: ({ stage, completed, total }) =>
                              setIntegrity(
                                stage === "history"
                                  ? `Checked ${completed} revisions…`
                                  : `Verified ${completed} of ${total} items…`
                              ),
                          });
                        setIntegrity(
                          result.issues.length
                            ? `${result.issues.length} item(s) need recovery. Restore from Google Drive or an exported backup.`
                            : "All local notes passed integrity checks."
                        );
                      } catch (err) {
                        if (!controller.signal.aborted) throw err;
                        setIntegrity("Check cancelled.");
                      } finally {
                        scan.current = undefined;
                        setScanning(false);
                      }
                    }, false)
                  }
                >
                  <History size={16} />
                  Check local data
                </button>
                {scanning && (
                  <button
                    type="button"
                    onClick={() => scan.current?.abort()}
                  >
                    Cancel check
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await library.repository.recoverLostJournal();
                      await library.repository.rebuildCatalog();
                      await library.refresh();
                      setIntegrity("Local index rebuilt.");
                    }, false)
                  }
                >
                  <RotateCcw size={16} />
                  Rebuild local index
                </button>
              </div>
              {integrity && (
                <p role="status" className={s.hint}>
                  {integrity}
                </p>
              )}
              {!!recoveryInfo?.stages.length && (
                <div className={s.actionList}>
                  <p>Retained uploads ({recoveryInfo.stages.length})</p>
                  {recoveryInfo.stages.slice(0, 100).map((asset) => (
                    <button
                      type="button"
                      key={asset.assetId}
                      disabled={busy}
                      onClick={() =>
                        void run(
                          async () =>
                            downloadBytes(
                              await library.repository.readContent(
                                asset.content
                              ),
                              asset.name || asset.assetId
                            ),
                          false
                        )
                      }
                    >
                      <Download size={15} />
                      Save original: {asset.name || asset.assetId.slice(0, 12)}
                    </button>
                  ))}
                </div>
              )}
              {recoveryInfo?.quota ? (
                <p className={s.privacyNote}>
                  Browser storage used:{" "}
                  {Math.round((recoveryInfo.used || 0) / 1048576)} /{" "}
                  {Math.round(recoveryInfo.quota / 1048576)} MiB estimated.
                </p>
              ) : null}
              <p className={s.privacyNote}>
                <a
                  href="/notes-licenses/notices.txt"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open-source notices
                </a>{" "}
                ·{" "}
                <a href="/notes-licenses/blocknote-0.56.0-source.zip" download>
                  BlockNote source
                </a>
              </p>
            </div>
          </details>
        </div>
      )}
    </NotesDialog>
  );
}
