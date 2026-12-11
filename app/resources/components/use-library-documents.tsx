"use client";
// A subject's published documents in one Resources section, from the list API. Shared by the subject and paper screens.
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-transport";
import type { LibraryDocument } from "@/lib/resources/papers";
import type { ResourceSectionId } from "@/lib/resources/catalog";

export type LibraryLoad = { state: "loading" } | { state: "error" } | { state: "ready"; documents: LibraryDocument[] };

export const readerHref = (id: string) => `/resources/read/${id}`;

export function useLibraryDocuments(section: ResourceSectionId, subjectCode: string): { load: LibraryLoad; retry: () => void } {
  const [load, setLoad] = useState<LibraryLoad>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const query = new URLSearchParams({ section, subject: subjectCode });
    apiFetch(`/api/resources/documents?${query}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { documents: LibraryDocument[] };
        if (live) setLoad({ state: "ready", documents: body.documents });
      })
      .catch(() => live && setLoad({ state: "error" }));
    return () => {
      live = false;
    };
  }, [section, subjectCode, attempt]);
  const retry = useCallback(() => {
    setLoad({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return { load, retry };
}

export function LoadError({ retry, className, retryClassName }: { retry: () => void; className: string; retryClassName: string }) {
  return (
    <div className={className}>
      <p>
        The list could not be loaded.{" "}
        <button type="button" className={retryClassName} onClick={retry}>
          Try again
        </button>
      </p>
    </div>
  );
}
