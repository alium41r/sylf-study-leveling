// Two-finger zoom for paged documents (notes and PDFs), smooth on a tablet. While the fingers move, the pages are only scaled on screen
// about the point where the fingers landed, following it as it moves: nothing is laid out again, so nothing shakes. Each step is placed
// with the layout the zoom will have, so the preview already shows where the page lands, edges and centring included. When the fingers
// lift, the document is laid out once at the new zoom, in the same commit that takes the on-screen scale away, so nothing jumps.
// Points arrive in screen coordinates: the page moves under the fingers as it zooms, so measuring against it would feed back.
import { createElement, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { Platform, View, type ScrollView } from "react-native";
import { nativePinchArea } from "@sylf/native-platform";
import { pageLayout, type Box, type Stack, type Transform } from "@sylf/shared";

// The layout and pinch maths are shared with the web's Resources reader (lib/notes/reader/page-layout); this file keeps the gesture.
const { MIN_ZOOM, MAX_ZOOM, IDENTITY, stackPages, clampPageScroll, pinchTarget } = pageLayout;
export { MIN_ZOOM, MAX_ZOOM, stackPages, clampPageScroll, pinchTarget };
export type { Box, Stack, Transform };
type Point = { x: number; y: number };
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

interface Options {
  zoom: number;
  /** The document laid out at a zoom, by the rule it renders with. */
  layoutAt(zoom: number): Stack;
  view: { width: number; height: number };
  content: { width: number; height: number };
  offset: RefObject<Point>;
  /** The fingers lifted: lay out at this zoom, scrolled here. Called in the same update that takes the on-screen scale away. */
  commit(zoom: number, scroll: Point): void;
  vertical: RefObject<ComponentRef<typeof ScrollView> | null>;
  horizontal: RefObject<ComponentRef<typeof ScrollView> | null>;
  /** The zoom as it changes, before anything is laid out: every step of a pinch, a wheel or a zoom control. */
  onZoom?(zoom: number): void;
}

export function usePagePinch({ zoom, layoutAt, view, content, offset, commit, vertical, horizontal, onZoom }: Options) {
  const stage = useRef<((transform: Transform) => void) | null>(null);
  // True from the fingers landing to their lifting: the document then draws what shrinking can bring into view, once, as it starts.
  const [pinching, setPinching] = useState(false);
  const area = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const gesture = useRef<{ start: Point; zoom: number; before: Stack; offset: Point } | null>(null);
  const settle = useRef<Point | null>(null);
  const pending = useRef<{ zoom: number; point: Point } | null>(null);
  const frame = useRef(0);
  const latest = useRef({ zoom, view, layoutAt, commit, onZoom });
  latest.current = { zoom, view, layoutAt, commit, onZoom };

  const measure = () => {
    if (Platform.OS !== "web") area.current?.measureInWindow((x, y) => { origin.current = { x, y }; });
  };
  const local = (x: number, y: number) => {
    if (Platform.OS === "web") {
      const box = (area.current as unknown as HTMLElement | null)?.getBoundingClientRect();
      if (box?.width && box.height) return { x: (x - box.left) * latest.current.view.width / box.width, y: (y - box.top) * latest.current.view.height / box.height };
    }
    return { x: x - origin.current.x, y: y - origin.current.y };
  };
  const finish = (next: number, scroll: Point) => {
    settle.current = scroll;
    offset.current = scroll;
    latest.current.zoom = next;
    latest.current.commit(next, scroll);
  };
  const zoomBy = (factor: number, x?: number, y?: number) => {
    if (gesture.current || !(factor > 0)) return;
    const current = latest.current;
    const next = clamp((pending.current?.zoom ?? current.zoom) * factor, MIN_ZOOM, MAX_ZOOM);
    pending.current = { zoom: next, point: { x: x ?? current.view.width / 2, y: y ?? current.view.height / 2 } };
    current.onZoom?.(next);
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const target = pending.current;
      pending.current = null;
      const { zoom, view, layoutAt } = latest.current;
      if (!target || target.zoom === zoom) return;
      const { scroll } = pinchTarget(layoutAt(zoom), layoutAt(target.zoom), view, offset.current, target.point, target.point);
      finish(target.zoom, scroll);
    });
  };
  const wheelZoom = useRef(zoomBy);
  wheelZoom.current = zoomBy;
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = area.current as unknown as HTMLElement | null;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const point = local(event.clientX, event.clientY);
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1;
      wheelZoom.current(Math.exp(-event.deltaY * units * 0.01), point.x, point.y);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onPagePinch = (phase: "start" | "move" | "end", raw: number, sx: number, sy: number) => {
    if (phase === "start") {
      measure();
      pending.current = null;
      gesture.current = { start: { x: sx, y: sy }, zoom, before: layoutAt(zoom), offset: { ...offset.current } };
      setPinching(true);
      onZoom?.(zoom);
      return;
    }
    const g = gesture.current;
    if (!g) return;
    // Both points through the same origin, so a measurement that lands mid-gesture moves nothing.
    const start = local(g.start.x, g.start.y), point = local(sx, sy);
    // The zoom stays within its limits while the fingers move, so letting go never jumps.
    const next = clamp(g.zoom * raw, MIN_ZOOM, MAX_ZOOM);
    onZoom?.(next);
    const { scroll, transform } = pinchTarget(g.before, layoutAt(next), view, g.offset, start, point);
    if (phase !== "end") { stage.current?.(transform); return; }
    gesture.current = null;
    stage.current?.(IDENTITY);
    setPinching(false);
    finish(next, scroll);
  };

  // The commit lays out the new zoom and takes the on-screen scale away; the scroll goes with it. Android runs scroll commands before
  // the layout they arrive with, so the content stays grown to the largest zoom until this commit and the scroll is never cut short.
  useLayoutEffect(() => {
    if (pinching) return;
    const landing = settle.current;
    const current = offset.current;
    const target = clampPageScroll(landing ?? current, content, view);
    if (!landing && current.x === target.x && current.y === target.y) return;
    settle.current = null;
    if (current.x !== target.x || current.y !== target.y) {
      // Resizing may shrink the native scroll extent without sending a scroll event. Keep the virtual ink slices in bounds too.
      offset.current = target;
      commit(zoom, target);
    }
    vertical.current?.scrollTo({ y: target.y, animated: false });
    horizontal.current?.scrollTo({ x: target.x, animated: false });
  });

  // Where the build has a pinch area over the whole document, it reports the pinch and the pages leave it alone.
  return { stage, pinching, area, zoomBy, onAreaLayout: measure, onPagePinch, inkPinch: nativePinchArea() ? undefined : onPagePinch };
}

/**
 * What a pinch scales on screen. The transform is this view's own state, so a finger moving renders this view and not the document in
 * it. Around it, where the build has one, the pinch area that hears two fingers anywhere over the document: margins, gaps, two pages.
 */
export function PinchStage({ stage, onPagePinch, children }: { stage: RefObject<((transform: Transform) => void) | null>; onPagePinch: ReturnType<typeof usePagePinch>["onPagePinch"]; children: ReactNode }) {
  const [transform, setTransform] = useState(IDENTITY);
  useLayoutEffect(() => { stage.current = setTransform; return () => { stage.current = null; }; }, [stage]);
  // At rest there is no transform at all: on the web even an identity transform makes a containing block, which moves the editor's popups.
  // Never flattened away, so the first transform does not create a view and move the pages under the fingers, which cancels the pinch.
  const moved = transform !== IDENTITY;
  const scaled = createElement(View, { collapsable: false, style: moved ? { flex: 1, transformOrigin: "0 0", transform: [{ translateX: transform.x }, { translateY: transform.y }, { scale: transform.scale }] } : { flex: 1 } }, children);
  const Area = nativePinchArea();
  return Area ? createElement(Area, { style: { flex: 1 }, onPinch: (event) => { const { phase, scale, x, y } = event.nativeEvent; onPagePinch(phase, scale, x, y); } }, scaled) : scaled;
}
