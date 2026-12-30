"use client";
import { useEffect, useRef, useState } from "react";
import type { NotesLibrary, NoteSummary } from "@/lib/notes/library";
import type { PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import { InkScene } from "@/lib/notes/reader";
import {
  PdfMarkup,
  pdfPageMaps,
  displayedPageSize,
  pageRotationMatrix,
  pdfRotation,
} from "@/lib/notes/pdf";
import { PdfDocumentPool } from "@/lib/notes/pdf-reader";
import { textAnnotationImage } from "@/lib/notes/pdf-export";
import s from "../Ink.module.css";
let queue = Promise.resolve();
/** Serialized, visible-only source/history previews. Reuses an already-open PdfSource when supplied. */
export default function PdfThumbnail({
  library,
  note,
  pageId,
  size = 96,
  pool: suppliedPool,
  source: suppliedSource,
}: {
  library: NotesLibrary;
  note: NoteSummary;
  pageId: string;
  size?: number;
  pool?: PdfDocumentPool;
  source?: PdfSource | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [visible, setVisible] = useState(false),
    [failed, setFailed] = useState(false);
  const pageInfo = note.view.descriptor.pages.find((p) => p.pageId === pageId);
  const pageDims = pageInfo ? displayedPageSize(pageInfo) : { width: 800, height: 1100 };
  const aspectHeight = Math.max(48, Math.round((size * pageDims.height) / Math.max(1, pageDims.width)));
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([e]) => setVisible(e.isIntersecting),
      { rootMargin: "100px" }
    );
    if (canvas.current) observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  const heads = note.view.heads.join(":");
  useEffect(() => {
    const node = canvas.current;
    if (!node || !visible) return;
    let cancelled = false;
    const task = async () => {
      if (cancelled || library.session.signal.aborted) return;
      const page = note.view.descriptor.pages.find((p) => p.pageId === pageId),
        stream = note.view.descriptor.streams.find(
          (st) => st.streamId === page?.streamId
        );
      if (!page || !stream) return;
      const loaded = await library.repository.loadStream(
          note.id,
          stream.streamId,
          stream.epoch,
          note.view.heads
        );
      const pool =
        suppliedSource
          ? null
          : suppliedPool || new PdfDocumentPool(library, note.view.descriptor.assets);
      let ink: InkScene | undefined,
        markup: PdfMarkup | undefined,
        release: (() => void) | undefined;
      try {
        library.session.assert();
        if (cancelled) return;
        ink = new InkScene(loaded.doc, {
          writable: () => false,
          records: pdfPageMaps(loaded.doc).ink,
        });
        markup = new PdfMarkup(loaded.doc, () => false);
        const displayed = displayedPageSize(page),
          dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1),
          cssHeight = (size * displayed.height) / Math.max(1, displayed.width),
          scale = (size * dpr) / Math.max(1, displayed.width);
        node.width = Math.max(1, Math.ceil(size * dpr));
        node.height = Math.max(1, Math.ceil(cssHeight * dpr));
        node.style.width = `${size}px`;
        node.style.height = `${cssHeight}px`;
        const ctx = node.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, node.width, node.height);
        if (page.originalAssetId) {
          const renderPdf = async (doc: import("pdfjs-dist").PDFDocumentProxy) => {
            const pdfPage = await doc.getPage((page.sourcePage ?? 0) + 1);
            if (cancelled) return;
            await pdfPage.render({
              canvas: node,
              viewport: pdfPage.getViewport({
                scale,
                rotation: (pdfPage.rotate + pdfRotation(page)) % 360,
              }),
              background: "#ffffff",
            } as Parameters<typeof pdfPage.render>[0]).promise;
          };
          if (suppliedSource) {
            await suppliedSource.withDocument(renderPdf);
          } else if (pool) {
            const lease = await pool.acquire(page.originalAssetId);
            release = lease.release;
            await renderPdf(lease.doc);
          }
        }
        if (cancelled) return;
        const m = pageRotationMatrix(
          page.width,
          page.height,
          pdfRotation(page)
        );
        ctx.save();
        ctx.setTransform(m[0], m[1], m[2], m[3], m[4] * scale, m[5] * scale);
        // The same finished outlines the page draws (lib/notes/reader InkScene), at the thumbnail's scale.
        ctx.save();
        ctx.scale(scale, scale);
        for (const stroke of ink.strokes()) {
          ctx.globalAlpha = stroke.opacity;
          ctx.fillStyle = stroke.color;
          ctx.fill(new Path2D(stroke.d));
        }
        ctx.restore();
        ctx.globalAlpha = 1;
        for (const mark of markup.marks()) {
          if (cancelled) return;
          ctx.fillStyle = mark.color;
          ctx.strokeStyle = mark.color;
          for (const r of mark.rects) {
            if (mark.kind === "highlight") {
              ctx.globalAlpha = 0.28;
              ctx.fillRect(
                r.x * scale,
                r.y * scale,
                r.width * scale,
                r.height * scale
              );
              ctx.globalAlpha = 1;
            } else if (mark.kind === "underline" || mark.kind === "strikeout") {
              ctx.beginPath();
              const y =
                mark.kind === "underline"
                  ? r.y + r.height
                  : r.y + r.height * 0.5;
              ctx.moveTo(r.x * scale, y * scale);
              ctx.lineTo((r.x + r.width) * scale, y * scale);
              ctx.stroke();
            } else {
              try {
                const bytes = await textAnnotationImage(mark),
                  bitmap = await createImageBitmap(
                    new Blob([bytes.slice().buffer], { type: "image/png" })
                  );
                if (cancelled) {
                  bitmap.close();
                  return;
                }
                ctx.drawImage(
                  bitmap,
                  r.x * scale,
                  r.y * scale,
                  r.width * scale,
                  r.height * scale
                );
                bitmap.close();
              } catch {
                // Draw a fallback tint block so one overflowing text box never breaks the whole thumbnail.
                if (mark.kind === "comment") {
                  ctx.fillStyle = "#fff1b8";
                  ctx.fillRect(r.x * scale, r.y * scale, r.width * scale, r.height * scale);
                }
              }
            }
          }
        }
        ctx.restore();
        setFailed(false);
      } finally {
        release?.();
        if (!suppliedPool && pool) pool.close();
        ink?.close();
        markup?.close();
        loaded.doc.destroy();
      }
    };
    queue = queue.then(task).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
    // Exact retained heads select source; preview state is disposable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, note.id, pageId, heads, visible, size, suppliedPool, suppliedSource]);
  useEffect(() => () => {
    const node = canvas.current;
    if (node) { node.width = 0; node.height = 0; }
  }, []);
  return (
    <span
      className={s.thumbnail}
      style={{ width: size, height: aspectHeight }}
    >
      <canvas
        ref={canvas}
        width={size}
        height={aspectHeight}
        aria-hidden="true"
      />
      {failed && <small>Preview unavailable</small>}
    </span>
  );
}
