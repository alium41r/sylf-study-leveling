"use client";
// A subject's published documents in one Resources section, from the list API. Shared by the subject and paper screens.
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-transport";
import { fetchCachedJSON, readCachedJSON, seedClientCache } from "@/lib/client-data-cache";
import type { LibraryDocument } from "@/lib/resources/papers";
import type { ResourceSectionId } from "@/lib/resources/catalog";

export type LibraryLoad = { state: "loading" } | { state: "error" } | { state: "ready"; documents: LibraryDocument[] };

export const readerHref = (id: string) => `/resources/read/${id}`;

const LIST_CACHE = { ttlMs: 60_000, staleMs: 30 * 60_000 } as const;

/**
 * Reads through the account's client cache. The cache drops an answer whose request began before the signed-in account was
 * bound to it (common on a cold start), so a miss there is read once more directly and the answer kept for next time.
 */
export async function readThrough<T>(url: string, opts: { ttlMs: number; staleMs: number; fresh?: boolean; onUpdate?: (data: T) => void }): Promise<T | null> {
  const cached = await fetchCachedJSON<T>(url, undefined, { ttlMs: opts.ttlMs, staleMs: opts.staleMs, forceFresh: opts.fresh, onUpdate: opts.onUpdate }).catch(() => null);
  if (cached) return cached;
  const response = await apiFetch(url, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => null)) as T | null;
  if (body) seedClientCache(url, body, { url });
  return body;
}
const listUrl = (section: ResourceSectionId, subjectCode: string) => `/api/resources/documents?${new URLSearchParams({ section, subject: subjectCode })}`;

function cached(section: ResourceSectionId, subjectCode: string): LibraryLoad {
  const hit = readCachedJSON<{ documents: LibraryDocument[] }>(listUrl(section, subjectCode), LIST_CACHE);
  return hit ? { state: "ready", documents: hit.documents } : { state: "loading" };
}

/**
 * The list is kept in the signed-in account's client cache (cleared on sign-out), so going back to a subject or paper paints at
 * once from memory while a quiet refresh runs; the subject and paper screens share one copy.
 */
export function useLibraryDocuments(section: ResourceSectionId, subjectCode: string): { load: LibraryLoad; retry: () => void } {
  const [load, setLoad] = useState<LibraryLoad>(() => cached(section, subjectCode));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const url = listUrl(section, subjectCode);
    const show = (body: { documents: LibraryDocument[] } | null) => {
      if (!live) return;
      setLoad((previous) => (body ? { state: "ready", documents: body.documents } : previous.state === "ready" ? previous : { state: "error" }));
    };
    void readThrough<{ documents: LibraryDocument[] }>(url, { ...LIST_CACHE, fresh: attempt > 0, onUpdate: show }).then(show);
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
