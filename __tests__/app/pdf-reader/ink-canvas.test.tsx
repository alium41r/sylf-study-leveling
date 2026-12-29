// @vitest-environment jsdom
// The shared writing surface Notes and Resources both draw on (ported from Sylf Native's InkView.web). These replace the old web
// InkController tests: every coalesced sample is kept, a palm under the pen is ignored, a second finger turns a stroke into a pinch,
// a hovering pen leaves fingers free, the pen's eraser end erases, and one eraser sweep is one undo step.
import { cleanup, render } from "@testing-library/react";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import InkCanvas, { type InkCanvasProps } from "@/app/components/pdf-reader/InkCanvas";
import { DEFAULT_TOOL, InkScene, type InkToolState } from "@/lib/notes/reader";

afterEach(cleanup);

type Init = { id?: number; type?: string; x: number; y: number; button?: number; buttons?: number; primary?: boolean; pressure?: number; coalesced?: { x: number; y: number }[] };
function pointer(kind: string, init: Init): Event {
  const event = new MouseEvent(kind, { bubbles: true, cancelable: true, button: init.button ?? 0, buttons: init.buttons ?? (kind === "pointerup" ? 0 : 1), clientX: init.x, clientY: init.y });
  const fields = (x: number, y: number) => ({ clientX: x, clientY: y, pressure: init.pressure ?? 0.5, tiltX: 0, tiltY: 0, twist: 0, tangentialPressure: 0, timeStamp: 0, pointerType: init.type ?? "pen" });
  Object.defineProperties(event, {
    pointerId: { value: init.id ?? 1 },
    pointerType: { value: init.type ?? "pen" },
    isPrimary: { value: init.primary ?? true },
    pressure: { value: init.pressure ?? 0.5 },
    tiltX: { value: 0 }, tiltY: { value: 0 }, twist: { value: 0 }, tangentialPressure: { value: 0 },
    getCoalescedEvents: { value: () => (init.coalesced ?? []).map((p) => fields(p.x, p.y)) },
  });
  return event;
}

function surface(overrides: Partial<InkCanvasProps> & { tool?: InkToolState } = {}) {
  const doc = new Y.Doc();
  const scene = new InkScene(doc);
  const props: InkCanvasProps = {
    scene,
    camera: { x: 0, y: 0, zoom: 1 },
    width: 400,
    height: 400,
    tool: { ...DEFAULT_TOOL },
    mode: "write",
    selection: [],
    onSelection: vi.fn(),
    onPan: vi.fn(),
    onPanEnd: vi.fn(),
    onPagePinch: vi.fn(),
    onPenSeen: vi.fn(),
    ...overrides,
  };
  const view = render(<InkCanvas {...props} />);
  const canvas = view.getByLabelText("Writing surface");
  canvas.setPointerCapture = () => undefined;
  const fire = (kind: string, init: Init) => canvas.dispatchEvent(pointer(kind, init));
  const line = (from: number, to: number, y: number, init: Partial<Init> = {}) => {
    fire("pointerdown", { x: from, y, ...init });
    fire("pointermove", { x: to, y, ...init, coalesced: [{ x: (from + to) / 2, y }, { x: to, y }] });
    fire("pointerup", { x: to, y, ...init });
  };
  return { scene, props, fire, line, view };
}

describe("shared ink surface", () => {
  it("keeps every coalesced sample the digitizer sends", () => {
    const { scene, fire } = surface();
    fire("pointerdown", { x: 10, y: 10 });
    fire("pointermove", { x: 40, y: 10, coalesced: [{ x: 20, y: 10 }, { x: 30, y: 10 }, { x: 40, y: 10 }] });
    fire("pointerup", { x: 50, y: 10 });
    const [stroke] = scene.model.strokes();
    expect(stroke.points.map((p) => p[0])).toEqual([10, 20, 30, 40, 50]);
  });

  it("keeps a trackpad stroke released while still moving, however the browser ends it", () => {
    // Moving strokes have no saved part yet (the model saves at a pause), so an end taken as a cancel used to erase them whole.
    for (const end of ["lostpointercapture", "pointercancel"]) {
      cleanup();
      const { scene, fire } = surface();
      fire("pointerdown", { type: "mouse", x: 10, y: 10 });
      fire("pointermove", { type: "mouse", x: 60, y: 10, coalesced: [{ x: 35, y: 10 }, { x: 60, y: 10 }] });
      fire(end, { type: "mouse", x: 80, y: 10, buttons: 0 });
      fire("pointerup", { type: "mouse", x: 80, y: 10 });
      const strokes = scene.model.strokes();
      expect(strokes, end).toHaveLength(1);
      expect(strokes[0].points.map((q) => q[0]), end).toEqual([10, 35, 60, 80]);
    }
  });

  it("keeps a pen stroke the browser cancels, and still drops a finger's", () => {
    const pen = surface();
    pen.fire("pointerdown", { x: 10, y: 10 });
    pen.fire("pointermove", { x: 40, y: 10, coalesced: [{ x: 40, y: 10 }] });
    pen.fire("pointercancel", { x: 40, y: 10 });
    expect(pen.scene.model.strokes()).toHaveLength(1);
    cleanup();
    const finger = surface();
    finger.fire("pointerdown", { type: "touch", x: 10, y: 10 });
    finger.fire("pointermove", { type: "touch", x: 40, y: 10, coalesced: [{ x: 40, y: 10 }] });
    finger.fire("pointercancel", { type: "touch", x: 40, y: 10 });
    expect(finger.scene.model.strokes()).toHaveLength(0);
  });

  it("keeps a stroke whose lift was never heard, without joining it to the next press", () => {
    const { scene, fire } = surface();
    fire("pointerdown", { type: "mouse", x: 10, y: 10 });
    fire("pointermove", { type: "mouse", x: 60, y: 10, coalesced: [{ x: 60, y: 10 }] });
    fire("pointerdown", { type: "mouse", x: 300, y: 300 });
    fire("pointerup", { type: "mouse", x: 320, y: 300 });
    const [first, second] = scene.model.strokes();
    expect(first.points.map((q) => [q[0], q[1]])).toEqual([[10, 10], [60, 10]]);
    expect(second.points[0][0]).toBe(300);
  });

  it("ignores a palm resting on the screen while the pen writes", () => {
    const { scene, props, fire } = surface();
    fire("pointerdown", { id: 1, x: 10, y: 10 });
    fire("pointerdown", { id: 7, type: "touch", x: 200, y: 200 });
    fire("pointermove", { id: 7, type: "touch", x: 260, y: 260, coalesced: [{ x: 260, y: 260 }] });
    fire("pointerup", { id: 7, type: "touch", x: 260, y: 260 });
    fire("pointermove", { id: 1, x: 30, y: 10, coalesced: [{ x: 30, y: 10 }] });
    fire("pointerup", { id: 1, x: 30, y: 10 });
    expect(scene.model.strokes()).toHaveLength(1);
    expect(props.onPan).not.toHaveBeenCalled();
    expect(props.onPagePinch).not.toHaveBeenCalled();
  });

  it("drops a first finger's dot when a second lands, and pinches once from start to end", () => {
    const { scene, props, fire } = surface();
    fire("pointerdown", { id: 1, type: "touch", x: 100, y: 100 });
    fire("pointerdown", { id: 2, type: "touch", x: 200, y: 100, primary: false });
    fire("pointermove", { id: 2, type: "touch", x: 300, y: 100, primary: false });
    fire("pointerup", { id: 2, type: "touch", x: 300, y: 100, primary: false });
    fire("pointerup", { id: 1, type: "touch", x: 100, y: 100 });
    expect(scene.model.strokes()).toHaveLength(0);
    const phases = vi.mocked(props.onPagePinch!).mock.calls.map((call) => call[0]);
    expect(phases).toEqual(["start", "move", "end"]);
    expect(vi.mocked(props.onPagePinch!).mock.calls.at(-1)![1]).toBeCloseTo(2);
  });

  it("lets a finger move the page while a pen only hovers, and on a pen-only page", () => {
    const { props, fire, scene } = surface({ tool: { ...DEFAULT_TOOL, penOnly: true } });
    fire("pointermove", { id: 1, x: 50, y: 50, buttons: 0 });
    fire("pointerdown", { id: 3, type: "touch", x: 100, y: 100 });
    fire("pointermove", { id: 3, type: "touch", x: 100, y: 60 });
    fire("pointerup", { id: 3, type: "touch", x: 100, y: 60 });
    expect(props.onPan).toHaveBeenCalledWith(0, -40);
    expect(props.onPanEnd).toHaveBeenCalledTimes(1);
    expect(scene.model.strokes()).toHaveLength(0);
  });

  it("erases with the pen's eraser end when the pen's button erases, and writes with it when it does not", () => {
    const erasing = surface();
    erasing.line(10, 200, 50);
    const eraserEnd = { button: 5, buttons: 32 };
    erasing.fire("pointerdown", { x: 100, y: 30, ...eraserEnd });
    erasing.fire("pointermove", { x: 100, y: 70, ...eraserEnd, coalesced: [{ x: 100, y: 50 }, { x: 100, y: 70 }] });
    erasing.fire("pointerup", { x: 100, y: 70 });
    expect(erasing.scene.model.strokes()).toHaveLength(0);
    cleanup();
    const writing = surface({ tool: { ...DEFAULT_TOOL, buttonErases: false } });
    writing.line(10, 200, 50);
    writing.fire("pointerdown", { x: 100, y: 30, ...eraserEnd });
    writing.fire("pointermove", { x: 100, y: 70, ...eraserEnd, coalesced: [{ x: 100, y: 70 }] });
    writing.fire("pointerup", { x: 100, y: 70 });
    expect(writing.scene.model.strokes()).toHaveLength(2);
  });

  it("makes one eraser sweep across many strokes one undo step", () => {
    const { scene, fire, line, view, props } = surface();
    for (const y of [40, 80, 120]) line(10, 200, y);
    expect(scene.model.strokes()).toHaveLength(3);
    view.rerender(<InkCanvas {...props} tool={{ ...DEFAULT_TOOL, tool: "eraser" }} />);
    fire("pointerdown", { x: 100, y: 20 });
    fire("pointermove", { x: 100, y: 60, coalesced: [{ x: 100, y: 40 }, { x: 100, y: 60 }] });
    fire("pointermove", { x: 100, y: 140, coalesced: [{ x: 100, y: 100 }, { x: 100, y: 140 }] });
    // Hidden while the sweep runs, removed in one edit when it lifts.
    expect(scene.strokes()).toHaveLength(0);
    fire("pointerup", { x: 100, y: 140 });
    expect(scene.model.strokes()).toHaveLength(0);
    scene.undo();
    expect(scene.model.strokes()).toHaveLength(3);
    scene.redo();
    expect(scene.model.strokes()).toHaveLength(0);
  });

  it("erases with the pen barrel/side button (button 2 / bit 2) when buttonErases is enabled", () => {
    const { scene, fire, line } = surface();
    line(10, 200, 60);
    expect(scene.model.strokes()).toHaveLength(1);
    fire("pointerdown", { x: 100, y: 40, button: 2, buttons: 2 });
    fire("pointermove", { x: 100, y: 80, button: 2, buttons: 2, coalesced: [{ x: 100, y: 60 }, { x: 100, y: 80 }] });
    fire("pointerup", { x: 100, y: 80, button: 2, buttons: 0 });
    expect(scene.model.strokes()).toHaveLength(0);
  });

  it("recovers touch panning if a pen lift was missed and the window blurs", () => {
    const { props, fire } = surface({ tool: { ...DEFAULT_TOOL, penOnly: true } });
    fire("pointerdown", { id: 1, x: 20, y: 20 });
    // Simulate missed pointerup followed by window blur.
    window.dispatchEvent(new Event("blur"));
    fire("pointerdown", { id: 9, type: "touch", x: 100, y: 120 });
    fire("pointermove", { id: 9, type: "touch", x: 100, y: 70 });
    fire("pointerup", { id: 9, type: "touch", x: 100, y: 70 });
    expect(props.onPan).toHaveBeenCalledWith(0, -50);
  });
});
