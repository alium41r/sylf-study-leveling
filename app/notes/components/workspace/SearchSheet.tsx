"use client";
// Search a PDF's words, page by page, through the document the pages already have open (pdf-engine `withDocument`), so searching
// never opens the file a second time. Results are ordered by document page and highlight the matched term.
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Icon } from "@/app/components/pdf-reader/ReaderToolbar";
import type { PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import type { NotesLibrary } from "@/lib/notes/library";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import s from "./Workspace.module.css";

type Page = DocumentDescriptor["pages"][number];
interface SearchHit { pageId: string; pageIndex: number; excerpt: string; matches: number }

function HighlightedExcerpt({ excerpt, query }: { excerpt: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{excerpt}</>;
  const lower = excerpt.toLocaleLowerCase(), target = needle.toLocaleLowerCase();
  const idx = lower.indexOf(target);
  if (idx < 0) return <>{excerpt}</>;
  return (
    <>
      {excerpt.slice(0, idx)}
      <mark className={s.searchMark}>{excerpt.slice(idx, idx + needle.length)}</mark>
      {excerpt.slice(idx + needle.length)}
    </>
  );
}

export default function SearchSheet({ library, pages, sources, onPage, onClose, onError }: {
  library: NotesLibrary;
  pages: Page[];
  sources: Map<string, PdfSource> | null;
  onPage(pageId: string): void;
  onClose(): void;
  onError(message: string): void;
}) {
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [state, setState] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const search = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setState("");
      setSearchedQuery("");
      return;
    }
    if (!sources || sources.size === 0) {
      setState("Opening PDF… try again in a moment.");
      return;
    }
    setHits([]);
    setSearchedQuery(trimmed);
    setState("Searching…");
    const results: SearchHit[] = [];
    let partial = false;
    try {
      const { searchPdf } = await import("@/lib/notes/pdf-reader");
      for (const [assetId, source] of sources) {
        // cleanup: false keeps live rendering PDFPageProxy fonts/resources intact on the shared document.
        const found = await source.withDocument((doc) =>
          searchPdf(
            doc,
            trimmed,
            AbortSignal.any([controller.signal, library.session.signal]),
            (page, total) => setState(`Searching ${page} of ${total}…`),
            { cleanup: false },
          ),
        );
        for (const hit of found.hits) {
          for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
            const page = pages[pageIndex];
            if (page.originalAssetId === assetId && page.sourcePage === hit.sourcePage) {
              results.push({ pageId: page.pageId, pageIndex, excerpt: hit.excerpt, matches: hit.matches });
            }
          }
        }
        if (found.limited) partial = true;
      }
      if (controller.signal.aborted) return;
      results.sort((a, b) => a.pageIndex - b.pageIndex);
      setHits(results);
      if (results.length === 0) {
        setState(partial ? "No matches found · some pages have no readable text" : "No matches found");
      } else {
        const totalMatches = results.reduce((sum, r) => sum + r.matches, 0);
        setState(`${totalMatches} ${totalMatches === 1 ? "match" : "matches"} on ${results.length} ${results.length === 1 ? "page" : "pages"}${partial ? " · partial text" : ""}`);
      }
    } catch (error) {
      if (!controller.signal.aborted) { setState(""); onError((error as Error).message); }
    }
  };
  return (
    <aside className={s.sheet} aria-label="Search">
      <div className={s.sheetHead}>
        <span>Search PDF</span>
        <Icon label="Close search" icon={<X size={17} aria-hidden />} onClick={onClose} />
      </div>
      <div className={s.sheetBody}>
        <form className={s.search} role="search" onSubmit={(event) => { event.preventDefault(); void search(); }}>
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}
            aria-label="Search this PDF"
            placeholder="Find words in PDF…"
            maxLength={200}
          />
          <Icon label="Search" icon={<Search size={17} aria-hidden />} type="submit" />
        </form>
        {state ? <p className={s.hint} role="status">{state}</p> : null}
        <ol className={s.hits}>
          {hits.map((hit, i) => (
            <li key={`${hit.pageId}:${i}`}>
              <button
                type="button"
                onClick={() => {
                  onPage(hit.pageId);
                  if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) onClose();
                }}
              >
                <strong>Page {hit.pageIndex + 1}</strong>
                {hit.matches > 1 ? <span className={s.hitCount}>{hit.matches}</span> : null}
                <span className={s.hitExcerpt}><HighlightedExcerpt excerpt={hit.excerpt} query={searchedQuery} /></span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
