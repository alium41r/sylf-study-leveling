"use client";

// The Command Center: the one place for tools. A tool shows whether it is open, the marker sits under the one in focus, and
// everything here is reachable with a mouse, touch, a pen or the keyboard. Canvas controls sit at the far end because they act on
// the view, not on a tool. It lies along the bottom or stands upright against a side (`place`), and with a pointer it rests small
// and grows while the pointer is over it, as a dock does. Ported from native's CommandCenter.tsx.
import { createPortal } from "react-dom";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { LAUNCHER_TOOLS, TOOLS, type ToolId } from "@/lib/workspace/tools";
import { isUprightDock, windowTitle, windowsOf, type WorkspaceState } from "@/lib/workspace/windows";
import { useWorkspaceModel } from "@/app/canvas/components/engine";
import type { WorkspaceModel } from "@/lib/workspace/model";
import { Icon, IconButton, Kbd, Plane, Text, TOOL_ICONS } from "../ui";
import type { CommandCenterProps, ToolDrag } from "../shell-contracts";
import { DOCK_REST_SCALE, SHRINK_AFTER_MS, dockFrame, dockScale, dragIntent, registerDockHover, slotLift, type Lift } from "./dock-hover";
import { LayoutMenu } from "./LayoutMenu";
import { WORKSPACE_FULL, useDockNotice } from "./notice";
import { Popover } from "./Popover";
import { WindowsSheet } from "./WindowsSheet";
import styles from "./dock.module.css";

const PIPS = 3;
export { DOCK_REST_SCALE };
/** Alt+1.. open LAUNCHER_TOOLS in order (see useWorkspaceKeys). */
const shortcutOf = (index: number) => `Alt+${index + 1}`;

function useMedia(query: string, fallback = false) {
  const [matches, setMatches] = useState(fallback);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, [query]);
  return matches;
}

/** Resting small and growing under the pointer. Only the drawing scales; see dockFrame. Off for touch and reduced motion. */
function useMagnify(enabled: boolean, held: boolean, frame: RefObject<HTMLDivElement | null>) {
  const [near, setNear] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nearNow = useRef(false);
  useLayoutEffect(() => { nearNow.current = near; });
  const grown = !enabled || near || held;

  useEffect(() => () => clearTimeout(timer.current), []);
  const enter = useCallback(() => { clearTimeout(timer.current); setNear(true); }, []);
  const leave = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => setNear(false), SHRINK_AFTER_MS); }, []);
  // Beside it, the pointer keeps it as it is: grown stays grown until the pointer leaves there too, and resting stays resting.
  useEffect(() => (enabled ? registerDockHover({ hold: () => clearTimeout(timer.current), release: () => { if (nearNow.current) leave(); } }) : undefined), [enabled, leave]);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setSize((was) => (was.width === el.offsetWidth && was.height === el.offsetHeight ? was : { width: el.offsetWidth, height: el.offsetHeight })));
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame]);

  const scale = dockScale(enabled, grown);
  const f = dockFrame(size, scale);
  const style: CSSProperties = enabled
    ? { marginRight: f.marginRight, marginBottom: f.marginBottom, transform: `translate(${f.translateX}px, ${f.translateY}px) scale(${f.scale})` }
    : {};
  const handlers = enabled ? {
    onPointerEnter: (event: ReactPointerEvent) => { if (event.pointerType !== "touch") enter(); },
    onPointerLeave: (event: ReactPointerEvent) => { if (event.pointerType !== "touch") leave(); },
    // Keyboard focus grows it too, so a focus ring is never drawn at two thirds of its size; a click's focus does not.
    onFocus: (event: FocusEvent) => { if ((event.target as HTMLElement).matches?.(":focus-visible")) enter(); },
    onBlur: leave,
  } : {};
  return { style, handlers, grown };
}

/** The slot's tooltip: portaled and fixed, so the scrolling strip and the canvas root cannot clip it. */
function SlotTip({ anchor, side, label, shortcut }: { anchor: RefObject<HTMLButtonElement | null>; side: "top" | "left" | "right"; label: string; shortcut: string }) {
  const tip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = tip.current;
    const a = anchor.current?.getBoundingClientRect();
    if (!el || !a) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = side === "top" ? a.left + a.width / 2 - w / 2 : side === "right" ? a.right + 10 : a.left - 10 - w;
    const top = side === "top" ? a.top - 10 - h : a.top + a.height / 2 - h / 2;
    el.style.left = `${Math.max(4, Math.min(left, window.innerWidth - w - 4))}px`;
    el.style.top = `${Math.max(4, top)}px`;
  }, [anchor, side]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <span ref={tip} className={styles.tip} role="tooltip" data-side={side}>
      <Text variant="caption" tone="ink">{label}</Text>
      <Kbd>{shortcut}</Kbd>
    </span>,
    document.body,
  );
}

function ToolSlot({ tool, index, count, active, focused, lift, side, drag, onPress, onMenu }: {
  tool: ToolId; index: number; count: number; active: number; focused: boolean; lift: Lift; side: "top" | "left" | "right";
  drag?: ToolDrag; onPress(): void; onMenu(): void;
}) {
  const gesture = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppress = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [tip, setTip] = useState(false);
  const showTip = (delay: number) => { clearTimeout(tipTimer.current); tipTimer.current = setTimeout(() => setTip(true), delay); };
  const hideTip = () => { clearTimeout(tipTimer.current); setTip(false); };
  useEffect(() => () => clearTimeout(tipTimer.current), []);

  const down = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    // The dock grows the moment a mouse arrives, so a quick click's release can land beside the slot it pressed and the click would go
    // to the canvas. Holding the pointer from the press keeps the release, and so the click, on this slot. Touch already holds it.
    if (event.pointerType !== "touch") {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the pointer is gone */ }
    }
    if (!drag) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  };
  const move = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || !drag || g.id !== event.pointerId) return;
    if (!g.dragging) {
      if (!dragIntent(event.clientX - g.x, event.clientY - g.y, lift, event.pointerType)) return;
      g.dragging = true;
      suppress.current = true;
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the pointer is gone; the drag still follows the events it gets */ }
      drag.start(tool, event);
    }
    drag.move(event);
  };
  const finish = (event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    if (g.dragging) {
      drag?.end(tool, event.clientX, event.clientY, cancelled);
      // The release also lands as a click on the same button; it is not a request to open.
      setTimeout(() => { suppress.current = false; }, 120);
    }
  };
  const label = `${TOOLS[tool].label}${count ? `, ${count} open` : ""}`;
  return (
    <button
      ref={button}
      type="button"
      className={styles.slot}
      data-slot=""
      data-focused={focused || undefined}
      data-testid={`dock-${tool}`}
      data-tool={tool}
      data-lift={lift}
      aria-label={label}
      aria-keyshortcuts={`Alt+${index + 1}`}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") showTip(380); }}
      onPointerLeave={hideTip}
      onFocus={(event) => { let visible = false; try { visible = event.currentTarget.matches(":focus-visible"); } catch { /* no :focus-visible */ } if (visible) showTip(0); }}
      onBlur={hideTip}
      onPointerDown={(event) => { hideTip(); down(event); }}
      onPointerMove={move}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
      onClick={(event) => { if (suppress.current) { event.preventDefault(); return; } onPress(); }}
      onContextMenu={(event) => { event.preventDefault(); onMenu(); }}
    >
      <Icon name={TOOL_ICONS[tool]} size={22} active={focused} />
      {focused ? null : (
        <span className={styles.pips} aria-hidden="true" data-testid={`pips-${tool}`}>
          {Array.from({ length: Math.min(count, PIPS) }, (_, i) => <span key={i} className={styles.pip} data-on={i < active || undefined} />)}
        </span>
      )}
      {tip ? <SlotTip anchor={button} side={side} label={TOOLS[tool].label} shortcut={shortcutOf(index)} /> : null}
    </button>
  );
}

function InstanceMenu({ tool, state, model, side, onClose, openTool }: {
  tool: ToolId; state: WorkspaceState; model: WorkspaceModel; side: "top" | "left" | "right"; onClose(): void; openTool(tool: ToolId): void;
}) {
  const instances = windowsOf(state, tool);
  const wrap = useRef<HTMLDivElement>(null);
  const done = useCallback(() => onClose(), [onClose]);
  return (
    <div ref={wrap} className={styles.anchorFloat}>
      <Popover open onClose={done} side={side} label={TOOLS[tool].label} anchor={wrap}>
        {instances.map((window) => (
          <button key={window.id} type="button" role="menuitem" aria-current={window.id === state.focused || undefined} className={styles.menuItem} onClick={() => { model.restore(window.id); done(); }}>
            <Icon name={TOOL_ICONS[tool]} size={18} />
            <span className={styles.menuText}>
              <Text variant="small" tone="ink">{windowTitle(state, window)}</Text>
              {window.minimized ? <Text variant="caption" tone="faint">Minimized</Text> : null}
            </span>
          </button>
        ))}
        {TOOLS[tool].multiple || !instances.length ? (
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => { openTool(tool); done(); }}>
            <Icon name="plus" size={18} />
            <span className={styles.menuText}><Text variant="small" tone="ink">{instances.length ? "New window" : `Open ${TOOLS[tool].label}`}</Text></span>
          </button>
        ) : null}
        {instances.length ? (
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => { instances.forEach((window) => model.close(window.id)); done(); }}>
            <Icon name="close" size={18} />
            <span className={styles.menuText}><Text variant="small" tone="critical">{instances.length > 1 ? "Close all" : "Close"}</Text></span>
          </button>
        ) : null}
      </Popover>
    </div>
  );
}

export const CommandCenter = memo(function CommandCenter({ state, height, drag, place = "bottom", room, magnify = false, compact = false }: CommandCenterProps) {
  const model = useWorkspaceModel();
  const { notice, node } = useDockNotice();
  const upright = isUprightDock(place);
  const roomy = !compact && !upright;
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const coarse = useMedia("(pointer: coarse)");
  const [menu, setMenu] = useState<ToolId | null>(null);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [managing, setManaging] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const lifts = useRef<number | null>(null);
  const [scrolling, setScrolling] = useState(false);

  const side = place === "left" ? "right" : place === "right" ? "left" : "top";
  const lift: Lift = place === "left" ? "right" : place === "right" ? "left" : "up";
  const focusedTool = state.windows.find((item) => item.id === state.focused)?.tool ?? null;
  const focusIndex = focusedTool ? LAUNCHER_TOOLS.indexOf(focusedTool) : -1;
  const zoomLabel = `${Math.round(state.camera.zoom * 100)}%`;
  const held = layoutOpen || managing || menu !== null;
  const frame = useRef<HTMLDivElement>(null);
  const magnified = useMagnify(magnify && !reduced && !coarse, held, frame);

  const openTool = useCallback((tool: ToolId) => { if (!model.open(tool)) notice(WORKSPACE_FULL); }, [model, notice]);
  const press = (tool: ToolId) => {
    const instances = windowsOf(state, tool);
    if (!instances.length) openTool(tool);
    else if (!TOOLS[tool].multiple) model.summon(tool);
    else if (instances.length === 1) model.restore(instances[0].id);
    else setMenu(tool);
  };

  // The strip scrolls only when the room is short; otherwise it stays unclipped so a slot can rise under the pointer.
  useEffect(() => {
    const el = strip.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const check = () => setScrolling(upright ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(check);
    observer.observe(el);
    check();
    return () => observer.disconnect();
  }, [upright, room]);
  useEffect(() => {
    if (scrolling && focusIndex >= 0) strip.current?.querySelectorAll<HTMLElement>("[data-slot]")[focusIndex]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [scrolling, focusIndex]);

  // Per-slot swell under a mouse, written straight to the DOM: no React render per pointer move.
  const swell = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!magnify || event.pointerType !== "mouse" || reduced) return;
    const { clientX, clientY } = event;
    const box = frame.current;
    const scale = box && box.offsetWidth ? box.getBoundingClientRect().width / box.offsetWidth || 1 : 1;
    if (lifts.current !== null) cancelAnimationFrame(lifts.current);
    lifts.current = requestAnimationFrame(() => {
      strip.current?.querySelectorAll<HTMLElement>("[data-slot]").forEach((slot) => {
        const r = slot.getBoundingClientRect();
        const d = upright ? clientY - (r.top + r.height / 2) : clientX - (r.left + r.width / 2);
        slot.style.setProperty("--lift", slotLift(d / scale).toFixed(3));
      });
    });
  };
  const calm = () => { strip.current?.querySelectorAll<HTMLElement>("[data-slot]").forEach((slot) => slot.style.removeProperty("--lift")); };
  useEffect(() => () => { if (lifts.current !== null) cancelAnimationFrame(lifts.current); }, []);

  const arrows = (event: KeyboardEvent<HTMLDivElement>) => {
    const prev = upright ? "ArrowUp" : "ArrowLeft";
    const next = upright ? "ArrowDown" : "ArrowRight";
    if (event.key !== prev && event.key !== next && event.key !== "Home" && event.key !== "End") return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")).filter((el) => !el.closest('[role="menu"]'));
    const at = controls.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    const to = event.key === "Home" ? 0 : event.key === "End" ? controls.length - 1 : (at + (event.key === next ? 1 : -1) + controls.length) % controls.length;
    controls[to].focus();
  };

  const style = { "--dock-h": `${height}px`, "--dock-room": room ? `${room}px` : "100%" } as CSSProperties;
  return (
    <div className={styles.dock} data-place={place} data-upright={upright || undefined} style={style} data-testid="workspace-dock-root">
      <div ref={frame} className={styles.frame} data-grown={magnified.grown ? "yes" : "no"} data-magnify={magnify || undefined} data-testid="workspace-dock-frame" style={magnified.style} {...magnified.handlers}>
        <Plane level="float" radius="lg" role="toolbar" aria-label="Command Center" aria-orientation={upright ? "vertical" : "horizontal"} className={styles.plate} data-testid="workspace-dock" onKeyDown={arrows}>
          <div ref={strip} className={styles.strip} data-scroll={scrolling || undefined} data-testid="dock-tool-strip" onPointerMove={swell} onPointerLeave={calm}>
            {LAUNCHER_TOOLS.map((tool, index) => {
              const instances = windowsOf(state, tool);
              return (
                <div key={tool} className={styles.slotWrap}>
                  <ToolSlot tool={tool} index={index} drag={drag} lift={lift} side={side} count={instances.length} active={instances.filter((item) => !item.minimized).length}
                    focused={focusedTool === tool} onPress={() => press(tool)} onMenu={() => { if (instances.length) setMenu(tool); }} />
                  {menu === tool ? <InstanceMenu tool={tool} state={state} model={model} side={side} onClose={() => setMenu(null)} openTool={openTool} /> : null}
                </div>
              );
            })}
            <span className={styles.marker} aria-hidden="true" data-visible={focusIndex >= 0 || undefined} style={{ "--i": Math.max(0, focusIndex) } as CSSProperties} />
          </div>
          <span className={styles.divider} aria-hidden="true" />
          <LayoutMenu state={state} model={model} side={side} roomy={roomy} compact={compact} notify={notice} onOpenChange={setLayoutOpen} />
          <IconButton icon="layers" size="small" bare label="Windows" aria-haspopup="dialog" data-testid="dock-windows" onClick={() => setManaging(true)} />
          {(roomy || upright) && state.layout === "free" ? <IconButton icon="expand" size="small" bare label="Fit Workspace" data-testid="canvas-fit" onClick={() => model.fit()} /> : null}
          {(roomy || upright) && state.layout === "free" ? <IconButton icon="reset" size="small" bare label="Reset View" data-testid="canvas-reset" onClick={() => model.resetView()} /> : null}
          {!compact && state.layout === "free" ? (
            <button type="button" className={styles.zoom} aria-label={`Zoom ${zoomLabel}. Press for actual size`} title="Actual size" data-testid="canvas-zoom" onClick={() => model.zoomTo(1)}>
              <Text variant="micro" tone="soft">{zoomLabel}</Text>
            </button>
          ) : null}
        </Plane>
      </div>
      {node}
      <WindowsSheet open={managing} onClose={() => setManaging(false)} state={state} model={model} notify={notice} />
    </div>
  );
});
