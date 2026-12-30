"use client";
// The Notes library's open/close lifecycle for one signed-in owner, shared by the Notes page and the Workspace canvas. It owns the
// bootstrap (local-first browser replica, optional Drive connection state, empty-device handoff) and disposes the library when the
// owner or retry changes.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import {
  NotesLibrary,
  type NotesCloudConnection,
  type NotesStorageMode,
} from "@/lib/notes/library";
import {
  alternateNotesURL,
  freshDeploymentNotesURL,
} from "@/lib/notes/connection-location";
import type { NotesSubject } from "@/app/notes/components/NotesActions";

export const notesMessage = (error: unknown) =>
  error instanceof Error
    ? {
        AUTH: "Reconnect the original Google Drive account. Your local notes are retained.",
        NETWORK: "Notes could not reach its storage service. Your local changes are retained.",
        QUOTA: "Cloud storage is full. Free space in Drive, then retry.",
        THROTTLE: "Drive is busy. Notes will retry after a short pause.",
      }[error.message] || error.message
    : "Notes could not finish this operation.";

export interface NotesLibraryBootstrapOptions {
  ownerId: string;
  /** Bump to reopen the library. */
  retry: number;
  headerRecoveryFor?: string;
  /** Runs (in a microtask) whenever the owner/retry changes, before the library reopens: reset caller-owned UI state here. */
  onReset?: () => void;
  /** When given, the optional subject associations are loaded after the library opens (never blocking it). */
  onSubjects?: (subjects: NotesSubject[]) => void;
}

export function useNotesLibraryBootstrap({
  ownerId,
  retry,
  headerRecoveryFor,
  onReset,
  onSubjects,
}: NotesLibraryBootstrapOptions) {
  const owner = useRef(ownerId);
  const reset = useRef(onReset);
  const subjectsSink = useRef(onSubjects);
  useLayoutEffect(() => {
    owner.current = ownerId;
    reset.current = onReset;
    subjectsSink.current = onSubjects;
  });
  const [library, setLibrary] = useState<NotesLibrary>(),
    [storageMode, setStorageMode] = useState<NotesStorageMode>("local"),
    [connection, setConnection] = useState<NotesCloudConnection | null>(),
    [configured, setConfigured] = useState(false),
    [driveConfigured, setDriveConfigured] = useState(false),
    [canonicalNotesURL, setCanonicalNotesURL] = useState<string>(),
    [localAccess, setLocalAccess] = useState(false),
    [opening, setOpening] = useState(true),
    [error, setError] = useState(""),
    [internalRetry, setInternalRetry] = useState(0);
  useEffect(() => {
    let disposed = false,
      opened: NotesLibrary | undefined;
    queueMicrotask(() => {
      if (!disposed) {
        setOpening(!!ownerId);
        setError("");
        setConfigured(false);
        setDriveConfigured(false);
        setConnection(undefined);
        setCanonicalNotesURL(undefined);
        setLocalAccess(false);
        reset.current?.();
      }
    });
    if (!ownerId)
      return () => {
        disposed = true;
      };
    void (async () => {
      let emptyDeviceTarget: string | undefined;
      opened = await NotesLibrary.bootstrap(
        ownerId,
        () => !disposed && owner.current === ownerId,
        headerRecoveryFor === ownerId,
        (result) => {
          if (disposed || owner.current !== ownerId) return false;
          const canonical = alternateNotesURL(
            result.notesUrl,
            window.location.href
          );
          setConfigured(result.configured);
          setDriveConfigured(result.driveConfigured ?? result.configured);
          setConnection(result.connection);
          setCanonicalNotesURL(canonical);
          setLocalAccess(result.localAccess === true || !canonical);
          if (result.localAccess === true)
            emptyDeviceTarget = freshDeploymentNotesURL(
              result.notesUrl,
              window.location.href
            );
          return (!canonical || result.localAccess === true) && !!result.connection;
        },
        () => {
          if (disposed || owner.current !== ownerId) return false;
          if (!emptyDeviceTarget) return true;
          window.location.replace(emptyDeviceTarget);
          return false;
        },
        { allowLocalFallback: true }
      );
      if (opened) {
        if (disposed) {
          await opened.dispose();
          return;
        }
        setLibrary(opened);
        setStorageMode(opened.storageMode);
        // Optional subject associations never hold the Notes opening operation.
        if (subjectsSink.current)
          void fetchCachedJSON<NotesSubject[]>("/api/subjects", undefined, {
            ttlMs: 60000,
            onUpdate: (fresh) => {
              if (!disposed)
                subjectsSink.current?.(Array.isArray(fresh) ? fresh : []);
            },
          })
            .then((loaded) => {
              if (!disposed)
                subjectsSink.current?.(Array.isArray(loaded) ? loaded : []);
            })
            .catch(() => {});
      }
    })()
      .catch((error) => {
        if (!disposed) setError(notesMessage(error));
      })
      .finally(() => {
        if (!disposed) setOpening(false);
      });
    return () => {
      disposed = true;
      if (opened) void opened.dispose().catch(() => {});
    };
  }, [ownerId, retry, internalRetry, headerRecoveryFor]);

  const disconnectDrive = useCallback(async () => {
    if (!library || library.storageMode !== "google-drive") return;
    await library.disconnectDrive();
    setInternalRetry((value) => value + 1);
  }, [library]);

  return {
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
  };
}
