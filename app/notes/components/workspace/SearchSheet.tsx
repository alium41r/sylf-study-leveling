"use client";
// Search a PDF's words, page by page, through the document the pages already have open (pdf-engine `withDocument`), so searching
// never opens the file a second time. Results go to their page.
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Icon } from "@/app/components/pdf-reader/ReaderToolbar";
import type { PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import type { NotesLibrary } from "@/lib/notes/library";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import s from "./Workspace.module.css";

type Page = DocumentDescriptor["pages"][number];

export default function SearchSheet({ library, pages, sources, onPage, onClose, onError }: {
  library: NotesLibrary;
  pages: Page[];
  sources: Map<string, PdfSource> | null;
  onPage(pageId: string): void;
  onClose(): void;
  onError(message: string): void;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [hits, setHits] = useState<{ pageId: string; excerpt: string }[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const search = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    if (!query.trim() || !sources) return;
    setHits([]);
    setState("Searching…");
    const results: { pageId: string; excerpt: string }[] = [];
    let partial = false;
    try {
      const { searchPdf } = await import("@/lib/notes/pdf-reader");
      for (const [assetId, source] of sources) {
        const found = await source.withDocument((doc) => searchPdf(doc, query, AbortSignal.any([controller.signal, library.session.signal]), (page, total) => setState(`Searching ${page} of ${total}…`)));
        for (const hit of found.hits) for (const page of pages.filter((p) => p.originalAssetId === assetId && p.sourcePage === hit.sourcePage)) results.push({ pageId: page.pageId, excerpt: hit.excerpt });
        if (found.limited) partial = true;
      }
      if (controller.signal.aborted) return;
      setHits(results);
      setState(`${results.length} ${results.length === 1 ? "page" : "pages"}${partial ? " · some pages have no readable text" : ""}`);
    } catch (error) {
      if (!controller.signal.aborted) { setState(""); onError((error as Error).message); }
    }
  };
  return (
    <aside className={s.sheet} aria-label="Search">
      <div className={s.sheetHead}>
        <span>Search</span>
        <Icon label="Close search" icon={<X size={17} aria-hidden />} onClick={onClose} />
      </div>
      <div className={s.sheetBody}>
        <form className={s.search} role="search" onSubmit={(event) => { event.preventDefault(); void search(); }}>
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search this PDF" placeholder="Search" maxLength={200} />
          <Icon label="Search" icon={<Search size={17} aria-hidden />} type="submit" />
        </form>
        <p className={s.hint} role="status">{state}</p>
        <ol className={s.hits}>
          {hits.map((hit, i) => {
            const index = pages.findIndex((p) => p.pageId === hit.pageId);
            return <li key={`${hit.pageId}:${i}`}><button type="button" onClick={() => onPage(hit.pageId)}><strong>{index + 1}</strong> · {hit.excerpt}</button></li>;
          })}
        </ol>
      </div>
    </aside>
  );
}
