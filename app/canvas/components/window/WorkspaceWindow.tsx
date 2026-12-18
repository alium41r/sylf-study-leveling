"use client";

// One window on the canvas. Native: workspace/WorkspaceWindow.tsx. The frame is cheap and always present; only its content is
// managed (ToolHost). Dragging and resizing write straight to the element's style and commit to the model once, on release.
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { GRID, OVERVIEW_ZOOM, WORLD, clamp, snapToGrid, type Rect } from "@/lib/workspace/canvas";
import { TOOLS } from "@/lib/workspace/tools";
import type { ToolState } from "@/lib/workspace/windows";
import { useWorkspaceModel } from "@/lib/workspace/react";
import { Icon, IconButton, Text, TOOL_ICONS } from "@/app/canvas/components/ui";
import type { WindowViewProps } from "../shell-contracts";
import { FillArrangeContext } from "./arrange-context";
import { RESIZE_HANDLES, resizeRect, type ResizeHandle } from "./resize";
import { ToolHost, ToolResting } from "./ToolHost";
import styles from "./WorkspaceWindow.module.css";

const DRAG_SLOP = 2;
const HANDLE_CLASS: Record<ResizeHandle, string> = { n: styles.hn, s: styles.hs, w: styles.hw, e: styles.he, nw: styles.hnw, ne: styles.hne, sw: styles.hsw, se: styles.hse };

function applyRect(el: HTMLElement, rect: Rect) {
  el.style.left = `${rect.x}px`;
  el.style.top = `${rect.y}px`;
  el.style.width = `${rect.width}px`;
  el.style.height = `${rect.height}px`;
  el.style.transform = "";
}

/** True while the camera is below the overview zoom. Re-renders only when the threshold is crossed, never per frame. */
function useLiveOverview(camera: WindowViewProps["camera"], initial: boolean, enabled: boolean) {
  const [overview, setOverview] = useState(initial);
  const [prevInitial, setPrevInitial] = useState(initial);
  if (prevInitial !== initial) { setPrevInitial(initial); setOverview(initial); }
  useEffect(() => {
    if (!enabled) return;
    return camera.subscribe((next) => setOverview((was) => { const now = next.zoom < OVERVIEW_ZOOM; return was === now ? was : now; }));
  }, [camera, enabled]);
  return enabled && overview;
}

export const WindowView = memo(function WindowView(props: WindowViewProps) {
  const { window: win, title, focused, lifecycle, fresh, fillOrder, stacked, tiled, preset, single, camera } = props;
  const model = useWorkspaceModel();
  const arrange = useContext(FillArrangeContext);
  const frameRef = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState(false);
  const spec = TOOLS[win.tool];
  const id = win.id;

  const rect: Rect = stacked ?? win;
  const overview = useLiveOverview(camera, props.overview, !stacked);
  const hidden = win.minimized || (stacked !== null && !focused && !tiled && !preset);
  const movable = !win.minimized && !single && !tiled && (stacked === null || preset);
  const bare = (tiled || stacked !== null) && win.state.bare === true;
  const rectRef = useRef(rect);
  useLayoutEffect(() => { rectRef.current = rect; }, [rect]);

  // The model's rect is the truth: after any commit (or a reflow) write it back over whatever a gesture left inline.
  useLayoutEffect(() => { if (frameRef.current) applyRect(frameRef.current, { x: rect.x, y: rect.y, width: rect.width, height: rect.height }); }, [rect.x, rect.y, rect.width, rect.height]);

  /* ── Move ── */
  const live = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ pointer: number; sx: number; sy: number; ox: number; oy: number; active: boolean } | null>(null);
  const onBarDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    model.focus(id);
    if (!movable && !tiled) return;
    drag.current = { pointer: event.pointerId, sx: event.clientX, sy: event.clientY, ox: rectRef.current.x, oy: rectRef.current.y, active: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onBarMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    const dx = event.clientX - d.sx;
    const dy = event.clientY - d.sy;
    if (!d.active) { if (Math.hypot(dx, dy) < DRAG_SLOP) return; d.active = true; setLifted(true); }
    if (tiled) { arrange?.move(id, event.clientX, event.clientY); return; }
    const zoom = stacked ? 1 : camera.get().zoom || 1;
    const r = rectRef.current;
    const x = clamp(d.ox + dx / zoom, 0, WORLD.width - r.width);
    const y = clamp(d.oy + dy / zoom, 0, WORLD.height - r.height);
    const el = frameRef.current;
    if (el) el.style.transform = `translate(${x - r.x}px, ${y - r.y}px) scale(1.012)`;
    live.current = { x, y };
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    drag.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setLifted(false);
    if (!d.active) return;
    if (tiled) { arrange?.end(id, cancelled); return; }
    const target = live.current;
    live.current = null;
    const el = frameRef.current;
    if (cancelled || !target) { if (el) applyRect(el, rectRef.current); return; }
    const x = snapToGrid(target.x);
    const y = snapToGrid(target.y);
    const r = rectRef.current;
    if (el) { el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.transform = ""; }
    if (x !== r.x || y !== r.y) model.move(id, x, y);
    else if (el) applyRect(el, r);
  };

  const onBarKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!movable) return;
    const step = event.key === "ArrowLeft" ? [-1, 0] : event.key === "ArrowRight" ? [1, 0] : event.key === "ArrowUp" ? [0, -1] : event.key === "ArrowDown" ? [0, 1] : null;
    if (!step) return;
    event.preventDefault();
    const r = rectRef.current;
    if (event.shiftKey) model.resize(id, { x: r.x, y: r.y, width: r.width + step[0] * GRID, height: r.height + step[1] * GRID });
    else model.move(id, r.x + step[0] * GRID, r.y + step[1] * GRID);
  };

  /* ── Resize ── */
  const sizing = useRef<{ pointer: number; handle: ResizeHandle; sx: number; sy: number; start: Rect; next: Rect } | null>(null);
  const onHandleDown = (handle: ResizeHandle) => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    model.focus(id);
    const start = { x: rectRef.current.x, y: rectRef.current.y, width: rectRef.current.width, height: rectRef.current.height };
    sizing.current = { pointer: event.pointerId, handle, sx: event.clientX, sy: event.clientY, start, next: start };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onHandleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const s = sizing.current;
    if (!s || s.pointer !== event.pointerId) return;
    const zoom = camera.get().zoom || 1;
    s.next = resizeRect(s.start, s.handle, (event.clientX - s.sx) / zoom, (event.clientY - s.sy) / zoom, spec.min, spec.max);
    if (frameRef.current) applyRect(frameRef.current, s.next);
  };
  const onHandleUp = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = sizing.current;
    if (!s || s.pointer !== event.pointerId) return;
    sizing.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const el = frameRef.current;
    if (cancelled) { if (el) applyRect(el, rectRef.current); return; }
    const next = { x: snapToGrid(s.next.x), y: snapToGrid(s.next.y), width: snapToGrid(s.next.width), height: snapToGrid(s.next.height) };
    if (el) applyRect(el, next);
    model.resize(id, next);
  };

  const leaving = single || tiled;
  const toggleSize = useCallback(() => {
    if (leaving) model.setLayout("free");
    else { model.focus(id); model.setLayout("focus"); }
  }, [leaving, model, id]);
  const frame = useCallback(() => { if (movable) model.frameWindow(id); }, [movable, model, id]);
  const focusSelf = useCallback(() => model.focus(id), [model, id]);
  const openFromOverview = useCallback(() => { model.focus(id); model.frameWindow(id); }, [model, id]);
  const patchTool = useCallback((windowId: string, state: ToolState) => model.patchTool(windowId, state), [model]);

  const showHandles = focused && !overview && !stacked && !win.minimized;
  const barLabel = tiled ? `${title}. Drag to rearrange tiles.` : movable ? `${title}. Move with the arrow keys, resize with Shift and the arrow keys.` : title;

  return (
    <div
      ref={frameRef}
      role="group"
      aria-label={title}
      data-testid={`workspace-window-${id}`}
      className={`${styles.frame} ${hidden ? styles.hidden : ""} ${lifted ? `${styles.lifted} ${styles.dragging}` : ""}`}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height, zIndex: stacked && !preset ? 1 : win.z }}
      onPointerDownCapture={focusSelf}
      onFocusCapture={() => { if (!focused) { model.focus(id); model.reveal(id); } }}
      aria-hidden={hidden || undefined}
    >
      <div className={`${styles.plate} ${focused ? styles.focused : ""} ${tiled || preset ? styles.tiled : ""} ${fresh ? styles.fresh : ""}`}>
        {overview ? (
          <ToolResting tool={win.tool} title={title} overview onPress={openFromOverview} />
        ) : (
          <>
            {!bare && (
              <div className={styles.bar}>
                <div
                  className={`${styles.grab} ${movable || tiled ? styles.movable : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label={barLabel}
                  onPointerDown={onBarDown}
                  onPointerMove={onBarMove}
                  onPointerUp={(e) => endDrag(e, false)}
                  onPointerCancel={(e) => endDrag(e, true)}
                  onDoubleClick={frame}
                  onKeyDown={onBarKey}
                >
                  {focused && <span className={styles.mote} aria-hidden="true" />}
                  <span className={`${styles.icon} ${focused ? styles.iconFocused : ""}`}><Icon name={TOOL_ICONS[win.tool]} size={16} /></span>
                  <Text variant="small" tone={focused ? "ink" : "soft"} className={styles.title}>{title}</Text>
                </div>
                <div className={styles.actions}>
                  {(movable || tiled || single) && (
                    <IconButton size="small" bare icon={leaving ? "collapse" : "expand"} label={leaving ? "Return to canvas" : `Expand ${title}`} data-testid={leaving ? `window-unfill-${id}` : `window-fill-${id}`} onClick={toggleSize} />
                  )}
                  <IconButton size="small" bare icon="minus" label={`Minimize ${title}`} onClick={() => model.minimize(id)} />
                  <IconButton size="small" bare icon="close" label={`Close ${title}`} onClick={() => model.close(id)} />
                </div>
              </div>
            )}
            <ToolHost window={win} title={title} lifecycle={lifecycle} fillOrder={fillOrder} patchTool={patchTool} />
          </>
        )}
      </div>
      {showHandles && RESIZE_HANDLES.map((handle) => (
        <div
          key={handle}
          className={`${styles.handle} ${HANDLE_CLASS[handle]}`}
          data-handle={handle}
          onPointerDown={onHandleDown(handle)}
          onPointerMove={onHandleMove}
          onPointerUp={(e) => onHandleUp(e, false)}
          onPointerCancel={(e) => onHandleUp(e, true)}
        />
      ))}
    </div>
  );
});
