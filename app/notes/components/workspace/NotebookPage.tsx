"use client";
// One notebook page in the stack, as Sylf Native's NoteEditor draws it: a background (its paper, or a picture), its text layer (the
// body and any boxes and pictures placed on it), and its ink above. Only the page being typed on runs editors; the others draw their
// text statically. The paper and ink cover only the part of the page on screen (`cut`), so a deep zoom costs what one screen costs.
import { memo, useRef, useSyncExternalStore, type ReactNode } from "react";
import InkCanvas from "@/app/components/pdf-reader/InkCanvas";
import PaperCanvas from "@/app/components/pdf-reader/PaperCanvas";
import type { InkPaper } from "@/lib/notes/ink";
import type { Box, InkToolState } from "@/lib/notes/reader";
import type { TextBox } from "@/lib/notes/text-boxes";
import type { NotesLibrary } from "@/lib/notes/library";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import type { OpenPage } from "./page-sources";
import PageImage from "../PageImage";
import StaticText from "./StaticText";
import { samePageProps } from "./same-page";
import s from "./Workspace.module.css";

type Page = DocumentDescriptor["pages"][number];
const NO_BOXES: TextBox[] = [];

export interface NotebookPageProps {
  library: NotesLibrary;
  documentId: string;
  page: Page;
  row: Box;
  cut: { x: number; y: number; width: number; height: number };
  scale: number;
  open: OpenPage | undefined;
  failure: string | undefined;
  paper: InkPaper;
  /** Write: the pen and fingers write. Type: the page's text takes them, and only the typing page runs editors. */
  mode: "type" | "write";
  typing: boolean;
  tool: InkToolState;
  selection: string[];
  onSelection(pageId: string, ids: string[]): void;
  onPan(dx: number, dy: number): void;
  onPanEnd(): void;
  onPagePinch(phase: "start" | "move" | "end", scale: number, x: number, y: number): void;
  /** Writing surface density: 1 while a pinch shows the page scaled. */
  density?: number;
  onPenSeen(): void;
  onActivate(pageId: string): void;
  displayColor?(color: string): string;
  /** The typing page's boxes, each with its editor: given only while this page is being typed on. */
  renderBoxes?(page: Page, boxes: TextBox[], open: OpenPage): ReactNode;
}

/** The boxes on a page, read from its text layer, kept until they change. */
function useBoxes(open: OpenPage | undefined) {
  const cache = useRef<{ open?: OpenPage; boxes: TextBox[] }>({ boxes: NO_BOXES });
  return useSyncExternalStore(
    (listener) => {
      const map = open?.text?.boxes.map;
      if (!map) return () => undefined;
      const changed = () => { cache.current = { open: undefined, boxes: NO_BOXES }; listener(); };
      map.observe(changed);
      return () => map.unobserve(changed);
    },
    () => {
      if (cache.current.open !== open) {
        let boxes = NO_BOXES;
        try { boxes = open?.text?.boxes.boxes() ?? NO_BOXES; } catch { boxes = NO_BOXES; }
        cache.current = { open, boxes };
      }
      return cache.current.boxes;
    },
    () => NO_BOXES,
  );
}

function NotebookPage(p: NotebookPageProps) {
  const { page, row, cut, scale, open } = p;
  const boxes = useBoxes(open);
  const background = typeof page.extensions.backgroundAssetId === "string" ? page.extensions.backgroundAssetId : null;
  const camera = { x: cut.x / scale, y: cut.y / scale, zoom: scale };
  const dark = isDark(p.paper.color);
  const writing = p.mode === "write";
  return (
    <div
      className={s.page}
      style={{ top: row.top, left: row.left, width: row.width, height: row.height, background: p.paper.color }}
      data-page-id={page.pageId}
      data-typing={p.typing || undefined}
      data-testid="notes-page"
      aria-busy={!open && !p.failure}
      onPointerDownCapture={() => p.onActivate(page.pageId)}
    >
      {cut.width && cut.height ? (
        <div className={s.slice} style={{ left: cut.x, top: cut.y }}>
          <PaperCanvas paper={p.paper} pageWidth={page.width} pageHeight={page.height} camera={camera} width={cut.width} height={cut.height} />
        </div>
      ) : null}
      <div className={s.plane} style={{ width: page.width, height: page.height, transform: `scale(${scale})`, color: dark ? "#f2f2f2" : "#242830", ["--notes-page-zoom" as string]: scale }} data-writing={writing || undefined}>
        {background ? <div className={s.pageBackground}><PageImage library={p.library} documentId={p.documentId} assetId={background} background /></div> : null}
        {open?.text ? (
          p.typing && p.renderBoxes ? p.renderBoxes(page, boxes, open) : boxes.filter((box) => !box.removed).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((box) => (
            <div key={box.id} className={s.staticBox} style={{ left: box.x, top: box.y, width: box.width, ...(box.kind === "image" ? { height: box.height } : { minHeight: box.height }) }}>
              {box.kind === "image" && box.assetId ? <PageImage library={p.library} documentId={p.documentId} assetId={box.assetId} /> : <StaticText doc={open.text!.stream.doc} fragment={box.id} dark={dark} library={p.library} documentId={p.documentId} />}
            </div>
          ))
        ) : null}
      </div>
      {open && cut.width && cut.height ? (
        <div className={`${s.slice} ${s.inkSlice}`} style={{ left: cut.x, top: cut.y, pointerEvents: writing ? "auto" : "none" }} data-ink-layer>
          <InkCanvas
            scene={open.scene}
            camera={camera}
            width={cut.width}
            height={cut.height}
            tool={p.tool}
            mode={writing ? "write" : "read"}
            selection={p.selection}
            onSelection={(ids) => p.onSelection(page.pageId, ids)}
            onPan={p.onPan}
            onPanEnd={p.onPanEnd}
            onPagePinch={p.onPagePinch}
            onPenSeen={p.onPenSeen}
            displayColor={p.displayColor}
            density={p.density}
          />
        </div>
      ) : null}
      {p.failure ? <p className={s.pageFailure} role="alert">{p.failure}</p> : !open ? <span className={s.pageOpening} aria-hidden /> : null}
    </div>
  );
}

function isDark(hex: string) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (rgb.some(Number.isNaN)) return false;
  return (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) / 255 < 0.45;
}

export default memo(NotebookPage, samePageProps);
