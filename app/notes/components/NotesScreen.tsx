"use client";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock3,
  Cloud,
  CloudOff,
  FileText,
  Folder,
  HardDrive,
  ImagePlus,
  Info,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  PanelLeft,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import {
  type LibrarySnapshot,
  type NotesLibrary,
  type NoteSummary,
} from "@/lib/notes/library";
import { notesRequest } from "@/lib/notes/drive-transport";
import { navigateNotes } from "@/lib/notes/navigation";
import { prepareNotesLogout } from "@/lib/notes/session";
import { notesResourceURL } from "@/lib/resources";
import { exportLockedNotesDevice } from "@/lib/notes/device-recovery";
import { downloadNotesBytes } from "@/lib/notes/download";
import { importNotes } from "@/lib/notes/portable";
import type { SaveState } from "@/lib/notes/engine";
import NotesActions, {
  type NotesModal,
  type NotesSubject,
} from "./NotesActions";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import {
  CardGridSkeleton,
  ListSkeleton,
} from "@/app/components/ui/DeferredLoading";
import WorkspaceSkeleton from "./workspace/WorkspaceSkeleton";
import type { StorageTone } from "./workspace/NotesToolbar";
import {
  notesMessage,
  useNotesLibraryBootstrap,
} from "../hooks/useNotesLibraryBootstrap";
import { useCalmSaveStatus } from "../hooks/useCalmSaveStatus";
import { SimpleSwap } from "@/app/components/super-simple";
import s from "../Notes.module.css";

const DocumentWorkspace = lazy(() => import("./workspace/DocumentWorkspace"));
const ImageThumbnail = lazy(() => import("./ImageThumbnail"));
const InkThumbnail = lazy(() => import("./InkThumbnail"));
const PdfThumbnail = lazy(() => import("./PdfThumbnail"));

const emptySnapshot: LibrarySnapshot = {
  notes: [],
  folders: [],
  ready: false,
  syncing: false,
  pending: 0,
  searchIndexed: 0,
  searchTotal: 0,
};
const noopSubscribe = () => () => {};
const message = notesMessage;

const localNoticeKey = (ownerId: string) =>
  `sylf-notes:local-notice-dismissed:${ownerId}`;

function readLocalNoticeDismissed(ownerId: string): boolean {
  if (!ownerId || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(localNoticeKey(ownerId)) === "1";
  } catch {
    return false;
  }
}

function writeLocalNoticeDismissed(ownerId: string): void {
  if (!ownerId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(localNoticeKey(ownerId), "1");
  } catch {
    /* Ignore restricted browser storage. */
  }
}

export default function NotesScreen() {
  const { user, isLoading, refreshStats } = useAuth(),
    router = useRouter(),
    params = useSearchParams();
  const ownerId = user ? String(user.id) : "";
  const [headerRecoveryFor, setHeaderRecoveryFor] = useState<string>(),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false),
    [navOpen, setNavOpen] = useState(false),
    [filter, setFilter] = useState("all"),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("recent"),
    [grid, setGrid] = useState(true),
    [limit, setLimit] = useState(50),
    [folderLimit, setFolderLimit] = useState(200),
    [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
      () => new Set()
    ),
    [editorGeneration, setEditorGeneration] = useState(0),
    [subjects, setSubjects] = useState<NotesSubject[]>([]),
    [modal, setModal] = useState<NotesModal>(),
    [saveState, setSaveState] = useState<SaveState>("ready"),
    [createOpen, setCreateOpen] = useState(false),
    [driveNotice, setDriveNotice] = useState(() =>
      params.get("drive") === "failed"
        ? "Google Drive setup wasn’t finished. Your notes remain saved in this browser."
        : ""
    ),
    [dismissedNoticeFor, setDismissedNoticeFor] = useState<string | null>(null);
  const leave = useRef<(() => Promise<void>) | undefined>(undefined),
    navigation = useRef(0),
    autoConnect = useRef(false),
    revalidatedSession = useRef<string | undefined>(undefined),
    importInput = useRef<HTMLInputElement>(null),
    pdfInput = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null);

  const {
    library,
    storageMode,
    connection,
    configured,
    driveConfigured,
    canonicalNotesURL,
    localAccess,
    opening,
    error,
    setError,
    owner,
    disconnectDrive,
  } = useNotesLibraryBootstrap({
    ownerId,
    retry,
    headerRecoveryFor,
    onSubjects: setSubjects,
    onReset: () => {
      leave.current = undefined;
      navigation.current++;
      setSubjects([]);
      setModal(undefined);
      setQuery("");
      setFilter("all");
      setNavOpen(false);
      setLimit(50);
      setSaveState("ready");
    },
  });

  const localNoticeDismissed =
    !ownerId ||
    dismissedNoticeFor === ownerId ||
    readLocalNoticeDismissed(ownerId);

  // Consume one-time ?drive=failed|connected params cleanly so they never linger or loop.
  useEffect(() => {
    const driveParam = params.get("drive");
    if (!driveParam || typeof window === "undefined") return;
    if (driveParam === "failed") {
      queueMicrotask(() =>
        setDriveNotice(
          "Google Drive setup wasn’t finished. Your notes remain saved in this browser."
        )
      );
    }
    const current = new URL(window.location.href);
    current.searchParams.delete("drive");
    window.history.replaceState(null, "", current.pathname + current.search);
  }, [params]);

  const diagnostics = !!user?.isAdmin && params.get("dev") === "true";
  const selectURL = useCallback(
    (href: string) => {
      const url = new URL(href, window.location.href);
      if (diagnostics) url.searchParams.set("dev", "true");
      navigateNotes(url.pathname + url.search, router);
    },
    [diagnostics, router]
  );

  const ownsLibrary =
    library?.session.ownerId === ownerId && !library?.session.signal.aborted;
  const snapshot = useSyncExternalStore(
    ownsLibrary ? library.subscribe : noopSubscribe,
    ownsLibrary ? library.snapshot : () => emptySnapshot,
    () => emptySnapshot
  );

  const effectiveStorageMode =
    library?.storageMode ?? snapshot.storageMode ?? storageMode;
  const activeConnection = library?.connection ?? connection ?? null;
  const accountEmail = activeConnection?.label || undefined;

  const calmStatus = useCalmSaveStatus({
    storageMode: effectiveStorageMode,
    saveState,
    memoryPending: snapshot.memoryPending,
    transferring: snapshot.transferring,
    pending: snapshot.pending,
    localDrafts: snapshot.localDrafts,
    verifiedAt: snapshot.verifiedAt,
    lastSyncedAt: snapshot.lastSyncedAt,
    errorCode: snapshot.errorCode,
    connectionStatus: activeConnection?.status,
    accountLabel: accountEmail,
  });

  useEffect(() => {
    if (
      !library?.session.signal.aborted ||
      !ownerId ||
      revalidatedSession.current === library.session.epoch
    )
      return;
    revalidatedSession.current = library.session.epoch;
    let cancelled = false;
    void refreshStats().then(() => {
      if (!cancelled && owner.current === ownerId)
        setRetry((value) => value + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [library, snapshot, ownerId, refreshStats, owner]);

  const documentId = params.get("document"),
    pageId = params.get("page") || undefined;
  const note =
    !params.get("library") ||
    params.get("library") === library?.repository.libraryId
      ? snapshot.notes.find((n) => n.id === documentId)
      : undefined;
  const resolvedPage =
    pageId ||
    (note?.resume?.pageId &&
    note.view.descriptor.pages.some(
      (page) => page.pageId === note.resume?.pageId && !page.extensions.archived
    )
      ? note.resume.pageId
      : undefined);
  const isPdf = note?.view.descriptor.kind === "pdf";

  useEffect(() => {
    if (
      !ownsLibrary ||
      !library ||
      !note ||
      pageId ||
      !["notebook", "pdf"].includes(note.view.descriptor.kind)
    )
      return;
    const initialPage =
      resolvedPage ||
      note.view.descriptor.pages.find((p) => !p.extensions.archived)?.pageId;
    if (initialPage)
      selectURL(
        notesResourceURL({
          version: 1,
          type: "sylf-note",
          libraryId: library.repository.libraryId,
          documentId: note.id,
          pageId: initialPage,
        })
      );
  }, [ownsLibrary, library, note, pageId, resolvedPage, selectURL]);

  const onError = useCallback((value: string) => setError(value), [setError]),
    onState = useCallback((state: SaveState) => {
      setSaveState((previous) =>
        state === "failed" || previous === "failed" || state !== previous
          ? state
          : previous
      );
    }, []),
    registerLeave = useCallback((callback?: () => Promise<void>) => {
      leave.current = callback;
      return () => {
        if (leave.current === callback) leave.current = undefined;
      };
    }, []);

  useEffect(() => {
    if (!ownsLibrary || !query.trim()) return;
    const timer = setTimeout(() => {
      void library.indexSearch().catch((err) => setError(message(err)));
    }, 350);
    return () => clearTimeout(timer);
  }, [library, ownsLibrary, query, setError]);

  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      // OAuth replaces this page. Flush active edits before redirecting.
      if (ownsLibrary && library) {
        await library.flushEditors();
        await library.retryMemoryRecovery();
      } else await prepareNotesLogout(ownerId);
      if (owner.current !== ownerId)
        throw new Error(
          "Notes access changed. Reopen the current account before connecting Drive."
        );
      if (canonicalNotesURL) {
        const target = new URL(canonicalNotesURL);
        target.searchParams.set("connect", "drive");
        window.location.assign(target.href);
        return;
      }
      const response = await notesRequest("/api/notes/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect" }),
      });
      const result = await response.json();
      const url = new URL(result.url);
      if (url.origin !== "https://accounts.google.com")
        throw new Error(
          "Google connection returned an unexpected destination."
        );
      window.location.assign(url.href);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  useEffect(() => {
    if (
      params.get("connect") === "drive" &&
      !opening &&
      (driveConfigured || configured) &&
      !canonicalNotesURL &&
      !autoConnect.current
    ) {
      autoConnect.current = true;
      const current = new URL(window.location.href);
      current.searchParams.delete("connect");
      window.history.replaceState(null, "", current.pathname + current.search);
      void connect();
    }
    // Only an explicit connect handoff starts consent; ordinary visits never do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, opening, driveConfigured, configured, canonicalNotesURL]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const open = async (id: string, page?: string) => {
    const intent = ++navigation.current;
    await leave.current?.();
    if (intent !== navigation.current || !library || !ownsLibrary) return;
    if (documentId && effectiveStorageMode === "google-drive")
      library?.requestCloudSync();
    setSaveState("ready");
    setNavOpen(false);
    const selected = snapshot.notes.find((n) => n.id === id);
    const resumePage = selected?.resume?.pageId;
    const targetPage =
      page ||
      (selected?.view.descriptor.pages.some(
        (p) => p.pageId === resumePage && !p.extensions.archived
      )
        ? resumePage
        : selected?.view.descriptor.pages.find((p) => !p.extensions.archived)
            ?.pageId);
    selectURL(
      notesResourceURL({
        version: 1,
        type: "sylf-note",
        libraryId: library.repository.libraryId,
        documentId: id,
        ...(targetPage ? { pageId: targetPage } : {}),
      })
    );
  };

  const back = async () => {
    const intent = ++navigation.current;
    await leave.current?.();
    if (intent !== navigation.current) return;
    if (effectiveStorageMode === "google-drive") library?.requestCloudSync();
    setSaveState("ready");
    selectURL("/notes");
  };

  const chooseFilter = (value: string) => {
    void run(async () => {
      await back();
      setFilter(value);
      setLimit(50);
      setNavOpen(false);
    });
  };

  const dismissLocalNotice = () => {
    setDismissedNoticeFor(ownerId);
    writeLocalNoticeDismissed(ownerId);
  };

  const selectedFolder = filter.startsWith("folder:") ? filter.slice(7) : null;
  const selectedSubject = filter.startsWith("subject:")
    ? filter.slice(8)
    : null;
  const heading = selectedFolder
    ? snapshot.folders.find((f) => f.id === selectedFolder)?.name || "Unfiled"
    : selectedSubject
      ? subjects.find((sub) => String(sub.id) === selectedSubject)?.name ||
        "Subject notes"
      : {
          recent: "Recent",
          all: "All notes",
          favorites: "Favorites",
          trash: "Trash",
          unfiled: "Unfiled",
        }[filter] || "All notes";

  const filtered = snapshot.notes
    .filter((n) => {
      const d = n.view.descriptor;
      if (
        filter === "trash"
          ? n.view.state !== "trashed"
          : n.view.state === "trashed"
      )
        return false;
      if (
        (selectedFolder && d.folderId !== selectedFolder) ||
        (selectedSubject && d.subjectId !== selectedSubject) ||
        (filter === "favorites" && !d.extensions.favorite) ||
        (filter === "unfiled" &&
          d.folderId &&
          snapshot.folders.some((f) => f.id === d.folderId))
      )
        return false;
      const search = query.toLocaleLowerCase().trim();
      return (
        !search ||
        d.title.toLocaleLowerCase().includes(search) ||
        n.searchText.includes(search)
      );
    })
    .sort((a, b) =>
      sort === "title"
        ? a.view.descriptor.title.localeCompare(b.view.descriptor.title)
        : sort === "oldest"
          ? a.updatedAt.localeCompare(b.updatedAt)
          : b.updatedAt.localeCompare(a.updatedAt)
    );

  const cloudError = snapshot.error ? message(new Error(snapshot.error)) : "";
  const restoring =
    effectiveStorageMode === "google-drive" &&
    !snapshot.ready &&
    !snapshot.localReady;

  const isNotesOpening = isLoading || (opening && !ownsLibrary);
  const notesDeferred = useDeferredLoading(isNotesOpening, {
    hasData: ownsLibrary && !isLoading,
  });

  if (!notesDeferred.showContent)
    return (
      <div className={s.root}>
        <header className={s.pageHeader}>
          <h1>Notes</h1>
        </header>
        {notesDeferred.showSkeleton ? (
          <div
            className={s.workspace}
            role="status"
            aria-label="Opening your library…"
            style={{ minHeight: "calc(100dvh - 120px)" }}
          >
            <div className={s.libraryNav} aria-hidden="true">
              <ListSkeleton rows={4} rowHeight={40} />
            </div>
            <div className={s.mainPane} style={{ padding: "24px" }}>
              <CardGridSkeleton
                cards={6}
                showPreview
                cardHeight={220}
                slow={notesDeferred.slow}
                onRetry={() => setRetry((value) => value + 1)}
                label="Opening your library…"
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-[calc(100dvh-120px)]" aria-busy="true" />
        )}
      </div>
    );

  if (!user)
    return (
      <div className={s.root}>
        <header className={s.pageHeader}>
          <h1>Notes</h1>
        </header>
        <div className={s.onboarding}>
          <BookOpen size={40} />
          <h2>
            <SimpleSwap simple={<>Notes</>}>Your notes, together.</SimpleSwap>
          </h2>
          <p data-simple-text="secondary">
            Sign in to open your private Notes library.
          </p>
          <Link className={s.primary} href="/login">
            Sign in
          </Link>
        </div>
      </div>
    );

  if (!ownsLibrary && library?.session.signal.aborted)
    return (
      <div className={s.root}>
        <header className={s.pageHeader}>
          <h1>Notes</h1>
        </header>
        <div className={s.onboarding}>
          <BookOpen size={40} />
          <h2>Your library is locked</h2>
          <p>
            <SimpleSwap simple={<>Confirm sign-in.</>}>
              Confirm your Sylf sign-in to continue. Your notes on this device
              are retained.
            </SimpleSwap>
          </p>
          <button
            type="button"
            className={s.primary}
            onClick={() => setRetry((value) => value + 1)}
          >
            Try again
          </button>
          <Link className={s.textButton} href="/login">
            Sign in to Sylf
          </Link>
        </div>
      </div>
    );

  // Fallback only when a library genuinely could not open (e.g. untrusted alias deployment or storage error).
  if (!ownsLibrary)
    return (
      <div className={s.root}>
        <header className={s.pageHeader}>
          <h1>Notes</h1>
        </header>
        <div className={s.onboarding}>
          <BookOpen size={40} />
          <h2>
            {canonicalNotesURL && !localAccess
              ? "Open Notes on Sylf"
              : "Notes couldn’t open"}
          </h2>
          <p data-simple-text="secondary">
            {canonicalNotesURL && !localAccess
              ? "Open Notes at your permanent Sylf address to access your library. Any notes on this device are kept."
              : "Something prevented your local Notes library from opening. Your saved notes are safe."}
          </p>
          {error && (
            <p role="alert" className={s.inlineError}>
              {error}
            </p>
          )}
          {canonicalNotesURL && !localAccess ? (
            <a className={s.primary} href={canonicalNotesURL}>
              Continue to Sylf <ArrowUpRight size={16} />
            </a>
          ) : (
            <button
              type="button"
              className={s.primary}
              disabled={busy}
              onClick={() => {
                setHeaderRecoveryFor(undefined);
                setRetry((value) => value + 1);
              }}
            >
              {busy ? (
                <Loader2 size={17} className={s.spin} />
              ) : (
                <RotateCcw size={17} />
              )}
              Try again
            </button>
          )}
          {connection && error && (
            <button
              type="button"
              className={s.textButton}
              disabled={busy}
              onClick={() =>
                void run(async () =>
                  downloadNotesBytes(
                    await exportLockedNotesDevice(
                      ownerId,
                      connection.descriptor.libraryId,
                      () => owner.current === ownerId
                    ),
                    "Sylf encrypted device recovery.sylfdevice.json"
                  )
                )
              }
            >
              Export encrypted device backup
            </button>
          )}
          {connection && configured && error && (
            <button
              type="button"
              className={s.textButton}
              onClick={() => {
                setHeaderRecoveryFor(ownerId);
                setRetry((value) => value + 1);
              }}
            >
              Repair device header from Drive
            </button>
          )}
        </div>
      </div>
    );

  const visibleFolders: typeof snapshot.folders = [];
  const appendFolders = (parent: string | null, seen = new Set<string>()) => {
    for (const folder of snapshot.folders
      .filter((f) => f.parentId === parent)
      .sort((a, b) => a.name.localeCompare(b.name))) {
      if (seen.has(folder.id)) continue;
      seen.add(folder.id);
      visibleFolders.push(folder);
      if (!collapsedFolders.has(folder.id)) appendFolders(folder.id, seen);
    }
  };
  appendFolders(null);
  const folderDepth = (id: string) => {
    let depth = 0,
      current = snapshot.folders.find((f) => f.id === id);
    while (current?.parentId && depth < 7) {
      depth++;
      current = snapshot.folders.find((f) => f.id === current!.parentId);
    }
    return depth;
  };

  // Account card & mobile pill presentation (driven by useCalmSaveStatus — zero frantic flicker).
  const isDriveConnected = effectiveStorageMode === "google-drive";
  const accountTone =
    calmStatus.kind === "error"
      ? "error"
      : calmStatus.kind === "reconnect"
        ? "warning"
        : isDriveConnected && calmStatus.kind !== "offline"
          ? "synced"
          : "local";
  const accountTitle =
    calmStatus.kind === "error"
      ? "Needs attention"
      : isDriveConnected
        ? accountEmail || "Google Drive"
        : "On this device";
  const accountSubtitle =
    calmStatus.kind === "error"
      ? "Unsaved changes"
      : isDriveConnected
        ? calmStatus.kind === "reconnect"
          ? "Reconnect"
          : calmStatus.kind === "syncing"
            ? "Syncing…"
            : calmStatus.kind === "offline"
              ? "Offline · saved locally"
              : "Synced"
        : driveConfigured
          ? "Connect Google Drive"
          : "Browser storage";
  const mobilePillText =
    calmStatus.kind === "error"
      ? "Unsaved"
      : isDriveConnected
        ? calmStatus.kind === "reconnect"
          ? "Reconnect"
          : calmStatus.kind === "syncing"
            ? "Syncing…"
            : calmStatus.kind === "offline"
              ? "Offline"
              : accountEmail
                ? accountEmail.split("@")[0]
                : "Synced"
        : "Local";

  const showLocalNotice =
    !documentId &&
    effectiveStorageMode === "local" &&
    !localNoticeDismissed;

  const editorStorageTone: StorageTone =
    calmStatus.kind === "error"
      ? "error"
      : calmStatus.kind === "reconnect"
        ? "reconnect"
        : calmStatus.kind === "saving"
          ? "saving"
          : calmStatus.kind === "syncing"
            ? "syncing"
            : calmStatus.kind === "synced"
              ? "saved"
              : "local";

  const editorStorageLabel =
    calmStatus.kind === "error"
      ? "Not saved · Open backup"
      : calmStatus.kind === "reconnect"
        ? accountEmail
          ? `Saved locally · Reconnect ${accountEmail}`
          : "Saved locally · Reconnect Drive"
        : calmStatus.kind === "saving"
          ? "Saving…"
          : calmStatus.kind === "syncing"
            ? accountEmail
              ? `Syncing to ${accountEmail}…`
              : "Syncing to Google Drive…"
            : calmStatus.kind === "offline"
              ? accountEmail
                ? `Saved on this device · Offline (${accountEmail})`
                : "Saved on this device · Offline"
              : calmStatus.kind === "synced"
                ? accountEmail
                  ? `Saved · Synced to ${accountEmail}`
                  : "Saved · Synced to Google Drive"
                : "Saved on this device";

  const showLocalErrorAlert = !!snapshot.memoryPending || !!error || !!driveNotice;

  return (
    <div
      className={s.root}
      data-notes-document={!!documentId}
      data-notes-workspace
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          navOpen &&
          !(
            event.target instanceof Element &&
            event.target.closest("dialog[open]")
          )
        ) {
          setNavOpen(false);
          event.preventDefault();
          event.currentTarget
            .querySelector<HTMLButtonElement>(
              '[aria-label="Open library navigation"]'
            )
            ?.focus();
        }
      }}
    >
      <header className={s.pageHeader}>
        <h1>Notes</h1>
        <div className={s.headerActions}>
          <button
            type="button"
            className={s.mobileAccountPill}
            data-tone={accountTone}
            aria-label={`Storage & sync: ${accountTitle}, ${accountSubtitle}`}
            onClick={() => setModal({ type: "account" })}
          >
            <i className={s.statusDot} data-tone={accountTone} />
            <span>{mobilePillText}</span>
          </button>
        </div>
      </header>

      {showLocalErrorAlert && (
        <div role="alert" className={s.inlineAlert}>
          {snapshot.memoryPending ? (
            <TriangleAlert size={16} aria-hidden="true" />
          ) : (
            <Info size={16} aria-hidden="true" />
          )}
          <span>
            {snapshot.memoryPending
              ? "Unsaved edits are kept in this tab. Retry saving or open backup before closing."
              : error || driveNotice}
          </span>
          {!!snapshot.memoryPending && (
            <>
              <button
                type="button"
                className={s.textButton}
                onClick={() =>
                  void run(() => library.retryMemoryRecovery())
                }
              >
                Retry save
              </button>
              <button
                type="button"
                className={s.textButton}
                onClick={() => setModal({ type: "recovery" })}
              >
                Open backup
              </button>
            </>
          )}
          {!snapshot.memoryPending && (
            <button
              type="button"
              className={s.alertDismiss}
              aria-label="Dismiss message"
              onClick={() => {
                setError("");
                setDriveNotice("");
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
      )}

      <div
        className={`${s.workspace} ${navOpen ? s.navOpen : ""}`}
        data-paper={!!documentId || undefined}
      >
        {navOpen && (
          <button
            type="button"
            className={s.navBackdrop}
            aria-label="Close library navigation"
            onClick={() => setNavOpen(false)}
          />
        )}
        <nav
          id="notes-library-navigation"
          className={s.libraryNav}
          aria-label="Notes library"
        >
          <div className={s.navGroup}>
            {[
              { id: "all", label: "All notes", icon: FileText },
              { id: "recent", label: "Recent", icon: Clock3 },
              { id: "favorites", label: "Favorites", icon: Star },
              { id: "trash", label: "Trash", icon: Trash2 },
            ].map((item) => (
              <button
                type="button"
                key={item.id}
                className={`${s.navItem} ${filter === item.id && !documentId ? s.navActive : ""}`}
                onClick={() => chooseFilter(item.id)}
              >
                <item.icon size={17} />
                {item.label}
                {item.id === "all" && (
                  <span>
                    {
                      snapshot.notes.filter((n) => n.view.state !== "trashed")
                        .length
                    }
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className={s.navSection}>
            <span>Folders</span>
            <button
              type="button"
              className={s.iconButton}
              aria-label="New folder"
              data-simple-hide
              disabled={!snapshot.ready}
              onClick={() =>
                setModal({ type: "folder", parentId: selectedFolder })
              }
            >
              <Plus size={15} />
            </button>
          </div>
          <div className={s.folderList}>
            {visibleFolders.slice(0, folderLimit).map((folder) => (
              <div
                key={folder.id}
                className={s.folderRow}
                style={{ paddingLeft: folderDepth(folder.id) * 12 }}
              >
                {snapshot.folders.some((f) => f.parentId === folder.id) && (
                  <button
                    type="button"
                    className={s.folderExpand}
                    aria-label={`${collapsedFolders.has(folder.id) ? "Expand" : "Collapse"} ${folder.name}`}
                    aria-expanded={!collapsedFolders.has(folder.id)}
                    onClick={() =>
                      setCollapsedFolders((old) => {
                        const next = new Set(old);
                        if (next.has(folder.id)) next.delete(folder.id);
                        else next.add(folder.id);
                        return next;
                      })
                    }
                  >
                    {collapsedFolders.has(folder.id) ? (
                      <ChevronRight size={14} />
                    ) : (
                      <ChevronDown size={14} />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className={`${s.navItem} ${selectedFolder === folder.id ? s.navActive : ""}`}
                  title={folder.name}
                  onClick={() => chooseFilter("folder:" + folder.id)}
                >
                  <Folder size={16} />
                  <span>{folder.name}</span>
                </button>
                <button
                  type="button"
                  className={s.folderMore}
                  data-simple-hide
                  aria-label={`Edit folder ${folder.name}`}
                  onClick={() => setModal({ type: "folder", id: folder.id })}
                >
                  <MoreHorizontal size={15} />
                </button>
              </div>
            ))}
            {snapshot.folders.length > folderLimit && (
              <button
                type="button"
                className={s.textButton}
                onClick={() => setFolderLimit((value) => value + 200)}
              >
                Show more folders
              </button>
            )}
            <button
              type="button"
              className={`${s.navItem} ${filter === "unfiled" ? s.navActive : ""}`}
              onClick={() => chooseFilter("unfiled")}
            >
              <FileText size={16} />
              Unfiled
            </button>
          </div>

          {subjects.length > 0 && (
            <details className={s.subjects} data-simple-hide>
              <summary>
                <ChevronRight size={14} />
                Subjects
              </summary>
              {subjects.map((subject) => (
                <button
                  type="button"
                  key={subject.id}
                  className={`${s.navItem} ${selectedSubject === String(subject.id) ? s.navActive : ""}`}
                  onClick={() => chooseFilter("subject:" + subject.id)}
                >
                  <span className={s.subjectDot} />
                  <span>{subject.name}</span>
                </button>
              ))}
            </details>
          )}

          <button
            type="button"
            className={s.accountCard}
            data-tone={accountTone}
            aria-label={`Google Drive & Sync: ${accountTitle}, ${accountSubtitle}`}
            onClick={() => {
              setNavOpen(false);
              setModal({ type: "account" });
            }}
          >
            <span className={s.accountCardIcon} data-tone={accountTone}>
              {calmStatus.kind === "error" ? (
                <TriangleAlert size={16} />
              ) : isDriveConnected ? (
                calmStatus.kind === "reconnect" ? (
                  <CloudOff size={16} />
                ) : (
                  <Cloud size={16} />
                )
              ) : (
                <HardDrive size={16} />
              )}
              <i className={s.statusDot} data-tone={accountTone} />
            </span>
            <span className={s.accountCardText}>
              <strong title={accountTitle}>{accountTitle}</strong>
              <span
                className={
                  !isDriveConnected && driveConfigured
                    ? s.accountCardAction
                    : undefined
                }
                data-tone={accountTone}
              >
                {accountSubtitle}
              </span>
            </span>
          </button>
        </nav>

        <section
          className={s.mainPane}
          aria-label={documentId ? "Document workspace" : "Document library"}
        >
          {restoring ? (
            <div className={s.empty}>
              {!cloudError && <Loader2 size={26} className={s.spin} />}
              <h2>
                {cloudError
                  ? "Library download paused"
                  : "Downloading your notes"}
              </h2>
              <p data-simple-text="secondary">
                {cloudError
                  ? "Your existing notes are safe. Try again when your connection is ready."
                  : "Your notes will appear as they finish downloading."}
              </p>
              <button
                type="button"
                className={s.secondary}
                onClick={() => void run(() => library.retrySync())}
              >
                Try again
              </button>
            </div>
          ) : documentId ? (
            note ? (
              note.view.state === "trashed" ? (
                <div className={s.empty}>
                  <Trash2 size={32} />
                  <h2>This note is in Trash</h2>
                  <p data-simple-text="secondary">
                    Its content and history are still here.
                  </p>
                  <button
                    type="button"
                    className={s.primary}
                    onClick={() =>
                      void run(() =>
                        library.mutate(note.id, () => {}, "restore")
                      )
                    }
                  >
                    <RotateCcw size={17} />
                    Restore note
                  </button>
                  <button
                    type="button"
                    className={s.textButton}
                    onClick={() => void run(back)}
                  >
                    Back to library
                  </button>
                </div>
              ) : (
                <>
                  {note.view.state === "conflict" && (
                    <div className={s.notice}>
                      <span>
                        Different versions need review. All content is kept.
                      </span>
                      <button
                        type="button"
                        className={s.secondary}
                        onClick={() =>
                          setModal({ type: "conflict", id: note.id })
                        }
                      >
                        Review versions
                      </button>
                    </div>
                  )}
                  <Suspense fallback={<WorkspaceSkeleton />}>
                    <DocumentWorkspace
                      key={`${note.id}:${editorGeneration}`}
                      library={library}
                      note={note}
                      pageId={resolvedPage}
                      onBack={() => void run(back)}
                      onVisiblePage={
                        isPdf
                          ? undefined
                          : (page) =>
                              selectURL(
                                notesResourceURL({
                                  version: 1,
                                  type: "sylf-note",
                                  libraryId: library.repository.libraryId,
                                  documentId: note.id,
                                  pageId: page,
                                })
                              )
                      }
                      onError={onError}
                      onState={onState}
                      registerLeave={registerLeave}
                      diagnostics={diagnostics}
                      onOpenStorage={() => setModal({ type: "account" })}
                      storageLabel={editorStorageLabel}
                      storageTone={editorStorageTone}
                      onDetails={() => setModal({ type: "manage", id: note.id })}
                      onHistory={() =>
                        setModal({ type: "history", id: note.id })
                      }
                    />
                  </Suspense>
                </>
              )
            ) : snapshot.catalogComplete === false ? (
              <div className={s.empty} role="status">
                <Loader2 size={26} className={s.spin} />
                <h2>Opening this note…</h2>
              </div>
            ) : (
              <div className={s.empty}>
                <FileText size={30} />
                <h2>Document unavailable</h2>
                <p data-simple-text="secondary">
                  This link may belong to a different library, or the note may
                  have been removed.
                </p>
                <button
                  type="button"
                  className={s.secondary}
                  onClick={() => void run(back)}
                >
                  Open library
                </button>
              </div>
            )
          ) : (
            <>
              <div className={s.collectionBar}>
                <div className={s.collectionLeft}>
                  <button
                    type="button"
                    className={s.mobileNavToggle}
                    aria-label="Open library navigation"
                    aria-expanded={navOpen}
                    aria-controls="notes-library-navigation"
                    onClick={() => setNavOpen(!navOpen)}
                  >
                    <PanelLeft size={19} />
                  </button>
                  <div className={s.collectionTitle}>
                    <h2>{heading}</h2>
                    <p data-simple-text="secondary">
                      {filtered.length}{" "}
                      {filtered.length === 1 ? "note" : "notes"}
                      {filter === "trash" ? " · Ready to restore" : ""}
                    </p>
                  </div>
                </div>
                <div className={s.libraryControls}>
                  <div className={s.createGroup}>
                    <button
                      type="button"
                      aria-label="New note"
                      className={s.primary}
                      disabled={busy || !snapshot.ready}
                      onClick={() =>
                        void run(async () => {
                          await leave.current?.();
                          await open(
                            await library.create(
                              "Untitled note",
                              "notebook",
                              selectedFolder
                            )
                          );
                        })
                      }
                    >
                      <Plus size={17} />
                      <span>New note</span>
                    </button>
                    <button
                      type="button"
                      className={s.createToggle}
                      data-simple-hide
                      aria-label="More creation options"
                      aria-expanded={createOpen}
                      onClick={() => setCreateOpen(!createOpen)}
                      disabled={!snapshot.ready}
                    >
                      <ChevronDown size={16} />
                    </button>
                    {createOpen && (
                      <>
                        <button
                          type="button"
                          className={s.menuDismiss}
                          aria-label="Close creation menu"
                          onClick={() => setCreateOpen(false)}
                        />
                        <div className={s.createMenu}>
                          <button
                            type="button"
                            onClick={() => {
                              setCreateOpen(false);
                              pdfInput.current?.click();
                            }}
                          >
                            <Upload size={16} />
                            Import PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCreateOpen(false);
                              imageInput.current?.click();
                            }}
                          >
                            <ImagePlus size={16} />
                            Import image
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCreateOpen(false);
                              importInput.current?.click();
                            }}
                          >
                            <Upload size={16} />
                            Import Notes archive
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCreateOpen(false);
                              setModal({
                                type: "folder",
                                parentId: selectedFolder,
                              });
                            }}
                          >
                            <Folder size={16} />
                            New folder
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {showLocalNotice && (
                <div className={s.storageNotice} role="note">
                  <Info size={15} aria-hidden="true" />
                  <span>
                    Notes are saved in this browser and may be lost if browser
                    data is cleared. Connect Google Drive to back them up
                    safely.
                  </span>
                  <div className={s.storageNoticeControls}>
                    {driveConfigured &&
                      (canonicalNotesURL && !localAccess ? (
                        <a
                          className={s.storageNoticeAction}
                          href={canonicalNotesURL}
                        >
                          Connect Google Drive
                        </a>
                      ) : (
                        <button
                          type="button"
                          className={s.storageNoticeAction}
                          disabled={busy}
                          onClick={() => void connect()}
                        >
                          Connect Google Drive
                        </button>
                      ))}
                    <button
                      type="button"
                      className={s.storageNoticeDismiss}
                      aria-label="Dismiss storage notice"
                      onClick={dismissLocalNotice}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              )}

              <div className={s.searchToolbar}>
                <label className={s.search}>
                  <Search size={16} />
                  <input
                    aria-label="Search notes"
                    placeholder="Search notes…"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setLimit(50);
                    }}
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                    >
                      <X size={14} />
                    </button>
                  )}
                </label>
                <select
                  data-simple-hide
                  aria-label="Sort notes"
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                >
                  <option value="recent">Last edited</option>
                  <option value="title">Title A–Z</option>
                  <option value="oldest">Oldest first</option>
                </select>
                <div
                  className={s.viewToggle}
                  aria-label="Library view"
                  data-simple-hide
                >
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={grid}
                    onClick={() => setGrid(true)}
                  >
                    <LayoutGrid size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={!grid}
                    onClick={() => setGrid(false)}
                  >
                    <List size={17} />
                  </button>
                </div>
              </div>

              <div className={s.collectionScroll}>
                {!query && (filter === "all" || !!selectedFolder) && (
                  <div className={s.folderGrid} aria-label="Folders">
                    {snapshot.folders
                      .filter((f) => f.parentId === selectedFolder)
                      .map((f) => (
                        <button
                          type="button"
                          key={f.id}
                          onClick={() => chooseFilter("folder:" + f.id)}
                          className={s.folderCard}
                        >
                          <Folder size={32} strokeWidth={1.3} />
                          <strong>{f.name}</strong>
                          <span>
                            {(() => {
                              const count = snapshot.notes.filter(
                                (n) =>
                                  n.view.state !== "trashed" &&
                                  n.view.descriptor.folderId === f.id
                              ).length;
                              return `${count} ${count === 1 ? "note" : "notes"}`;
                            })()}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
                {selectedFolder && (
                  <button
                    type="button"
                    className={s.textButton}
                    onClick={() => {
                      const parent = snapshot.folders.find(
                        (f) => f.id === selectedFolder
                      )?.parentId;
                      chooseFilter(parent ? "folder:" + parent : "all");
                    }}
                  >
                    ← Back to{" "}
                    {snapshot.folders.find(
                      (f) =>
                        f.id ===
                        snapshot.folders.find((f) => f.id === selectedFolder)
                          ?.parentId
                    )?.name || "all notes"}
                  </button>
                )}

                {filtered.length ? (
                  <>
                    <div className={grid ? s.noteGrid : s.noteList}>
                      {filtered.slice(0, limit).map((n) => (
                        <NoteCard
                          key={n.id}
                          note={n}
                          library={library}
                          grid={grid}
                          folder={
                            snapshot.folders.find(
                              (f) => f.id === n.view.descriptor.folderId
                            )?.name
                          }
                          onOpen={() => void run(() => open(n.id))}
                          onFavorite={() =>
                            void run(() =>
                              library.mutate(n.id, (d) => {
                                d.extensions.favorite = !d.extensions.favorite;
                              })
                            )
                          }
                          onMenu={() => setModal({ type: "manage", id: n.id })}
                        />
                      ))}
                    </div>
                    {filtered.length > limit && (
                      <button
                        type="button"
                        className={s.loadMore}
                        onClick={() => setLimit((value) => value + 50)}
                      >
                        Show next 50 · {limit} of {filtered.length}
                      </button>
                    )}
                  </>
                ) : (
                  <div className={s.empty}>
                    <div className={s.emptyIcon}>
                      {filter === "trash" ? (
                        <Trash2 size={26} />
                      ) : query ? (
                        <Search size={26} />
                      ) : selectedFolder ? (
                        <Folder size={28} />
                      ) : (
                        <FileText size={27} />
                      )}
                    </div>
                    <h2>
                      {query
                        ? "No notes found"
                        : filter === "trash"
                          ? "Trash is empty"
                          : "No notes yet"}
                    </h2>
                    <p data-simple-text="secondary">
                      {query
                        ? "Try a different search term."
                        : filter === "trash"
                          ? "Deleted notes appear here until you restore them."
                          : "Notes are saved automatically on this device."}
                    </p>
                    {!query && filter !== "trash" && (
                      <div className={s.emptyActions}>
                        <button
                          type="button"
                          className={s.primary}
                          disabled={busy || !snapshot.ready}
                          onClick={() =>
                            void run(async () =>
                              open(
                                await library.create(
                                  "Untitled note",
                                  "notebook",
                                  selectedFolder
                                )
                              )
                            )
                          }
                        >
                          <Plus size={17} />
                          <SimpleSwap simple={<>New note</>}>
                            Create a note
                          </SimpleSwap>
                        </button>
                        {effectiveStorageMode === "local" &&
                          driveConfigured &&
                          (canonicalNotesURL && !localAccess ? (
                            <a
                              className={s.textButton}
                              href={canonicalNotesURL}
                            >
                              Connect Google Drive to sync across devices
                            </a>
                          ) : (
                            <button
                              type="button"
                              className={s.textButton}
                              disabled={busy}
                              onClick={() => void connect()}
                            >
                              Connect Google Drive to sync across devices
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <input
        ref={importInput}
        className={s.hidden}
        type="file"
        accept=".sylfnote"
        aria-label="Choose a portable Notes archive"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void run(async () => {
            await leave.current?.();
            if (file.size > 256 * 1024 * 1024)
              throw new Error("Choose an archive smaller than 256 MiB.");
            const result = await importNotes(
              library.repository,
              new Uint8Array(await file.arrayBuffer())
            );
            if (result.state === "read-only") throw new Error(result.reason);
            await library.refresh();
          });
        }}
      />
      <input
        ref={imageInput}
        className={s.hidden}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label="Choose image to import"
        onChange={(event) => {
          const image = event.target.files?.[0];
          event.target.value = "";
          if (!image) return;
          void run(async () => {
            await leave.current?.();
            const id = await library.importImage(image, selectedFolder);
            await open(id);
          });
        }}
      />
      <input
        ref={pdfInput}
        className={s.hidden}
        type="file"
        accept="application/pdf,.pdf"
        aria-label="Choose PDF file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void run(async () => {
            await leave.current?.();
            if (file.size > 50 * 1024 * 1024)
              throw new Error("Choose a PDF up to 50 MiB.");
            const { inspectPdf } = await import("@/lib/notes/pdf-reader"),
              bytes = new Uint8Array(await file.arrayBuffer()),
              pages = await inspectPdf(bytes, library.session.signal);
            const id = await library.importPdf(
              bytes,
              pages,
              file.name,
              selectedFolder
            );
            await open(id);
          });
        }}
      />

      {modal && (
        <NotesActions
          key={`${modal.type}:${modal.id || "new"}`}
          library={library}
          modal={modal}
          subjects={subjects}
          storageMode={effectiveStorageMode}
          connection={activeConnection}
          driveConfigured={driveConfigured}
          canonicalNotesURL={canonicalNotesURL}
          localAccess={localAccess}
          calmStatus={calmStatus}
          onConnect={connect}
          onDisconnect={async () => {
            await leave.current?.();
            await disconnectDrive();
            if (documentId && params.get("library")) {
              const nextParams = new URLSearchParams();
              nextParams.set("document", documentId);
              if (pageId) nextParams.set("page", pageId);
              selectURL(`/notes?${nextParams.toString()}`);
            }
          }}
          onSyncNow={() => library.retrySync()}
          onClose={() => setModal(undefined)}
          onResolved={() => {
            leave.current = undefined;
            setEditorGeneration((value) => value + 1);
          }}
          onOpen={open}
          onError={onError}
        />
      )}
    </div>
  );
}

function NoteCard({
  note,
  library,
  grid,
  folder,
  onOpen,
  onFavorite,
  onMenu,
}: {
  note: NoteSummary;
  library: NotesLibrary;
  grid: boolean;
  folder?: string;
  onOpen: () => void;
  onFavorite: () => void;
  onMenu: () => void;
}) {
  const descriptor = note.view.descriptor,
    notebook = descriptor.kind === "notebook",
    image = descriptor.assets?.find((a) => a.mediaType.startsWith("image/")),
    inkPage = descriptor.pages.find(
      (p) =>
        !p.extensions.archived &&
        descriptor.streams.some(
          (st) =>
            (st.streamId === p.streamId ||
              st.streamId === p.extensions.inkStreamId) &&
            st.adapter === "sylf-ink/1"
        )
    );
  return (
    <article className={s.noteCard} data-grid={grid}>
      <button
        type="button"
        className={s.cardOpen}
        onClick={onOpen}
        aria-label={`Open ${descriptor.title}`}
      >
        <div
          className={`${s.documentPreview} ${notebook ? s.notebookPreview : ""}`}
          aria-hidden="true"
        >
          {descriptor.kind === "pdf" && descriptor.pages[0] ? (
            <Suspense fallback={<FileText size={28} />}>
              <PdfThumbnail
                library={library}
                note={note}
                pageId={
                  descriptor.pages.find((p) => !p.extensions.archived)
                    ?.pageId || descriptor.pages[0].pageId
                }
              />
            </Suspense>
          ) : image ? (
            <Suspense fallback={<ImagePlus size={25} />}>
              <ImageThumbnail
                library={library}
                documentId={note.id}
                assetId={image.assetId}
              />
            </Suspense>
          ) : inkPage ? (
            <Suspense fallback={<BookOpen size={28} />}>
              <InkThumbnail
                library={library}
                note={note}
                pageId={inkPage.pageId}
                size={240}
                preview={note.preview}
              />
            </Suspense>
          ) : (
            <>
              <span className={s.previewHeading}>{descriptor.title}</span>
              {note.preview ? (
                <p>{note.preview}</p>
              ) : (
                <div className={s.previewLines}>
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </>
          )}
        </div>
        <div className={s.cardText}>
          <h3>{descriptor.title}</h3>
          <p data-simple-text="secondary">
            {folder ||
              (descriptor.kind === "pdf"
                ? `PDF · ${descriptor.pages.filter((p) => !p.extensions.archived).length} pages`
                : notebook
                  ? `${descriptor.pages.length} ${descriptor.pages.length === 1 ? "page" : "pages"}`
                  : "Note")}
            <span>·</span>
            {new Date(note.updatedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
          </p>
          {note.view.state === "conflict" && (
            <small>Versions need review</small>
          )}
        </div>
      </button>
      <div className={s.cardActions} data-simple-hide>
        <button
          type="button"
          aria-label={`${descriptor.extensions.favorite ? "Unfavorite" : "Favorite"} ${descriptor.title}`}
          aria-pressed={!!descriptor.extensions.favorite}
          onClick={onFavorite}
        >
          <Star
            size={15}
            fill={descriptor.extensions.favorite ? "currentColor" : "none"}
          />
        </button>
        <button
          type="button"
          aria-label={`Details for ${descriptor.title}`}
          onClick={onMenu}
        >
          <MoreHorizontal size={17} />
        </button>
      </div>
    </article>
  );
}
