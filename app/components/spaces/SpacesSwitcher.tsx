"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { SPACE_LABELS, SPACE_ORDER, fitSwitcher, indexForKey, spaceInDevelopment, type SpaceId } from "@/lib/spaces-navigation";
import { CORNER_GLYPH, SPACE_GLYPH, SpaceGlyph } from "./SpaceGlyph";

/** The corner control's size and place. The rail centres under it. */
export const SWITCHER_CONTROL = 44;
export const SWITCHER_TOP = 12;
const EDGE = 18;
const TRAIL = 4;

/* Native's motion, in the web's springs: the plate lifts, tabs glide in as it reaches them, the Marker settles. */
const LIFT = { type: "spring" as const, stiffness: 300, damping: 26, mass: 1 };
const SETTLE = { type: "spring" as const, stiffness: 520, damping: 30, mass: 1 };

type TabLayout = { x: number; width: number };

/**
 * The global Spaces switcher. A quiet plate in the top-left corner holds the Spaces icon, and the plate itself grows
 * into the bar, so the bar always reads as coming from the icon. The Marker leaves the icon and lands on the current
 * Space. Ported from Sylf Native's `SpacesSwitcher`.
 */
export function SpacesSwitcher({
  current,
  hrefFor,
  open,
  onOpenChange,
}: {
  current: SpaceId;
  hrefFor: (space: SpaceId) => string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const icon = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const tabs = useRef<Partial<Record<SpaceId, HTMLAnchorElement | null>>>({});
  // Untransformed boxes around each tab: their offsets are read against the row, whatever the reveal is doing.
  const slots = useRef<Partial<Record<SpaceId, HTMLDivElement | null>>>({});
  const [layouts, setLayouts] = useState<Partial<Record<SpaceId, TabLayout>>>({});
  const [labelledWidth, setLabelledWidth] = useState<number | null>(null);
  const [room, setRoom] = useState<number>(() => (typeof window === "undefined" ? 1024 : window.innerWidth - EDGE * 2));

  const fit = labelledWidth === null
    ? null
    : fitSwitcher({
        labelled: SWITCHER_CONTROL + labelledWidth + TRAIL,
        iconOnly: SWITCHER_CONTROL + SPACE_ORDER.length * SWITCHER_CONTROL + TRAIL,
        room,
      });
  const labelled = fit?.labelled ?? true;
  const expanded = fit?.width ?? SWITCHER_CONTROL;
  const activeLayout = layouts[current];
  const ready = fit !== null && activeLayout !== undefined;

  useEffect(() => {
    const onResize = () => setRoom(window.innerWidth - EDGE * 2);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Tabs stay mounted (inert while closed), so the bar can be measured before it opens.
  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    const measure = () => {
      if (labelled) setLabelledWidth(node.offsetWidth);
      const next: Partial<Record<SpaceId, TabLayout>> = {};
      for (const id of SPACE_ORDER) {
        const slot = slots.current[id];
        if (slot) next[id] = { x: slot.offsetLeft, width: slot.offsetWidth };
      }
      setLayouts((previous) =>
        SPACE_ORDER.every((id) => previous[id]?.x === next[id]?.x && previous[id]?.width === next[id]?.width) ? previous : next
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [labelled]);

  const close = useCallback(
    (restoreFocus = true) => {
      onOpenChange(false);
      if (restoreFocus) icon.current?.focus();
    },
    [onOpenChange]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    // Focus lands on the current Space, as Native's bar does.
    const frame = requestAnimationFrame(() => tabs.current[current]?.focus());
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      cancelAnimationFrame(frame);
    };
  }, [open, close, current]);

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      event.preventDefault();
      close();
      return;
    }
    const nodes = SPACE_ORDER.map((id) => tabs.current[id]).filter((node): node is HTMLAnchorElement => !!node);
    const next = indexForKey(event.key, nodes.indexOf(document.activeElement as HTMLAnchorElement), nodes.length);
    if (next !== null) {
      event.preventDefault();
      nodes[next]?.focus();
    }
  };

  const start = SWITCHER_CONTROL / Math.max(expanded, SWITCHER_CONTROL);
  const markerInset = activeLayout && activeLayout.width > 48 ? 14 : 10;
  const markerX = open && ready && activeLayout ? activeLayout.x + markerInset : SWITCHER_CONTROL / 2 - 8;
  const markerWidth = open && ready && activeLayout ? activeLayout.width - markerInset * 2 : 16;
  const travel = reduced ? 0 : 8;

  return (
    <div
      data-spaces-switcher
      // The switcher is as wide as the open bar even while closed. Only the corner icon, the open bar and the outside-click
      // layer take clicks, or the closed switcher would swallow clicks meant for whatever sits under that strip.
      className="pointer-events-none fixed z-[60] hidden md:block"
      style={{ top: `calc(${SWITCHER_TOP}px + env(safe-area-inset-top, 0px))`, left: `calc(${EDGE}px + env(safe-area-inset-left, 0px))` }}
    >
      {/* An outside click closes the bar without acting on what is underneath. */}
      {open ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="spaces-outside"
          className="pointer-events-auto fixed inset-0 cursor-default bg-bg-overlay/30 backdrop-blur-[2px]"
          onClick={() => close()}
        />
      ) : null}

      <div className="pointer-events-none relative" style={{ height: SWITCHER_CONTROL }}>
        {/* The resting plate gives way as the bar arrives, or its corners would show through the bar's. */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] shadow-sm"
          style={{ width: SWITCHER_CONTROL, height: SWITCHER_CONTROL }}
          initial={false}
          animate={{ opacity: open && ready ? 0 : 1 }}
          transition={{ duration: open ? 0.06 : 0.16 }}
        />
        {ready ? (
          <>
            {/* The growing plate has no shadow; one still shadow layer fades in once the plate is there. */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 rounded-2xl shadow-[0_18px_40px_-12px_rgba(0,0,0,0.45)]"
              style={{ width: expanded, height: SWITCHER_CONTROL }}
              initial={false}
              animate={{ opacity: open ? 1 : 0 }}
              transition={{ duration: open ? 0.14 : 0.08, delay: open && !reduced ? 0.16 : 0 }}
            />
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-raised)]"
              style={{ width: expanded, height: SWITCHER_CONTROL, transformOrigin: "left center" }}
              initial={false}
              animate={{ scaleX: open || reduced ? 1 : start, opacity: open ? 1 : 0 }}
              transition={
                reduced
                  ? { duration: 0.12 }
                  : { scaleX: open ? LIFT : { duration: 0.16, ease: [0.4, 0, 1, 1] }, opacity: { duration: open ? 0.05 : 0.14, delay: open ? 0 : 0.04 } }
              }
            />
          </>
        ) : null}

        <div className="pointer-events-none relative flex items-center" style={{ height: SWITCHER_CONTROL }}>
          <div className="group pointer-events-auto relative">
            <button
              ref={icon}
              type="button"
              data-testid="spaces-icon"
              aria-label={`Spaces. Current Space: ${SPACE_LABELS[current]}`}
              aria-expanded={open}
              aria-controls="sylf-spaces-bar"
              onClick={() => (open ? close() : onOpenChange(true))}
              className={`pointer-events-auto flex items-center justify-center rounded-2xl transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                open ? "text-[var(--text-primary)]" : "text-[var(--sidebar-fg,var(--text-secondary))] hover:text-[var(--accent-text,var(--accent-primary))]"
              }`}
              style={{ width: SWITCHER_CONTROL, height: SWITCHER_CONTROL }}
            >
              <SpaceGlyph name={CORNER_GLYPH[current]} size={20} active={!open} />
            </button>
            {!open ? (
              <div
                role="tooltip"
                className="pointer-events-none absolute left-full top-1/2 z-[70] ml-3 -translate-x-2 -translate-y-1/2 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-sans font-bold uppercase tracking-wider text-text-primary opacity-0 shadow-2xl transition-all duration-200 liquid-glass-sidebar group-hover:translate-x-0 group-hover:opacity-100"
              >
                Spaces <span className="ml-1 font-mono text-[10px] normal-case tracking-normal text-text-muted">Alt 1–3</span>
              </div>
            ) : null}
          </div>

          <div
            ref={list}
            id="sylf-spaces-bar"
            role="navigation"
            aria-label="Spaces"
            aria-hidden={!open}
            inert={!open}
            onKeyDown={onListKeyDown}
            className="flex items-center"
            style={{ pointerEvents: open ? "auto" : "none" }}
          >
            {SPACE_ORDER.map((id, index) => {
              const selected = id === current;
              // A Space that is not open yet (Sylf World while switched off) stays listed, quietly tagged.
              const soon = spaceInDevelopment(id);
              // Each tab arrives as the growing plate reaches it, which is what lets the bar skip clipping.
              const delay = reduced ? 0 : (0.2 + (index / SPACE_ORDER.length) * 0.45) * 0.26;
              return (
                <div
                  key={id}
                  ref={(node) => {
                    slots.current[id] = node;
                  }}
                >
                <motion.div
                  initial={false}
                  animate={{ opacity: open ? 1 : 0, x: open ? 0 : -travel }}
                  transition={open ? { duration: 0.18, delay, ease: [0.16, 1, 0.3, 1] } : { duration: 0.08 }}
                >
                  <Link
                    ref={(node) => {
                      tabs.current[id] = node;
                    }}
                    draggable={false}
                    href={hrefFor(id)}
                    data-space={id}
                    aria-current={selected ? "true" : undefined}
                    aria-label={labelled ? undefined : soon ? `${SPACE_LABELS[id]}, in development` : SPACE_LABELS[id]}
                    tabIndex={open && selected ? 0 : -1}
                    onClick={() => close()}
                    className={`flex items-center justify-center gap-2 rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary hover:bg-[var(--surface-raised)] ${
                      selected ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                    style={{ height: SWITCHER_CONTROL, minWidth: SWITCHER_CONTROL, paddingLeft: labelled ? 14 : 0, paddingRight: labelled ? 14 : 0 }}
                  >
                    <SpaceGlyph name={SPACE_GLYPH[id]} size={18} />
                    {labelled ? (
                      <span className="whitespace-nowrap font-sans text-sm font-bold tracking-wide">{SPACE_LABELS[id]}</span>
                    ) : null}
                    {labelled && soon ? (
                      <>
                        <span
                          aria-hidden="true"
                          data-space-soon
                          className="whitespace-nowrap rounded-full border border-[var(--border-subtle)] px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none tracking-wide text-[var(--text-secondary)]"
                        >
                          Soon
                        </span>
                        <span className="sr-only">, in development</span>
                      </>
                    ) : null}
                  </Link>
                </motion.div>
                </div>
              );
            })}
          </div>
        </div>

        {/* One point of light: the Marker leaves the icon and lands under the current Space. */}
        <motion.span
          aria-hidden="true"
          data-testid="spaces-marker"
          className="pointer-events-none absolute left-0 h-[3px] rounded-full bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]"
          style={{ bottom: 5 }}
          initial={false}
          animate={{ x: markerX, width: markerWidth, opacity: open && ready ? 1 : 0 }}
          transition={reduced ? { duration: 0.12 } : { x: SETTLE, width: SETTLE, opacity: { duration: 0.14 } }}
        />
      </div>
    </div>
  );
}
