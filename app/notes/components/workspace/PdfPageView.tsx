"use client";
// One PDF page in a Notes document, as Sylf Native's PagedInk draws it: the page's pixels from the shared pdf.js engine (rendered at
// the size shown, kept until a sharper render is ready), its marks (highlights, text and comments, lib/notes/pdf PdfMarkup), and
// its ink above them on a surface that covers only the part on screen. While the select tool is in hand the page under it also
// gets pdf.js's selectable text. A page the student rotated is drawn unrotated inside a rotated plane, and its pointer is placed
// through the same matrix, so ink always lands where it is drawn.
import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import InkCanvas from "@/app/components/pdf-reader/InkCanvas";
import PdfPage from "@/app/components/pdf-reader/PdfPage";
import type { PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import { inverseMatrix, pageRotationMatrix, pdfRotation, transformPoint, type PdfMark, type PdfRect } from "@/lib/notes/pdf";
import type { Box, InkToolState, Point } from "@/lib/notes/reader";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import type { OpenPage } from "./page-sources";
import { samePageProps } from "./same-page";
import s from "./Workspace.module.css";

type Page = DocumentDescriptor["pages"][number];
export type PdfTool = "read" | "text" | "comment" | "ink";
export interface PdfSelection { rects: PdfRect[]; quote: string; pageId: string }
const NO_MARKS: PdfMark[] = [];

export interface PdfPageViewProps {
  page: Page;
  row: Box;
  cut: { x: number; y: number; width: number; height: number };
  scale: number;
  source: PdfSource | null;
  open: OpenPage | undefined;
  failure: string | undefined;
  /** What the pointer does: select text, place a text box or comment, or use the ink tool in hand. */
  pdfTool: PdfTool;
  /** The page being read: only it draws selectable text. */
  current: boolean;
  tool: InkToolState;
  selection: string[];
  onSelection(pageId: string, ids: string[]): void;
  onTextSelection(selection: PdfSelection | null): void;
  onPlace(pageId: string, point: Point, mark?: PdfMark): void;
  onSelectMark?(pageId: string, mark: PdfMark | null): void;
  onPan(dx: number, dy: number): void;
  onPanEnd(): void;
  onPagePinch(phase: "start" | "move" | "end", scale: number, x: number, y: number): void;
  /** Writing surface density: 1 while a pinch shows the page scaled. */
  density?: number;
  onPenSeen(): void;
  onActivate(pageId: string): void;
}

function useMarks(open: OpenPage | undefined) {
  const cache = useRef<{ open?: OpenPage; marks: PdfMark[] }>({ marks: NO_MARKS });
  return useSyncExternalStore(
    (listener) => {
      if (!open?.markup) return () => undefined;
      return open.markup.subscribe(() => { cache.current = { marks: NO_MARKS }; listener(); });
    },
    () => {
      if (cache.current.open !== open) {
        let marks = NO_MARKS;
        try { marks = open?.markup?.marks() ?? NO_MARKS; } catch { marks = NO_MARKS; }
        cache.current = { open, marks };
      }
      return cache.current.marks;
    },
    () => NO_MARKS,
  );
}

/** The part of the unrotated page behind a part of the rotated one, in the page's pixels. */
export function planeSlice(cut: { x: number; y: number; width: number; height: number }, page: { width: number; height: number }, rotation: number, scale: number) {
  if (!rotation) return cut;
  const inverse = inverseMatrix(pageRotationMatrix(page.width, page.height, rotation));
  const corners = [[cut.x, cut.y], [cut.x + cut.width, cut.y], [cut.x, cut.y + cut.height], [cut.x + cut.width, cut.y + cut.height]].map(([x, y]) => transformPoint(inverse, x / scale, y / scale));
  const x0 = Math.max(0, Math.min(...corners.map((c) => c.x)) * scale), y0 = Math.max(0, Math.min(...corners.map((c) => c.y)) * scale);
  const x1 = Math.min(page.width * scale, Math.max(...corners.map((c) => c.x)) * scale), y1 = Math.min(page.height * scale, Math.max(...corners.map((c) => c.y)) * scale);
  return { x: Math.floor(x0), y: Math.floor(y0), width: Math.max(0, Math.ceil(x1 - x0)), height: Math.max(0, Math.ceil(y1 - y0)) };
}

function TextLayer({ source, index, scale, onSelect, onClickPoint }: { source: PdfSource; index: number; scale: number; onSelect(element: HTMLDivElement): void; onClickPoint(clientX: number, clientY: number): void }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    let stop: (() => void) | undefined, live = true;
    // After the zoom settles: a layer laid out at every step of a pinch would be thrown away.
    const timer = setTimeout(() => { void source.textLayer(index, el, scale).then((done) => { if (live) stop = done; else done(); }, () => undefined); }, 160);
    return () => { live = false; clearTimeout(timer); stop?.(); el.replaceChildren(); };
  }, [source, index, scale]);
  return (
    <div
      ref={layer}
      className={`${s.textLayer} textLayer`}
      onPointerUp={(event) => {
        if (layer.current) onSelect(layer.current);
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) onClickPoint(event.clientX, event.clientY);
      }}
      aria-label="Selectable PDF text"
    />
  );
}

function hitMark(marks: readonly PdfMark[], point: Point): PdfMark | null {
  // Check most recent marks first (topmost visual order).
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i];
    const pad = mark.kind === "underline" || mark.kind === "strikeout" ? 4 : 1;
    if (mark.rects.some((r) => point.x >= r.x - pad && point.x <= r.x + r.width + pad && point.y >= r.y - pad && point.y <= r.y + r.height + pad)) {
      return mark;
    }
  }
  return null;
}

function PdfPageView(p: PdfPageViewProps) {
  const { page, row, scale, open } = p;
  const rotation = pdfRotation(page);
  const matrix = pageRotationMatrix(page.width, page.height, rotation);
  const marks = useMarks(open);
  const outer = useRef<HTMLDivElement>(null);
  const cut = planeSlice(p.cut, page, rotation, scale);
  const camera = { x: cut.x / scale, y: cut.y / scale, zoom: scale };
  const toPage = (clientX: number, clientY: number): Point => {
    const box = outer.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    const sx = box.width ? row.width / box.width : 1, sy = box.height ? row.height / box.height : 1;
    return transformPoint(inverseMatrix(matrix), (clientX - box.left) * sx / scale, (clientY - box.top) * sy / scale);
  };
  const inking = p.pdfTool === "ink";
  const placing = p.pdfTool === "text" || p.pdfTool === "comment";
  const select = (layer: HTMLDivElement) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !layer.contains(selection.anchorNode) || !layer.contains(selection.focusNode)) {
      p.onTextSelection(null);
      return;
    }
    const rects: PdfRect[] = [];
    for (const box of selection.getRangeAt(0).getClientRects()) {
      if (box.width < 1 || box.height < 1) continue;
      const points = [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]].map(([x, y]) => toPage(x, y));
      const xs = points.map((q) => q.x), ys = points.map((q) => q.y);
      rects.push({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
      if (rects.length >= 500) break;
    }
    p.onTextSelection(rects.length ? { rects, quote: selection.toString().slice(0, 2000), pageId: page.pageId } : null);
  };
  const clickReadPoint = (clientX: number, clientY: number) => {
    const pt = toPage(clientX, clientY);
    const hit = hitMark(marks, pt);
    if (!hit) { p.onSelectMark?.(page.pageId, null); return; }
    if (hit.kind === "text" || hit.kind === "comment") {
      p.onSelectMark?.(page.pageId, null);
      p.onPlace(page.pageId, { x: hit.rects[0].x, y: hit.rects[0].y }, hit);
    } else {
      p.onSelectMark?.(page.pageId, hit);
    }
  };
  return (
    <div
      ref={outer}
      className={s.page}
      style={{ top: row.top, left: row.left, width: row.width, height: row.height, background: "#ffffff" }}
      data-page-id={page.pageId}
      data-testid="notes-page"
      aria-busy={!open && !p.failure}
      onPointerDownCapture={() => p.onActivate(page.pageId)}
    >
      <div className={s.rotated} style={{ width: page.width * scale, height: page.height * scale, transform: rotation ? `matrix(${matrix[0]},${matrix[1]},${matrix[2]},${matrix[3]},${matrix[4] * scale},${matrix[5] * scale})` : undefined }}>
        {page.originalAssetId && p.source ? <PdfPage source={p.source} index={page.sourcePage ?? 0} width={page.width * scale} height={page.height * scale} /> : null}
        <div
          className={s.markLayer}
          data-inking={inking || undefined}
          data-placing={placing || undefined}
          style={{ width: page.width, height: page.height, transform: `scale(${scale})`, pointerEvents: placing ? "auto" : "none" }}
          onClick={(event) => { if (placing) p.onPlace(page.pageId, toPage(event.clientX, event.clientY)); }}
        >
          {marks.map((m) => m.rects.map((r, i) => (
            <div
              key={`${m.target}:${i}`}
              className={s.mark}
              data-kind={m.kind}
              style={{ left: r.x, top: r.y, width: r.width, height: r.height, color: m.color, fontSize: m.size, background: m.kind === "highlight" ? m.color + "48" : undefined, borderColor: m.color }}
              onClick={(event) => {
                if (inking) return;
                if (m.kind === "text" || m.kind === "comment") { event.stopPropagation(); p.onPlace(page.pageId, { x: r.x, y: r.y }, m); }
                else if (placing) { event.stopPropagation(); p.onSelectMark?.(page.pageId, m); }
              }}
              role={m.kind === "text" || m.kind === "comment" ? "note" : undefined}
              aria-label={m.kind === "comment" ? `Comment: ${m.text}` : undefined}
            >
              {m.kind === "text" || m.kind === "comment" ? m.text : null}
            </div>
          )))}
        </div>
        {p.current && p.pdfTool === "read" && page.originalAssetId && p.source ? (
          <TextLayer source={p.source} index={page.sourcePage ?? 0} scale={scale} onSelect={select} onClickPoint={clickReadPoint} />
        ) : null}
        {open && cut.width && cut.height ? (
          <div className={`${s.slice} ${s.inkSlice}`} style={{ left: cut.x, top: cut.y, pointerEvents: inking ? "auto" : "none" }} data-ink-layer>
            <InkCanvas
              scene={open.scene}
              camera={camera}
              width={cut.width}
              height={cut.height}
              tool={p.tool}
              mode={inking ? "write" : "read"}
              selection={p.selection}
              onSelection={(ids) => p.onSelection(page.pageId, ids)}
              onPan={p.onPan}
              onPanEnd={p.onPanEnd}
              onPagePinch={p.onPagePinch}
              onPenSeen={p.onPenSeen}
              pagePoint={rotation ? toPage : undefined}
              density={p.density}
            />
          </div>
        ) : null}
      </div>
      {p.failure ? <p className={s.pageFailure} role="alert">{p.failure}</p> : !open ? <span className={s.pageOpening} aria-hidden /> : null}
    </div>
  );
}

export default memo(PdfPageView, samePageProps);
