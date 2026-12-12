"use client";
// Every page of the document as a small picture, to jump to, with the page in view's actions: add a page after it, copy it, move it,
// turn a PDF page, take it out (it is kept, and can be put back from the removed pages). Thumbnails draw only once scrolled into
// the sheet, one at a time (InkThumbnail, PdfThumbnail), and the sheet shows the pages around the one in view first.
import { lazy, Suspense, useState } from "react";
import { ArrowDown, ArrowUp, Copy, FilePlus2, RotateCcw, RotateCw, Trash2, X } from "lucide-react";
import { Icon } from "@/app/components/pdf-reader/ReaderToolbar";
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

export default function PagesSheet({ library, note, pdf, pages, removed, current, onPage, onClose, actions, locked }: {
  library: NotesLibrary;
  note: NoteSummary;
  pdf: boolean;
  pages: Page[];
  removed: Page[];
  current: number;
  onPage(index: number): void;
  onClose(): void;
  actions: PageActions;
  locked: boolean;
}) {
  const [showRemoved, setShowRemoved] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const start = Math.max(0, Math.min(current - Math.floor(limit / 2), pages.length - limit));
  const shown = pages.slice(start, start + limit);
  const Thumb = pdf ? PdfThumbnail : InkThumbnail;
  return (
    <aside className={s.sheet} aria-label="Pages">
      <div className={s.sheetHead}>
        <span>{showRemoved ? `Removed pages (${removed.length})` : `Pages (${pages.length})`}</span>
        <Icon label="Close pages" icon={<X size={17} aria-hidden />} onClick={onClose} />
      </div>
      <div className={s.sheetBody}>
        {!showRemoved ? (
          <>
            <div className={s.pageActions} role="toolbar" aria-label={`Page ${current + 1}`}>
              <Icon label="Add a page after this one" icon={<FilePlus2 size={17} aria-hidden />} onClick={actions.add} disabled={locked} />
              <Icon label="Copy this page" icon={<Copy size={17} aria-hidden />} onClick={actions.copy} disabled={locked} />
              <Icon label="Move this page up" icon={<ArrowUp size={17} aria-hidden />} onClick={() => actions.move(-1)} disabled={locked || current <= 0} />
              <Icon label="Move this page down" icon={<ArrowDown size={17} aria-hidden />} onClick={() => actions.move(1)} disabled={locked || current >= pages.length - 1} />
              {actions.rotate ? <Icon label="Turn this page" icon={<RotateCw size={17} aria-hidden />} onClick={actions.rotate} disabled={locked} /> : null}
              <Icon label="Remove this page" icon={<Trash2 size={17} aria-hidden />} onClick={actions.remove} disabled={locked || pages.length <= 1} />
            </div>
            <ol className={s.thumbs} start={start + 1}>
              {shown.map((page, i) => {
                const index = start + i;
                return (
                  <li key={page.pageId}>
                    <button type="button" className={s.thumb} aria-current={index === current ? "page" : undefined} aria-label={`Page ${index + 1}`} onClick={() => onPage(index)}>
                      <span className={s.thumbFrame}>
                        <Suspense fallback={<span style={{ display: "block", width: "100%", aspectRatio: `${page.width} / ${page.height}` }} />}>
                          <Thumb library={library} note={note} pageId={page.pageId} size={92} />
                        </Suspense>
                      </span>
                      <span aria-hidden>{index + 1}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {pages.length > limit ? <button type="button" className={s.hint} onClick={() => setLimit((n) => n + SHOWN)}>Show more pages</button> : null}
            {removed.length ? <button type="button" className={s.hint} onClick={() => setShowRemoved(true)}>Removed pages ({removed.length})</button> : null}
          </>
        ) : (
          <>
            <ol className={s.thumbs}>
              {removed.map((page) => (
                <li key={page.pageId}>
                  <button type="button" className={s.thumb} aria-label="Put this page back" title="Put this page back" disabled={locked} onClick={() => actions.restore(page.pageId)}>
                    <span className={s.thumbFrame}><RotateCcw size={22} aria-hidden /></span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.hint} onClick={() => setShowRemoved(false)}>Back to pages</button>
          </>
        )}
      </div>
    </aside>
  );
}
