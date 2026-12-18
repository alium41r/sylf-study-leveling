"use client";
// The Canvas page: a large, finite dot-grid canvas with tools resting on it and a Command Center to reach them. Port of native's
// WorkspaceSpace. All state is the model's; this file only decides what each window may do right now (what is in view, how much
// of it stays alive, what the chrome covers, whether the screen is wide enough for a canvas at all) and composes the parts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { OVERVIEW_ZOOM, ZOOM, screenToWorld, type Point, type Rect, type Size } from "@/lib/workspace/canvas";
import { planLifecycles, seenWindowIds } from "@/lib/workspace/lifecycle";
import { LAUNCHER_TOOLS, type ToolId } from "@/lib/workspace/tools";
import { canvasSylvieWindow } from "@/lib/workspace/sylvie-canvas";
import { fillTiles, isUprightDock, openWindows, pinchRegions, presetTiles, windowTitle, type DockPlace } from "@/lib/workspace/windows";
import { WorkspaceEngineProvider, useSylvieCanvasModel, useWorkspaceModel, useWorkspaceReady, useWorkspaceState } from "@/lib/workspace/react";
import type { ToolDrag } from "./shell-contracts";
import CanvasSkeleton from "./CanvasSkeleton";
import { WorkspaceCanvas, useCamera } from "./canvas";
import { FillArrangeContext, WindowView } from "./window";
import { DropPreview, FillSeams, dropZone } from "./fill";
import { CommandCenter, DockShelf, TOOLS_HANDLE_HEIGHT } from "./dock";
import { useDockNotice, WORKSPACE_FULL } from "./dock/notice";
import { useWorkspaceKeys } from "./useWorkspaceKeys";
import { useDropTarget } from "./useDropTarget";
import { ASK_BAR_HEIGHT, ASK_BESIDE_MIN_WIDTH, AskBar, PILL_HEIGHT, STRIP_HEIGHT, StatusPill, SylvieCanvasProvider, SylvieLayer } from "./sylvie";
import { CanvasNotesLibraryProvider, useCanvasNotesLibrary, type CanvasNotesLibrary } from "./tools/notes/CanvasNotesLibrary";
import { BOARD_EXTENSION } from "./tools/notes/DocumentTool";
import { Plane, Text } from "./ui";
import { useShellMetrics } from "./canvas-metrics";
import { ToolCarry } from "./ToolCarry";
import styles from "./CanvasScreen.module.css";

const XS = 4;
const SM = 8;
/** The width, inside the gutters, below which Sylvie's ask bar sits above the Command Center rather than beside it. */
const ASK_BESIDE_FROM = 900;
/** Below this width the canvas shows one tool at a time. */
const COMPACT_BELOW = 600;
const MINIMIZED_STRIP = 36;
const LIBRARY_WAIT_MS = 8000;

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, index) => id === b[index]);
const cameraKey = (x: number, y: number, zoom: number) => Math.round(x / 96) * 1e8 + Math.round(y / 96) * 1e4 + Math.round(Math.log2(zoom) * 16);

function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sync = () => setVisible(document.visibilityState !== "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  return visible;
}

function Canvas() {
  const root = useRef<HTMLDivElement>(null);
  const model = useWorkspaceModel();
  const state = useWorkspaceState();
  const sylvieCanvas = useSylvieCanvasModel();
  const metrics = useShellMetrics(root);
  const { control, edge, insets, top, topBarClear } = metrics;
  const visible = useDocumentVisible();
  const { notice, node: noticeNode } = useDockNotice();
  const library = useCanvasNotesLibrary();
  const libraryRef = useRef<CanvasNotesLibrary>(library);
  useLayoutEffect(() => { libraryRef.current = library; });

  const [viewport, setViewport] = useState<Size | null>(null);
  const { camera, commit, stop } = useCamera(model, state.camera, viewport);
  const regions = useMemo(() => pinchRegions(state), [state]);
  const [seen, setSeen] = useState<string[]>([]);
  const [overview, setOverview] = useState(state.camera.zoom < OVERVIEW_ZOOM);
  const [hand, setHand] = useState(false);
  const [mountedIds] = useState(() => new Set(state.windows.map((window) => window.id)));
  const compact = !!viewport && viewport.width < COMPACT_BELOW;

  // Sylvie on the canvas: only in the free Canvas layout on a wide screen. Her window steps aside and her cards take its place.
  const canvasWindow = compact ? null : canvasSylvieWindow(state);
  const canvasId = canvasWindow?.id ?? null;
  const obstacles = useMemo(() => state.windows.filter((window) => !window.minimized && window.id !== canvasId).map(({ x, y, width, height }) => ({ x, y, width, height })), [state.windows, canvasId]);
  const userMoved = useCallback(() => { if (canvasId && sylvieCanvas.state().follow) sylvieCanvas.setFollow(false); }, [canvasId, sylvieCanvas]);

  const dockHeight = control + SM * 2 + 8;
  const barTop = top;
  const clearTop = barTop + topBarClear + (canvasId ? PILL_HEIGHT + SM : 0);
  const empty = !state.windows.some((window) => !window.minimized);
  const pageOnly = state.layout === "fill" && state.windows.some((window) => !window.minimized && window.state.bare === true);
  const fill = state.layout === "fill" && (!compact || pageOnly) && !empty;
  const tuckTools = !compact && (state.layout === "focus" || fill);
  const preset = !compact && state.layout !== "free" && state.layout !== "fill" && !empty;
  // Where the Command Center rests. A compact screen, and a layout that tucks the tools away, keep it along the bottom, where its
  // handle is. Upright against a side, it takes its own width and a gutter from that side of the canvas.
  const place: DockPlace = compact || tuckTools ? "bottom" : state.dock;
  const upright = isUprightDock(place);
  const dockSpan = dockHeight + edge;
  const frameLeft = insets.left + edge + (place === "left" ? dockSpan : 0);
  const frameRight = insets.right + edge + (place === "right" ? dockSpan : 0);
  const areaLeft = insets.left + (place === "left" ? edge + dockSpan : 0);
  const areaRight = insets.right + (place === "right" ? edge + dockSpan : 0);
  const askBeside = !!canvasId && !upright && !!viewport && viewport.width - frameLeft - frameRight >= ASK_BESIDE_FROM;
  // Her ask bar carries the "Sylvie can see" line above it, which the canvas also keeps clear.
  const clearBottom = upright
    ? insets.bottom + edge + (canvasId ? ASK_BAR_HEIGHT + STRIP_HEIGHT + edge : 0)
    : dockHeight + edge * 2 + insets.bottom + (canvasId ? (askBeside ? STRIP_HEIGHT : ASK_BAR_HEIGHT + STRIP_HEIGHT + XS) : 0);
  const dockTop = barTop + XS;
  const dockRoom = !viewport ? undefined : upright ? viewport.height - dockTop - insets.bottom - edge : viewport.width - frameLeft - frameRight - (askBeside ? ASK_BESIDE_MIN_WIDTH + SM : 0);

  // Dragging a tool out of the Command Center onto the canvas.
  const carryRef = useRef<HTMLDivElement>(null);
  const origin = useRef({ x: 0, y: 0 });
  const pointer = useRef({ x: 0, y: 0 });
  const [placing, setPlacing] = useState<ToolId | null>(null);
  const writeCarry = useCallback(() => {
    const el = carryRef.current;
    if (el) el.style.transform = `translate3d(${pointer.current.x - origin.current.x + SM}px, ${pointer.current.y - origin.current.y - control - SM}px, 0)`;
  }, [control]);
  useEffect(() => { if (placing) writeCarry(); }, [placing, writeCarry]);
  const drag = useMemo<ToolDrag>(() => ({
    start(tool, at) {
      stop();
      const box = root.current?.getBoundingClientRect();
      origin.current = { x: box?.left ?? 0, y: box?.top ?? 0 };
      pointer.current = { x: at.clientX, y: at.clientY };
      setPlacing(tool);
    },
    move(at) { pointer.current = { x: at.clientX, y: at.clientY }; writeCarry(); },
    end(tool, clientX, clientY, cancelled) {
      setPlacing(null);
      const box = root.current?.getBoundingClientRect();
      if (cancelled || !viewport || !box) return;
      const at = { x: clientX - box.left, y: clientY - box.top };
      if (at.x < areaLeft || at.x >= viewport.width - areaRight || at.y < clearTop || at.y >= viewport.height - clearBottom) return;
      commit(camera.get());
      if (!model.openAt(tool, at)) notice(WORKSPACE_FULL);
    },
  }), [stop, writeCarry, viewport, areaLeft, areaRight, clearTop, clearBottom, commit, camera, model, notice]);

  // A drop lands where it was let go: the window's title bar sits under the pointer.
  const worldAt = useCallback((at: Point): Point | null => {
    const box = root.current?.getBoundingClientRect();
    if (!viewport || !box) return null;
    return screenToWorld({ x: at.x - box.left - 48, y: at.y - box.top - 16 }, camera.get(), viewport);
  }, [viewport, camera]);
  const openDocument = useCallback((id: string, at: Point) => {
    const note = libraryRef.current.snapshot.notes.find((n) => n.id === id);
    if (!note) return;
    const descriptor = note.view.descriptor;
    const tool: ToolId = descriptor.kind === "pdf" ? "pdfs" : descriptor.kind === "notebook" && descriptor.extensions[BOARD_EXTENSION] === true ? "whiteboard" : "notes";
    const existing = model.state().windows.find((w) => w.state.document === id);
    if (existing) { model.focus(existing.id); model.reveal(existing.id); return; }
    const opened = model.open(tool, { document: id, title: descriptor.title });
    if (!opened) return void notice(WORKSPACE_FULL);
    const world = model.state().layout === "free" && !compact ? worldAt(at) : null;
    if (world) model.move(opened, world.x, world.y);
  }, [model, notice, compact, worldAt]);
  const importPdf = useCallback(async (file: { name: string; bytes: Uint8Array }, at: Point) => {
    const waitFor = Date.now() + LIBRARY_WAIT_MS;
    if (libraryRef.current.status !== "ready") notice("Opening your notes… try the drop again in a moment");
    while (libraryRef.current.status === "opening" && Date.now() < waitFor) await new Promise((r) => setTimeout(r, 200));
    const current = libraryRef.current;
    if (current.status !== "ready") return void notice(current.status === "signed-out" ? "Sign in to add PDFs." : "Your notes are not open yet. Try the drop again in a moment.");
    try {
      const id = await current.importPdf(new File([file.bytes as BlobPart], file.name, { type: "application/pdf" }));
      const added = await new Promise<boolean>((resolve) => setTimeout(() => resolve(libraryRef.current.snapshot.notes.some((n) => n.id === id)), 0));
      if (added) openDocument(id, at);
      else notice("Added to PDFs.");
    } catch (error) {
      notice(error instanceof Error ? error.message : "That PDF could not be added.");
    }
  }, [notice, openDocument]);
  const { over } = useDropTarget(root, { onDocument: openDocument, onPdf: (file, at) => void importPdf(file, at) });

  useEffect(() => {
    if (viewport) model.setFrame({ viewport, insets: { top: clearTop, right: frameRight, bottom: clearBottom, left: frameLeft } });
  }, [model, viewport, clearTop, clearBottom, frameRight, frameLeft]);
  useEffect(() => () => { model.flush(); model.detach(); }, [model]);
  // One tool at a time has to be some tool: a compact window never shows nothing while windows are open.
  useEffect(() => {
    if (!compact || state.focused) return;
    const next = state.recent.find((id) => state.windows.some((window) => window.id === id && !window.minimized));
    if (next) model.focus(next);
  }, [compact, model, state.focused, state.recent, state.windows]);

  // What is in view is checked as the camera moves, but only in steps, so a gesture renders nothing until a window actually
  // crosses the edge of the view.
  const refresh = useCallback((x: number, y: number, zoom: number) => {
    setOverview((previous) => (previous === zoom < OVERVIEW_ZOOM ? previous : zoom < OVERVIEW_ZOOM));
    if (!viewport) return;
    const current = model.state();
    const next = compact ? (current.focused ? [current.focused] : [])
      : current.layout !== "free" ? openWindows(current).map(({ id }) => id)
      : seenWindowIds({ ...current, camera: { x, y, zoom } }, viewport);
    setSeen((previous) => (same(previous, next) ? previous : next));
  }, [model, viewport, compact]);
  // Re-checks what is in view whenever the model moves it; the state it sets is derived from the camera, an external store.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { const { x, y, zoom } = camera.get(); refresh(x, y, zoom); }, [refresh, camera, state.camera, state.windows, state.focused, state.layout]);
  useEffect(() => {
    let last = cameraKey(camera.get().x, camera.get().y, camera.get().zoom);
    return camera.subscribe(({ x, y, zoom }) => {
      const key = cameraKey(x, y, zoom);
      if (key === last) return;
      last = key;
      refresh(x, y, zoom);
    });
  }, [camera, refresh]);

  useWorkspaceKeys({
    openTool(index) { const tool = LAUNCHER_TOOLS[index]; if (tool && !model.open(tool)) notice(WORKSPACE_FULL); },
    closeFocused() { const focused = model.state().focused; if (focused) model.close(focused); },
    minimizeFocused() { const focused = model.state().focused; if (focused) model.minimize(focused); },
    cycle: model.cycle,
    layout: model.setLayout,
    fit: model.fit,
    reset: model.resetView,
    frameFocused() { const focused = model.state().focused; if (focused) model.frameWindow(focused); },
    zoomIn() { model.zoomBy(ZOOM.step); },
    zoomOut() { model.zoomBy(1 / ZOOM.step); },
    pan(dx, dy) { userMoved(); const resting = model.state().camera; model.commitCamera({ ...resting, x: resting.x + dx / resting.zoom, y: resting.y + dy / resting.zoom }); },
    leaveFocus() { if (model.state().layout === "free") return false; model.setLayout("free"); return true; },
    hand: setHand,
  });

  // A hidden tab keeps no live tools: everything suspends until it is shown again.
  const lifecycles = useMemo(() => (visible ? planLifecycles(state, seen) : {}), [visible, state, seen]);
  const fillOrder = useMemo(() => new Map(state.recent.map((id, index) => [id, index])), [state.recent]);
  const stackedRect = useMemo<Rect | null>(() => (compact && viewport ? { x: insets.left, y: clearTop, width: viewport.width - insets.left - insets.right, height: Math.max(0, viewport.height - clearTop - clearBottom) } : null), [compact, viewport, insets.left, insets.right, clearTop, clearBottom]);
  const fillArea = useMemo(() => (fill && viewport ? { x: insets.left, y: insets.top, width: Math.max(0, viewport.width - insets.left - insets.right), height: Math.max(0, viewport.height - insets.top - insets.bottom) } : null), [fill, viewport, insets.left, insets.right, insets.top, insets.bottom]);
  const presetBottom = state.layout === "focus" ? insets.bottom : clearBottom + (state.windows.some((window) => window.minimized) ? MINIMIZED_STRIP + XS : 0);
  const panes = useMemo(() => {
    if (fillArea) return fillTiles(state, fillArea);
    if (!preset || !viewport) return null;
    const area = { x: areaLeft, y: clearTop, width: Math.max(0, viewport.width - areaLeft - areaRight), height: Math.max(0, viewport.height - clearTop - presetBottom) };
    return presetTiles(state, area, viewport.height > viewport.width);
  }, [fillArea, state, preset, viewport, areaLeft, areaRight, clearTop, presetBottom]);

  // Moving a tool by its title bar in full screen: where it would land, shown while dragging, applied on release.
  const [arranging, setArranging] = useState<{ id: string; x: number; y: number } | null>(null);
  const latestTile = useRef<{ id: string; x: number; y: number } | null>(null);
  const drop = arranging && fillArea && panes ? dropZone(panes, arranging.id, arranging.x, arranging.y) : null;
  const arrange = useMemo(() => {
    const local = (id: string, clientX: number, clientY: number) => {
      const box = root.current?.getBoundingClientRect();
      return { id, x: clientX - (box?.left ?? 0), y: clientY - (box?.top ?? 0) };
    };
    return {
      move: (id: string, clientX: number, clientY: number) => {
        latestTile.current = local(id, clientX, clientY);
        setArranging(latestTile.current);
      },
      end: (id: string, cancelled: boolean) => {
        const current = latestTile.current;
        latestTile.current = null;
        setArranging(null);
        if (cancelled || current?.id !== id || !panes || !fillArea) return;
        const target = dropZone(panes, id, current.x, current.y);
        if (target) model.dockFill(fillArea, id, target.target, target.zone);
      },
    };
  }, [panes, fillArea, model]);

  return (
    <SylvieCanvasProvider window={canvasWindow} obstacles={obstacles}>
      <FillArrangeContext.Provider value={arrange}>
        <div ref={root} className={styles.canvas} data-testid="canvas-root">
          <WorkspaceCanvas
            camera={camera}
            viewport={viewport}
            regions={regions}
            stacked={compact || fill || preset}
            hand={hand && !compact && !fill && !preset}
            commit={commit}
            stop={stop}
            onViewport={setViewport}
            onUserMove={userMoved}
            overlay={
              <>
                {empty ? (
                  <div className={styles.empty} style={{ bottom: dockHeight, pointerEvents: "none" }}>
                    <Text variant="title" as="h2">Workspace</Text>
                    <Text variant="small" tone="soft">{compact ? "Open a tool below." : "Drag a tool up from the dock to place it, or select it to open."}</Text>
                  </div>
                ) : null}
                {canvasId ? <StatusPill top={barTop + topBarClear} right={frameRight} /> : null}
                {fillArea ? <FillSeams area={fillArea} state={state} model={model} /> : null}
                {drop ? <DropPreview rect={drop.preview} /> : null}
                {placing ? <ToolCarry ref={carryRef} tool={placing} control={control} /> : null}
                {over ? <div className={styles.dropHint} style={{ pointerEvents: "none" }} aria-hidden><Plane level="float" radius="md" style={{ padding: "8px 16px" }}><Text variant="label">Drop to open</Text></Plane></div> : null}
                {!pageOnly ? (
                  <DockShelf
                    state={state}
                    model={model}
                    tuckable={tuckTools}
                    place={place}
                    top={dockTop}
                    bottom={insets.bottom + edge}
                    safeBottom={insets.bottom}
                    edges={{ left: insets.left + edge, right: insets.right + edge }}
                    sides={{ left: frameLeft, right: frameRight }}
                    askBeside={askBeside}
                    ask={canvasId ? <AskBar beside={askBeside} /> : null}
                    tools={<CommandCenter state={state} height={dockHeight} place={place} room={dockRoom} magnify={!compact} drag={!compact && state.layout === "free" ? drag : undefined} />}
                  />
                ) : null}
                {noticeNode}
              </>
            }
          >
            {canvasId ? <SylvieLayer overview={overview} camera={camera} active={visible} /> : null}
            {state.windows.map((window) => {
              if (window.id === canvasId) return null;
              const pane = panes?.[window.id];
              const atBottom = pane && viewport && pane.y + pane.height >= viewport.height - insets.bottom - 1;
              const bottomInset = tuckTools && !pageOnly && atBottom ? TOOLS_HANDLE_HEIGHT : 0;
              const fresh = !mountedIds.has(window.id);
              return (
                <WindowView
                  key={window.id}
                  window={window}
                  title={windowTitle(state, window)}
                  focused={state.focused === window.id}
                  lifecycle={lifecycles[window.id] ?? "suspended"}
                  fresh={fresh}
                  fillOrder={fresh ? 0 : fillOrder.get(window.id) ?? 0}
                  overview={overview && !compact && !fill && !preset}
                  stacked={panes ? pane ?? null : stackedRect}
                  bottomInset={bottomInset}
                  tiled={fill}
                  preset={preset}
                  single={state.layout === "focus" && !compact}
                  camera={camera}
                />
              );
            })}
          </WorkspaceCanvas>
        </div>
      </FillArrangeContext.Provider>
    </SylvieCanvasProvider>
  );
}

function Inner() {
  const ready = useWorkspaceReady();
  const [skeleton, setSkeleton] = useState(true);
  const leaving = ready;
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setSkeleton(false), 240);
    return () => clearTimeout(timer);
  }, [ready]);
  return (
    <div className={styles.root} aria-label="Canvas" role="region" tabIndex={0} data-testid="canvas-screen">
      <h1 className={styles.sr}>Canvas</h1>
      {ready ? <Canvas /> : null}
      {skeleton ? <div className={`${styles.skeleton}${leaving ? ` ${styles.leaving}` : ""}`}><CanvasSkeleton /></div> : null}
    </div>
  );
}

export default function CanvasScreen() {
  return (
    <WorkspaceEngineProvider>
      <CanvasNotesLibraryProvider>
        <Inner />
      </CanvasNotesLibraryProvider>
    </WorkspaceEngineProvider>
  );
}
