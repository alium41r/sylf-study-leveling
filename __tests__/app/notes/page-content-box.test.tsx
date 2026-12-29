// @vitest-environment jsdom
// A text box is as tall as it was drawn while its text may be one line: a press in the empty part types at the end of the text.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PageContentBox from "@/app/notes/components/PageContentBox";
import type { TextBox } from "@/lib/notes/text-boxes";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const box = { id: "body", kind: "text", x: 40, y: 40, width: 500, height: 200 } as TextBox;
const props = { box, selected: true, zoom: () => 1, pageWidth: 600, peers: [box], guides: () => {}, onSelect: () => {}, onChange: () => {} };

describe("page content box", () => {
  it("puts the caret at the end of the text when the empty part of a text box is pressed", () => {
    const { container, getByTestId } = render(
      <PageContentBox {...props} enabled>
        <div contentEditable suppressContentEditableWarning data-testid="editor">One line of notes</div>
      </PageContentBox>,
    );
    const frame = container.querySelector("[data-notes-content]")!;
    const pressed = fireEvent.mouseDown(frame);
    expect(pressed).toBe(false); // the press's own focus change is cancelled, so the editor keeps focus
    expect(document.activeElement).toBe(getByTestId("editor"));
    const range = window.getSelection()!.getRangeAt(0);
    expect(range.collapsed).toBe(true);
    expect(getByTestId("editor").contains(range.startContainer)).toBe(true);
  });

  it("leaves presses on the text itself, and boxes that cannot be edited, to the browser", () => {
    const { container, getByTestId } = render(
      <PageContentBox {...props} enabled={false}>
        <div contentEditable suppressContentEditableWarning data-testid="editor">Text</div>
      </PageContentBox>,
    );
    expect(fireEvent.mouseDown(container.querySelector("[data-notes-content]")!)).toBe(true);
    expect(fireEvent.mouseDown(getByTestId("editor"))).toBe(true);
  });

  it("observes only the inner text content container (not overhanging handles) so idle boxes never grow or loop", () => {
    vi.useFakeTimers();
    const observed: Element[] = [];
    let fireResize: (() => void) | undefined;
    class FakeResizeObserver {
      private cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        observed.push(target);
        fireResize = () => this.cb([], this as unknown as ResizeObserver);
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);

    const onMeasure = vi.fn();
    const { container } = render(
      <PageContentBox {...props} enabled onMeasure={onMeasure}>
        <div>Three lines of notes</div>
      </PageContentBox>,
    );
    const frame = container.querySelector("[data-notes-content]") as HTMLElement;
    const body = container.querySelector("[data-notes-box-body]") as HTMLElement;
    expect(observed).toEqual([body]);

    // Simulate overhanging handles making outer frame scrollHeight larger than box.height,
    // while inner content height stays within box.height.
    Object.defineProperty(frame, "scrollHeight", { configurable: true, get: () => 224 });
    Object.defineProperty(body, "scrollHeight", { configurable: true, get: () => 96 });

    act(() => {
      fireResize?.();
      vi.advanceTimersByTime(500);
    });
    expect(onMeasure).not.toHaveBeenCalled();

    // When actual text content genuinely exceeds box.height, onMeasure reports the natural content height once.
    Object.defineProperty(body, "scrollHeight", { configurable: true, get: () => 260 });
    act(() => {
      fireResize?.();
      vi.advanceTimersByTime(200);
    });
    expect(onMeasure).toHaveBeenCalledTimes(1);
    expect(onMeasure).toHaveBeenCalledWith(260);
  });
});
