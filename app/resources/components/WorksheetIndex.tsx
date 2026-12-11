"use client";
// A worksheet's index, pulled out of the reader's left edge like a drawer: its chapters, and under each its questions, each a jump
// to the page the question starts on and, where the template has them, to its mark scheme. Hidden until wanted: a slim handle
// stays at the edge and follows a finger, pen or mouse, settling open or shut by how far and how fast it went; a tap opens it too.
// Dragging it back, Escape, or (on a phone, where it covers the pages) a tap beside it closes it.
import { useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ClipboardCheck, GripVertical } from "lucide-react";
import type { WorksheetIndexChapter } from "@/lib/resources/worksheets/views";
import s from "./Worksheets.module.css";

const NARROW = "(max-width: 767px)";
/** Movement before a press becomes a drag, in CSS pixels. */
const SLOP = 6;
/** A release faster than this (px/ms) settles the way it was going, however far it got. */
const FLICK = 0.35;

interface Drag {
  id: number;
  from: "handle" | "panel";
  x: number;
  y: number;
  /** How much of the drawer showed when the drag began, and shows now, in pixels. */
  start: number;
  shown: number;
  width: number;
  moved: boolean;
  samples: { t: number; x: number }[];
}

export interface WorksheetIndexProps {
  index: WorksheetIndexChapter[];
  /** The page in view, from 0. */
  page: number;
  /** Scrolls the reader to a page, from 0. */
  goTo(index: number): void;
}

export default function WorksheetIndex({ index, page, goTo }: WorksheetIndexProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  /** A drag ends in a click; this swallows that one click, not a later one. */
  const swallowUntil = useRef(0);
  const focusTo = useRef<"panel" | "handle" | null>(null);

  // The question in view: those starting on this page, or else the one running on from an earlier page.
  const here = page + 1;
  const marks: { key: string; page: number }[] = [];
  index.forEach((chapter, c) =>
    chapter.questions.forEach((q, n) => {
      marks.push({ key: `${c}.${n}`, page: q.page });
      if (q.scheme !== null) marks.push({ key: `${c}.${n}.scheme`, page: q.scheme });
    }),
  );
  let onPage = marks.filter((m) => m.page === here);
  if (!onPage.length) {
    const before = Math.max(0, ...marks.filter((m) => m.page < here).map((m) => m.page));
    onPage = marks.filter((m) => m.page === before).slice(-1);
  }
  const current = new Set(onPage.map((m) => m.key));
  const currentKey = onPage.map((m) => m.key).join(" ");

  const change = (next: boolean) => {
    if (next === open) return;
    const active = document.activeElement;
    focusTo.current = next ? "panel" : !active || active === document.body || panel.current?.contains(active) ? "handle" : null;
    setOpen(next);
  };

  // Focus goes into the drawer when it opens and back to the handle when it closes; the question in view stays in sight.
  useEffect(() => {
    const list = panel.current;
    const target = focusTo.current;
    focusTo.current = null;
    if (target === "handle") handle.current?.focus({ preventScroll: true });
    if (!open || !list) return;
    const item = list.querySelector<HTMLElement>("[aria-current]");
    if (target === "panel") (item ?? list.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    if (!item) return;
    // Scrolled by hand: scrollIntoView would also move the reader's own clipped areas.
    const top = item.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    if (top < list.scrollTop || top + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - list.clientHeight / 3);
  }, [open, currentKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable='true']")) return;
      focusTo.current = "handle";
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  /** Shows `shown` pixels of the drawer while a finger holds it, or hands it back to its open or shut place. */
  const paint = (shown: number | null) => {
    const el = rail.current;
    if (!el) return;
    if (shown === null) {
      el.style.transform = "";
      delete el.dataset.dragging;
    } else {
      el.style.transform = `translateX(${shown - el.offsetWidth}px)`;
      el.dataset.dragging = "true";
    }
  };

  const startDrag = (from: Drag["from"], event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (from === "panel" && !open) return;
    const width = rail.current?.offsetWidth ?? 0;
    const start = open ? width : 0;
    drag.current = { id: event.pointerId, from, x: event.clientX, y: event.clientY, start, shown: start, width, moved: false, samples: [{ t: event.timeStamp, x: event.clientX }] };
    if (from === "handle") event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.x, dy = event.clientY - d.y;
    if (!d.moved) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // In the open drawer an up-and-down move scrolls the list; only a sideways one moves the drawer.
      if (d.from === "panel" && Math.abs(dy) >= Math.abs(dx)) {
        drag.current = null;
        return;
      }
      d.moved = true;
      if (d.from === "panel") event.currentTarget.setPointerCapture(event.pointerId);
    }
    d.shown = Math.max(0, Math.min(d.width, d.start + dx));
    d.samples = [...d.samples.filter((p) => event.timeStamp - p.t < 100), { t: event.timeStamp, x: event.clientX }];
    paint(d.shown);
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    if (!d.moved) return; // a tap: the click that follows opens or closes
    swallowUntil.current = event.timeStamp + 500;
    const first = d.samples[0], last = d.samples[d.samples.length - 1];
    const velocity = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const next = event.type === "pointercancel" ? open : velocity > FLICK ? true : velocity < -FLICK ? false : d.shown > d.width / 2;
    paint(null);
    change(next);
  };

  const swallowed = (event: ReactMouseEvent) => {
    if (event.timeStamp > swallowUntil.current) return false;
    swallowUntil.current = 0;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const jump = (to: number) => {
    goTo(to - 1);
    if (window.matchMedia?.(NARROW).matches) change(false);
  };

  const drawer = { onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
  return (
    <>
      <div className={s.indexScrim} data-open={open} aria-hidden="true" onClick={() => change(false)} />
      <div ref={rail} className={s.indexRail} data-open={open}>
        <nav
          ref={panel}
          id={id}
          className={s.indexPanel}
          aria-label="Index"
          inert={!open}
          onPointerDown={(event) => startDrag("panel", event)}
          onClickCapture={(event) => swallowed(event)}
          {...drawer}
        >
          <ol className={s.indexChapters}>
            {index.map((chapter, c) => (
              <li key={c}>
                <button type="button" className={s.indexChapter} onClick={() => jump(chapter.page)}>
                  {chapter.name}
                </button>
                <ol className={s.indexQuestions}>
                  {chapter.questions.map((q, n) => (
                    <li key={n} className={s.indexQuestion}>
                      <button
                        type="button"
                        className={s.indexJump}
                        aria-label={`Question ${q.number}, ${q.source}`}
                        aria-current={current.has(`${c}.${n}`) ? "location" : undefined}
                        onClick={() => jump(q.page)}
                      >
                        <span className={s.indexNumber}>{q.number}</span>
                        <span className={s.indexSource}>{q.source}</span>
                      </button>
                      {q.scheme !== null ? (
                        <button
                          type="button"
                          className={s.indexScheme}
                          aria-label={`Mark scheme, question ${q.number}`}
                          title="Mark scheme"
                          aria-current={current.has(`${c}.${n}.scheme`) ? "location" : undefined}
                          onClick={() => jump(q.scheme!)}
                        >
                          <ClipboardCheck size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        </nav>
        <button
          ref={handle}
          type="button"
          className={s.indexHandle}
          aria-label="Index"
          title="Index"
          aria-expanded={open}
          aria-controls={id}
          onPointerDown={(event) => startDrag("handle", event)}
          {...drawer}
          onClick={(event) => {
            if (!swallowed(event)) change(!open);
          }}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
