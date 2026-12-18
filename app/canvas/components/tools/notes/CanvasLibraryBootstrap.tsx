"use client";
// The only file of the canvas that reaches the notes engine (NotesLibrary, yjs, the local replica). CanvasNotesLibrary loads it with
// import(), and only once a notes window (or an import) asks for the library, so none of this is in the /canvas first-load chunk.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { useNotesLibraryBootstrap } from "@/app/notes/hooks/useNotesLibraryBootstrap";
import type { LiveLibrary } from "./CanvasNotesLibrary";

/** Mounts the bootstrap. Renders nothing; publishes its state upward. */
export default function CanvasLibraryBootstrap({ publish }: { publish: (live: LiveLibrary) => void }) {
  const { user, isLoading, refreshStats } = useAuth();
  const ownerId = user ? String(user.id) : "";
  const [retry, setRetry] = useState(0);
  const { library, opening, error, owner } = useNotesLibraryBootstrap({ ownerId, retry });
  const ownsLibrary = !!library && library.session.ownerId === ownerId && !library.session.signal.aborted;
  const revalidated = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!library?.session.signal.aborted || !ownerId || revalidated.current === library.session.epoch) return;
    revalidated.current = library.session.epoch;
    let cancelled = false;
    void refreshStats().then(() => {
      if (!cancelled && owner.current === ownerId) setRetry((value) => value + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [library, ownerId, refreshStats, owner]);
  const locked = !ownsLibrary && !!library?.session.signal.aborted;
  const doRetry = useCallback(() => setRetry((value) => value + 1), []);
  useEffect(() => {
    publish({
      library,
      ownsLibrary,
      opening: isLoading || (opening && !ownsLibrary),
      error,
      signedOut: !isLoading && !user,
      locked,
      connect: !!ownerId && !opening && !library && !error && !locked,
      retry: doRetry,
    });
  }, [publish, library, ownsLibrary, opening, isLoading, error, user, locked, doRetry, ownerId]);
  return null;
}
