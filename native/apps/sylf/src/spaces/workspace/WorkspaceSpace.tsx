// The Workspace Space: a large, finite canvas with tools resting on it, and a Command Center to reach them. All of its state is
// the model's. This file only decides what each window may do right now: which windows are in view, how much of each stays
// alive, what the chrome covers, and whether the window is wide enough for a canvas at all.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Icon, Plane, Stack, Text, useNotice, useNoticeClearance, useTheme, useWindowClass, type ViewHandle } from "@sylf/design-system";
import { OVERVIEW_ZOOM, LAUNCHER_TOOLS, ZOOM, canvasSylvieWindow, isUprightDock, type DockPlace, fillTiles, openWindows, presetTiles, screenToWorld, pinchRegions, planLifecycles, seenWindowIds, windowTitle, TOOLS, type Point, type Rect, type Size, type ToolId } from "@sylf/spaces";
import { useShellMetrics, useSpaces, useSylvieCanvasModel, useWorkspaceModel, useWorkspaceState } from "../../shell/context";
import { AskBar, ASK_BAR_HEIGHT, ASK_BESIDE_MIN_WIDTH } from "./sylvie/AskBar";
import { STRIP_HEIGHT } from "./sylvie/SeeStrip";
import { SylvieCanvasProvider } from "./sylvie/SylvieCanvasContext";
import { SylvieLayer } from "./sylvie/SylvieLayer";
import { PILL_HEIGHT, StatusPill } from "./sylvie/StatusPill";
import { useKeyboardLift } from "../../shell/useKeyboardLift";
import { CommandCenter, type ToolDrag } from "./CommandCenter";
import { TOOL_ICONS } from "./icons";
import { DockShelf, TOOLS_HANDLE_HEIGHT } from "./DockShelf";
import { useCamera } from "./useCamera";
import { useWorkspaceKeys } from "./workspace-keys";
import { WindowView } from "./WorkspaceWindow";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { DropPreview, FillArrangeContext, FillSeams, dropZone } from "./FillDividers";
import { useDropTarget } from "./drop";
import { openDocumentWindow } from "./notes/open-window";
import { importPdfBytes } from "./notes/pdf/pdf-import";
import { useNotesLibrary } from "../../shell/notes/library";

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, index) => id === b[index]);
/** The width, inside the gutters, below which Sylvie's ask bar sits above the Command Center rather than beside it. */
const ASK_BESIDE_FROM = 900;

export default function WorkspaceSpace() {
  const lifted = useKeyboardLift();
  const { space } = useTheme();
  const { size } = useWindowClass();
  const { control, edge, insets, top } = useShellMetrics();
  const { state: { activeSpace } } = useSpaces();
  const spaceActive = activeSpace === "workspace";
  const model = useWorkspaceModel();
  const state = useWorkspaceState();
  const notice = useNotice();
  const [viewport, setViewport] = useState<Size | null>(null);
  const { camera, commit, stop } = useCamera(model, state.camera, viewport);
  const regions = useMemo(() => pinchRegions(state), [state]);
  const [seen, setSeen] = useState<string[]>([]);
  const [overview, setOverview] = useState(state.camera.zoom < OVERVIEW_ZOOM);
  const [hand, setHand] = useState(false);
  const mountedIds = useRef(new Set(state.windows.map((window) => window.id)));
  const compact = size === "compact";
  // Sylvie on the canvas: only in the free Canvas layout on a wide screen. Her window steps aside and her cards take its place.
  const sylvieCanvas = useSylvieCanvasModel();
  const canvasWindow = compact ? null : canvasSylvieWindow(state);
  const canvasId = canvasWindow?.id ?? null;
  const obstacles = useMemo(() => state.windows.filter((window) => !window.minimized && window.id !== canvasId).map(({ x, y, width, height }) => ({ x, y, width, height })), [state.windows, canvasId]);
  const userMoved = useCallback(() => { if (canvasId && sylvieCanvas.state().follow) sylvieCanvas.setFollow(false); }, [canvasId, sylvieCanvas]);
  const dockHeight = control + space.sm * 2 + 8;
  const barTop = top + control + space.xs;
  const clearTop = barTop + (canvasId ? PILL_HEIGHT + space.sm : 0);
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
    : dockHeight + edge * 2 + insets.bottom + (canvasId ? (askBeside ? STRIP_HEIGHT : ASK_BAR_HEIGHT + STRIP_HEIGHT + space.xs) : 0);
  const dockTop = barTop + space.xs;
  const dockRoom = !viewport ? undefined : upright ? viewport.height - dockTop - insets.bottom - edge : viewport.width - frameLeft - frameRight - (askBeside ? ASK_BESIDE_MIN_WIDTH + space.sm : 0);
  useNoticeClearance(clearBottom);
  const library = useNotesLibrary();
  const root = useRef<ViewHandle>(null);
  const point = useSharedValue<Point>({ x: 0, y: 0 });
  const origin = useSharedValue<Point>({ x: 0, y: 0 });
  const [placing, setPlacing] = useState<ToolId | null>(null);
  const drag = useMemo<ToolDrag>(() => ({
    point,
    start(tool) {
      stop();
      root.current?.measureInWindow((x, y) => { origin.value = { x, y }; });
      setPlacing(tool);
    },
    end(tool, x, y, cancelled) {
      setPlacing(null);
      if (cancelled || !viewport) return;
      root.current?.measureInWindow((left, top) => {
        const at = { x: x - left, y: y - top };
        if (at.x < areaLeft || at.x >= viewport.width - areaRight || at.y < clearTop || at.y >= viewport.height - clearBottom) return;
        commit({ x: camera.x.value, y: camera.y.value, zoom: camera.zoom.value });
        if (!model.openAt(tool, at)) notice("The Workspace is full. Close a window first.");
      });
    },
  }), [point, origin, stop, viewport, areaLeft, areaRight, clearTop, clearBottom, commit, camera, model, notice]);
  const carried = useAnimatedStyle(() => ({ transform: [{ translateX: point.value.x - origin.value.x + space.sm }, { translateY: point.value.y - origin.value.y - control - space.sm }] }));
  // A drop lands where it was let go: the window's title bar sits under the pointer.
  const worldAt = (at: Point) => viewport ? screenToWorld({ x: at.x - 48, y: at.y - 16 }, { x: camera.x.value, y: camera.y.value, zoom: camera.zoom.value }, viewport) : null;
  useDropTarget(root, {
    onDocument: (id, at) => {
      const entry = library.getSnapshot().entries.find((e) => e.id === id);
      if (entry && !openDocumentWindow(model, entry, compact ? null : worldAt(at))) notice("The Workspace is full. Close a window first.");
    },
    onPdf: (file, at) => {
      void importPdfBytes(library, file.bytes, file.name, null).then((id) => {
        const entry = library.getSnapshot().entries.find((e) => e.id === id);
        if (entry && !openDocumentWindow(model, entry, compact ? null : worldAt(at))) notice("Added to PDFs. Close a window to open it.");
      }, (error: unknown) => notice(error instanceof Error ? error.message : "That PDF could not be added."));
    },
  });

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
    setOverview(zoom < OVERVIEW_ZOOM);
    if (!viewport) return;
    const current = model.state();
    const next = compact ? (current.focused ? [current.focused] : [])
      : current.layout !== "free" ? openWindows(current).map(({ id }) => id)
      : seenWindowIds({ ...current, camera: { x, y, zoom } }, viewport);
    setSeen((previous) => (same(previous, next) ? previous : next));
  }, [model, viewport, compact]);
  useEffect(() => { const { x, y, zoom } = state.camera; refresh(x, y, zoom); }, [refresh, state.camera, state.windows, state.focused, state.layout]);
  const { x, y, zoom } = camera;
  useAnimatedReaction(
    () => Math.round(x.value / 96) * 1e8 + Math.round(y.value / 96) * 1e4 + Math.round(Math.log2(zoom.value) * 16),
    (key, previous) => { if (previous !== null && key !== previous) scheduleOnRN(refresh, x.value, y.value, zoom.value); },
  );

  useWorkspaceKeys({
    openTool(index) { const tool = LAUNCHER_TOOLS[index]; if (tool && !model.open(tool)) notice("The Workspace is full. Close a window first."); },
    closeFocused() { if (state.focused) model.close(state.focused); },
    minimizeFocused() { if (state.focused) model.minimize(state.focused); },
    cycle: model.cycle,
    layout: model.setLayout,
    fit: model.fit,
    reset: model.resetView,
    frameFocused() { if (state.focused) model.frameWindow(state.focused); },
    zoomIn() { model.zoomBy(ZOOM.step); },
    zoomOut() { model.zoomBy(1 / ZOOM.step); },
    pan(dx, dy) { userMoved(); const resting = model.state().camera; model.commitCamera({ ...resting, x: resting.x + dx / resting.zoom, y: resting.y + dy / resting.zoom }); },
    leaveFocus() { if (state.layout === "free") return false; model.setLayout("free"); return true; },
    hand: setHand,
  });

  // Suspend all window tools (releasing live WebViews and editors) immediately whenever Workspace is not the active Space.
  const lifecycles = useMemo(() => (spaceActive ? planLifecycles(state, seen) : {}), [spaceActive, state, seen]);
  const fillOrder = useMemo(() => new Map(state.recent.map((id, index) => [id, index])), [state.recent]);
  const stackedRect = useMemo<Rect | null>(() => (compact && viewport ? { x: insets.left, y: clearTop, width: viewport.width - insets.left - insets.right, height: Math.max(0, viewport.height - clearTop - clearBottom) } : null), [compact, viewport, insets.left, insets.right, clearTop, clearBottom]);
  const fillArea = useMemo(() => (fill && viewport ? { x: insets.left, y: insets.top, width: Math.max(0, viewport.width - insets.left - insets.right), height: Math.max(0, viewport.height - insets.top - insets.bottom) } : null), [fill, viewport, insets.left, insets.right, insets.top, insets.bottom]);
  const presetBottom = state.layout === "focus" ? insets.bottom : clearBottom + (state.windows.some((window) => window.minimized) ? 36 + space.xs : 0);
  const panes = useMemo(() => {
    if (fillArea) return fillTiles(state, fillArea);
    if (!preset || !viewport) return null;
    const area = { x: areaLeft, y: clearTop, width: Math.max(0, viewport.width - areaLeft - areaRight), height: Math.max(0, viewport.height - clearTop - presetBottom) };
    return presetTiles(state, area, viewport.height > viewport.width);
  }, [fillArea, state, preset, viewport, areaLeft, areaRight, clearTop, presetBottom]);
  // Moving a tool by its title bar in full screen: where it would land, shown while dragging, applied on release.
  const [arranging, setArranging] = useState<{ id: string; x: number; y: number } | null>(null);
  const latestTile = useRef<typeof arranging>(null);
  const drop = arranging && fillArea && panes ? dropZone(panes, arranging.id, arranging.x, arranging.y) : null;
  const arrange = useMemo(() => ({
    move: (id: string, x: number, y: number) => {
      latestTile.current = { id, x, y };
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
  }), [panes, fillArea, model]);

  return (
    <SylvieCanvasProvider window={canvasWindow} obstacles={obstacles}>
    <FillArrangeContext.Provider value={arrange}>
    <Animated.View ref={root} testID="workspace-root" collapsable={false} aria-label="Workspace" style={[{ flex: 1 }, lifted]}>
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
              <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: dockHeight, alignItems: "center", justifyContent: "center", padding: space.xl }}>
                <Stack gap="xs" align="center">
                  <Text variant="title" role="heading" aria-level={1} align="center">Workspace</Text>
                  <Text variant="small" tone="soft" align="center">{compact ? "Open a tool below." : "Drag a tool up from the dock to place it, or select it to open."}</Text>
                </Stack>
              </View>
            ) : null}
            {canvasId ? <StatusPill top={barTop + space.xs} right={frameRight} /> : null}
            {fillArea ? <FillSeams area={fillArea} state={state} model={model} /> : null}
            {drop ? <DropPreview rect={drop.preview} /> : null}
            {placing ? (
              <Animated.View testID="workspace-carry" pointerEvents="none" aria-hidden style={[{ position: "absolute", left: 0, top: 0, zIndex: 20 }, carried]}>
                <Plane level="float" radius="md" style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: control, paddingHorizontal: space.md }}>
                  <Icon name={TOOL_ICONS[placing]} active />
                  <Text variant="label">{TOOLS[placing].label}</Text>
                </Plane>
              </Animated.View>
            ) : null}
            {!pageOnly ? <DockShelf state={state} model={model} tuckable={tuckTools} place={place} top={dockTop} bottom={insets.bottom + edge} safeBottom={insets.bottom}
              edges={{ left: insets.left + edge, right: insets.right + edge }} sides={{ left: frameLeft, right: frameRight }} askBeside={askBeside}
              ask={canvasId ? <AskBar beside={askBeside} /> : null}
              tools={<CommandCenter state={state} height={dockHeight} place={place} room={dockRoom} magnify={!compact} drag={!compact && state.layout === "free" ? drag : undefined} />} /> : null}
          </>
        }
      >
        {canvasId ? <SylvieLayer overview={overview} zoom={zoom} active={spaceActive} /> : null}
        {state.windows.map((window) => {
          if (window.id === canvasId) return null;
          const pane = panes?.[window.id];
          const atBottom = pane && viewport && pane.y + pane.height >= viewport.height - insets.bottom - 1;
          const bottomInset = tuckTools && !pageOnly && atBottom ? TOOLS_HANDLE_HEIGHT : 0;
          return <WindowView
            key={window.id}
            window={window}
            title={windowTitle(state, window)}
            focused={state.focused === window.id}
            lifecycle={lifecycles[window.id] ?? "suspended"}
            fresh={!mountedIds.current.has(window.id)}
            fillOrder={mountedIds.current.has(window.id) ? fillOrder.get(window.id) ?? 0 : 0}
            overview={overview && !compact && !fill && !preset}
            stacked={panes ? pane ?? null : stackedRect}
            bottomInset={bottomInset}
            tiled={fill}
            preset={preset}
            single={state.layout === "focus" && !compact}
            zoom={zoom}
          />;
        })}
      </WorkspaceCanvas>
    </Animated.View>
    </FillArrangeContext.Provider>
    </SylvieCanvasProvider>
  );
}
