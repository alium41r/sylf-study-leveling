"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

export const DOCUMENT_DRAG_TYPE = "application/x-sylf-note";

export interface DropPoint { x: number; y: number }
export interface DropHandlers {
  onDocument?(id: string, clientPoint: DropPoint): void;
  onPdf?(file: { name: string; bytes: Uint8Array }, clientPoint: DropPoint): void;
}

/** PDFs from the system and notes dragged out of a window; returns whether a wanted drag is over the root. */
export function useDropTarget(rootRef: RefObject<HTMLElement | null>, handlers: DropHandlers): { over: boolean } {
  const latest = useRef(handlers);
  useLayoutEffect(() => { latest.current = handlers; });
  const [over, setOver] = useState(false);
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const wanted = (e: DragEvent) => !!e.dataTransfer && (e.dataTransfer.types.includes(DOCUMENT_DRAG_TYPE) || e.dataTransfer.types.includes("Files"));
    // dragenter/dragleave fire for every child crossed, so count them instead of trusting relatedTarget (null in some browsers).
    let depth = 0;
    const reset = () => { depth = 0; setOver(false); };
    const onEnter = (e: DragEvent) => { if (!wanted(e)) return; depth += 1; setOver(true); };
    const onOver = (e: DragEvent) => { if (!wanted(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = "copy"; setOver(true); };
    const onLeave = (e: DragEvent) => { if (!wanted(e)) return; depth = Math.max(0, depth - 1); if (depth === 0) setOver(false); };
    const onDrop = (e: DragEvent) => {
      if (!wanted(e)) return;
      e.preventDefault();
      e.stopPropagation();
      reset();
      const at = { x: e.clientX, y: e.clientY };
      const id = e.dataTransfer!.getData(DOCUMENT_DRAG_TYPE);
      if (id) { latest.current.onDocument?.(id, at); return; }
      for (const file of Array.from(e.dataTransfer!.files)) {
        if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) continue;
        void file.arrayBuffer().then((buffer) => latest.current.onPdf?.({ name: file.name, bytes: new Uint8Array(buffer) }, at));
      }
    };
    node.addEventListener("dragenter", onEnter);
    node.addEventListener("dragover", onOver);
    node.addEventListener("dragleave", onLeave);
    node.addEventListener("drop", onDrop);
    // A drag cancelled with Escape, or dropped outside the page, never reaches the node.
    document.addEventListener("dragend", reset);
    document.addEventListener("drop", reset);
    return () => {
      node.removeEventListener("dragenter", onEnter); node.removeEventListener("dragover", onOver); node.removeEventListener("dragleave", onLeave); node.removeEventListener("drop", onDrop);
      document.removeEventListener("dragend", reset); document.removeEventListener("drop", reset);
    };
  }, [rootRef]);
  return { over };
}
