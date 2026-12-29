"use client";
// Every page of the document as a small picture, to jump to, with the page in view's actions: add a page after it, copy it, move it,
// turn a PDF page, take it out (it is kept, and can be put back from the removed pages). Thumbnails draw only once scrolled into
// the sheet, one at a time (InkThumbnail, PdfThumbnail), and the sheet shows the pages around the one in view first.
import { lazy, Suspense, useState } from "react";
import { ArrowDown, ArrowUp, Copy, FilePlus2, RotateCcw, RotateCw, Trash2, X } from "lucide-react";
import { Icon } from "@/app/components/pdf-reader/ReaderToolbar";
import type { PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import { displayedPageSize } from "@/lib/notes/pdf";
import type { NotesLibrary, NoteSummary } from "@/lib/notes/library";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import s from "./Workspace.module.css";

const InkThumbnail = lazy(() => import("../InkThumbnail"));
const PdfThumbnail = lazy(() => import("../PdfThumbnail"));
type Page = DocumentDescriptor["pages"][number];
const SHOWN = 60;

export interface PageActions {
  add(): void;
  copy(): void;
  move(direction: -1 | 1): void;
  rotate?: () => void;
  remove(): void;
  restore(pageId: string): void;
}

export default function PagesSheet({ library, note, pdf, pages, removed, current, pdfSources, onPage, onClose, actions, locked }: {
  library: NotesLibrary;
  note: NoteSummary;
  pdf: boolean;
  pages: Page[];
  removed: Page[];
  current: number;
  pdfSources?: Map<string, PdfSource> | null;
  onPage(index: number): void;
  onClose(): void;
  actions: PageActions;
  locked: boolean;
}) {
  const [showRemoved, setShowRemoved] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const showingRemoved = showRemoved && removed.length > 0;
  const safeCurrent = Math.max(0, Math.min(current, Math.max(0, pages.length - 1)));
  const start = Math.max(0, Math.min(safeCurrent - Math.floor(limit / 2), pages.length - limit));
  const shown = pages.slice(start, start + limit);
  return (
    <aside className={s.sheet} aria-label="Pages">
      <div className={s.sheetHead}>
        <span>{showingRemoved ? `Removed pages (${removed.length})` : `Pages (${pages.length})`}</span>
        <Icon label="Close pages" icon={<X size={17} aria-hidden />} onClick={onClose} />
      </div>
      <div className={s.sheetBody}>
        {!showingRemoved ? (
          <>
            <div className={s.pageActions} role="toolbar" aria-label={`Page ${safeCurrent + 1}`}>
              <Icon label="Add a page after this one" icon={<FilePlus2 size={17} aria-hidden />} onClick={actions.add} disabled={locked} />
              <Icon label="Copy this page" icon={<Copy size={17} aria-hidden />} onClick={actions.copy} disabled={locked} />
              <Icon label="Move this page up" icon={<ArrowUp size={17} aria-hidden />} onClick={() => actions.move(-1)} disabled={locked || safeCurrent <= 0} />
              <Icon label="Move this page down" icon={<ArrowDown size={17} aria-hidden />} onClick={() => actions.move(1)} disabled={locked || safeCurrent >= pages.length - 1} />
              {actions.rotate ? <Icon label="Turn this page" icon={<RotateCw size={17} aria-hidden />} onClick={actions.rotate} disabled={locked} /> : null}
              <Icon label="Remove this page" icon={<Trash2 size={17} aria-hidden />} onClick={actions.remove} disabled={locked || pages.length <= 1} />
            </div>
            <ol className={s.thumbs} start={start + 1}>
              {shown.map((page, i) => {
                const index = start + i;
                const dims = pdf ? displayedPageSize(page) : { width: page.width, height: page.height };
                return (
                  <li key={page.pageId}>
                    <button type="button" className={s.thumb} aria-current={index === safeCurrent ? "page" : undefined} aria-label={`Page ${index + 1}`} onClick={() => onPage(index)}>
                      <span className={s.thumbFrame}>
                        <Suspense fallback={<span style={{ display: "block", width: "100%", aspectRatio: `${dims.width} / ${dims.height}` }} />}>
                          {pdf ? (
                            <PdfThumbnail
                              library={library}
                              note={note}
                              pageId={page.pageId}
                              size={92}
                              source={page.originalAssetId ? pdfSources?.get(page.originalAssetId) ?? null : null}
                            />
                          ) : (
                            <InkThumbnail library={library} note={note} pageId={page.pageId} size={92} />
                          )}
                        </Suspense>
                      </span>
                      <span aria-hidden>{index + 1}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {pages.length > limit ? <button type="button" className={s.hintBtn} onClick={() => setLimit((n) => n + SHOWN)}>Show more pages</button> : null}
            {removed.length ? <button type="button" className={s.hintBtn} onClick={() => setShowRemoved(true)}>Removed pages ({removed.length})</button> : null}
          </>
        ) : (
          <>
            <ol className={s.thumbs}>
              {removed.map((page, i) => (
                <li key={page.pageId}>
                  <button type="button" className={s.thumb} aria-label={`Restore removed page ${i + 1}`} title="Put this page back" disabled={locked} onClick={() => actions.restore(page.pageId)}>
                    <span className={s.thumbFrame} style={{ aspectRatio: `${page.width} / ${page.height}` }}><RotateCcw size={20} aria-hidden /></span>
                    <span>Restore {i + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.hintBtn} onClick={() => setShowRemoved(false)}>Back to pages</button>
          </>
        )}
      </div>
    </aside>
  );
}
