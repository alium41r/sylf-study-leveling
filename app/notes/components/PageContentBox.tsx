"use client";
import { useEffect, useRef, type ReactNode, type PointerEvent } from "react";
import { Grip, MoveDiagonal2, Trash2 } from "lucide-react";
import type { TextBox } from "@/lib/notes/text-boxes";
import { snapBox } from "@/lib/notes/content-layout";
import s from "../Ink.module.css";
export default function PageContentBox({
  box,
  selected,
  enabled,
  zoom,
  pageWidth,
  pageHeight,
  onSelect,
  onChange,
  onMeasure,
  children,
  peers,
  guides,
}: {
  box: TextBox;
  selected: boolean;
  enabled: boolean;
  zoom: () => number;
  pageWidth: number;
  pageHeight?: number;
  onSelect: () => void;
  onChange: (box: TextBox) => void;
  onMeasure?: (height: number) => void;
  children: ReactNode;
  peers: TextBox[];
  guides: (value: { axis: "x" | "y"; value: number }[]) => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    contentRef = useRef<HTMLDivElement>(null),
    measureRef = useRef(onMeasure),
    drag = useRef<{
      pointer: number;
      x: number;
      y: number;
      resize: boolean;
      next: TextBox;
    }>(undefined);
  useEffect(() => {
    measureRef.current = onMeasure;
  }, [onMeasure]);
  const apply = (value: TextBox) => {
    const node = ref.current;
    if (node) {
      node.style.left = `${value.x}px`;
      node.style.top = `${value.y}px`;
      node.style.width = `${value.width}px`;
      node.style.minHeight = `${value.height}px`;
      if (value.kind === "image") node.style.height = `${value.height}px`;
    }
  };
  useEffect(() => {
    apply(box);
  }, [box]);
  // Observe natural height growth of typed text content (excluding overhanging box handles) so continuous pages expand as you type without feedback loops.
  useEffect(() => {
    if (box.kind !== "text" || !enabled || typeof ResizeObserver === "undefined") return;
    const contentNode = contentRef.current;
    if (!contentNode) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      if (drag.current) return;
      const natural = Math.ceil(contentNode.scrollHeight);
      if (natural <= box.height + 2) return;
      clearTimeout(timer);
      timer = setTimeout(() => measureRef.current?.(natural), 180);
    });
    observer.observe(contentNode);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [box.kind, box.height, enabled]);
  const maxY = (height: number) =>
    pageHeight ? Math.max(20, pageHeight - Math.min(height, 80) - 20) : 99900;
  const start = (e: PointerEvent<HTMLButtonElement>, resize: boolean) => {
    if (!enabled) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* Pointer capture optional. */
    }
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      resize,
      next: box,
    };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const scale = Math.max(0.1, zoom());
    const dx = (e.clientX - d.x) / scale,
      dy = (e.clientY - d.y) / scale;
    const maxHeight = pageHeight ? Math.max(60, pageHeight - box.y - 20) : 99900;
    d.next = d.resize
      ? {
          ...box,
          width: Math.max(
            120,
            Math.min(pageWidth - box.x - 20, box.width + dx)
          ),
          height: Math.max(60, Math.min(maxHeight, box.height + dy)),
        }
      : {
          ...box,
          x: Math.max(20, Math.min(pageWidth - box.width - 20, box.x + dx)),
          y: Math.max(20, Math.min(maxY(box.height), box.y + dy)),
        };
    if (d.resize && box.kind === "image")
      d.next.height = Math.max(60, (box.height * d.next.width) / box.width);
    if (!d.resize && !e.altKey) {
      const snapped = snapBox(d.next, peers, pageWidth, 6 / scale);
      d.next = snapped.box;
      guides(snapped.guides);
    } else guides([]);
    apply(d.next);
  };
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.stopPropagation();
    drag.current = undefined;
    guides([]);
    if (e.type === "pointercancel") {
      apply(box);
      return;
    }
    try {
      onChange(d.next);
    } catch {
      apply(box);
    }
  };
  const nearTop = box.y * Math.max(0.1, zoom()) < 44;
  return (
    <div
      ref={ref}
      className={s.contentBox}
      data-kind={box.kind}
      data-body={box.id === "body" || undefined}
      data-near-top={nearTop || undefined}
      data-notes-content={box.id}
      data-selected={selected && enabled}
      data-notes-text
      style={{
        left: box.x,
        top: box.y,
        width: box.width,
        minHeight: box.height,
        ...(box.kind === "image" ? { height: box.height } : {}),
      }}
      onPointerDownCapture={onSelect}
      onFocusCapture={onSelect}
      onMouseDown={(e) => {
        // The box is as tall as it was drawn; its text may be one line. A press in the empty part below types at the end. On
        // mousedown (which taps also send), whose default would otherwise move focus off the editor straight after.
        if (box.kind === "image" || !enabled) return;
        const target = e.target as HTMLElement;
        if (target.closest('[contenteditable="true"], [data-notes-box-control], button, a, input, select, textarea')) return;
        const editor = ref.current?.querySelector<HTMLElement>('[contenteditable="true"]');
        if (!editor) return;
        e.preventDefault();
        editor.focus({ preventScroll: true });
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }}
    >
      {enabled && selected && (
        <div className={s.boxHandles} data-notes-box-control>
          <button
            type="button"
            aria-label={`Move ${box.kind} box`}
            title="Drag to move · arrow keys to nudge"
            onPointerDown={(e) => start(e, false)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onKeyDown={(e) => {
              if (
                !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
                  e.key
                )
              )
                return;
              e.preventDefault();
              e.stopPropagation();
              const n = e.shiftKey ? 10 : 1;
              onChange({
                ...box,
                x: Math.max(
                  20,
                  Math.min(
                    pageWidth - box.width - 20,
                    box.x +
                      (e.key === "ArrowLeft"
                        ? -n
                        : e.key === "ArrowRight"
                          ? n
                          : 0)
                  )
                ),
                y: Math.max(
                  20,
                  Math.min(
                    maxY(box.height),
                    box.y +
                      (e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0)
                  )
                ),
              });
            }}
          >
            <Grip size={15} />
            <span>
              {box.kind === "image"
                ? "Image"
                : box.id === "body"
                  ? "Page text"
                  : "Text box"}
            </span>
          </button>
          {box.id !== "body" && (
            <button
              type="button"
              aria-label={`Remove ${box.kind} box`}
              onClick={() => onChange({ ...box, removed: true })}
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            className={s.boxResize}
            aria-label={`Resize ${box.kind} box`}
            title="Drag to resize"
            onPointerDown={(e) => start(e, true)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
          >
            <MoveDiagonal2 size={16} />
          </button>
        </div>
      )}
      <div ref={contentRef} className={s.boxContent} data-notes-box-body>
        {children}
      </div>
    </div>
  );
}
