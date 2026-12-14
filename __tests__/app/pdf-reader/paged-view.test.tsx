// @vitest-environment jsdom
// The page view Notes and the Resources reader share. A pinch is previewed by scaling the scrolled content inside the scroller (so
// pinching out shows the pages around the old view instead of a shrinking window), keeps the page point under the fingers, widens
// the writing surfaces at 1× density while fingers are down, and lets the zoom label follow the fingers.
import { useEffect } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { usePagedView, useShownZoom, type PagedView } from "@/app/components/pdf-reader/paged-view";
import { SLICE_MARGIN } from "@/lib/notes/reader";

const VIEW = { width: 800, height: 600 };
const sizes = [{ width: 595, height: 842 }, { width: 595, height: 842 }, { width: 595, height: 842 }];
const saved: [string, PropertyDescriptor | undefined][] = [];
beforeAll(() => {
  // jsdom lays nothing out: give every element the view's size so the page view has something to fit.
  for (const [key, value] of [["clientWidth", VIEW.width], ["clientHeight", VIEW.height]] as const) {
    saved.push([key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)]);
    Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => value });
  }
});
afterAll(() => { for (const [key, d] of saved) if (d) Object.defineProperty(HTMLElement.prototype, key, d); });
afterEach(cleanup);

type PagedHandle = Pick<
  PagedView,
  "stack" | "zoom" | "density" | "onPagePinch" | "slice"
> & {
  getScroller: () => HTMLDivElement | null;
};

let paged: PagedHandle;
function Label({
  zoom,
  zoomPreview,
}: {
  zoom: number;
  zoomPreview: PagedView["zoomPreview"];
}) {
  return <output data-testid="zoom">{Math.round(useShownZoom(zoom, zoomPreview) * 100)}</output>;
}
function Harness({ onView }: { onView: (view: PagedHandle) => void }) {
  const {
    area,
    scroller,
    stage,
    stack,
    zoom,
    zoomPreview,
    onScroll,
    density,
    onPagePinch,
    slice,
  } = usePagedView({ sizes, gap: 16 });
  useEffect(() => {
    onView({
      stack,
      zoom,
      density,
      onPagePinch,
      slice,
      getScroller: () => scroller.current,
    });
  }, [stack, zoom, density, onPagePinch, slice, scroller, onView]);
  return (
    <div ref={area}>
      <div ref={scroller} onScroll={onScroll}>
        <div style={{ position: "relative", width: stack.width, height: stack.height }}>
          <div ref={stage} data-testid="stage" />
        </div>
      </div>
      <Label zoom={zoom} zoomPreview={zoomPreview} />
    </div>
  );
}

const transformOf = (el: HTMLElement) => {
  const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\) scale\(([-\d.e]+)\)/.exec(el.style.transform);
  return m ? { x: Number(m[1]), y: Number(m[2]), scale: Number(m[3]) } : null;
};

describe("paged view pinch", () => {
  it("scales the scrolled content so the page point under the fingers stays under them", () => {
    const { getByTestId } = render(<Harness onView={(v) => { paged = v; }} />);
    const scroller = paged.getScroller()!;
    scroller.scrollTop = 300;
    scroller.scrollLeft = 0;
    fireEvent.scroll(scroller);
    act(() => paged.onPagePinch("start", 1, 400, 200));
    act(() => paged.onPagePinch("move", 0.5, 400, 200));
    const t = transformOf(getByTestId("stage"))!;
    expect(t.scale).toBeCloseTo(0.5, 5);
    // The content point under the fingers when they landed is scroll + finger; on screen it is −scroll + T + scale × content.
    const content = { x: 0 + 400, y: 300 + 200 };
    expect(-0 + t.x + t.scale * content.x).toBeCloseTo(400, 3);
    expect(-300 + t.y + t.scale * content.y).toBeCloseTo(200, 3);
  });

  it("widens the writing surfaces at 1× density while fingers are down, and puts them back after", () => {
    render(<Harness onView={(v) => { paged = v; }} />);
    const row = paged.stack.rows[0];
    const before = paged.slice(row);
    expect(paged.density).toBeUndefined();
    act(() => paged.onPagePinch("start", 1, 400, 200));
    const during = paged.slice(row);
    expect(paged.density).toBe(1);
    expect(during.height).toBeGreaterThan(before.height);
    expect(VIEW.height).toBeGreaterThan(SLICE_MARGIN);
    act(() => paged.onPagePinch("end", 1, 400, 200));
    expect(paged.density).toBeUndefined();
    expect(paged.slice(paged.stack.rows[0])).toEqual(before);
  });

  it("lets the zoom label follow the fingers, then shows the laid-out zoom", () => {
    const { getByTestId } = render(<Harness onView={(v) => { paged = v; }} />);
    expect(getByTestId("zoom").textContent).toBe("100");
    act(() => paged.onPagePinch("start", 1, 400, 200));
    act(() => paged.onPagePinch("move", 1.5, 400, 200));
    expect(getByTestId("zoom").textContent).toBe("150");
    act(() => paged.onPagePinch("end", 1.5, 400, 200));
    expect(getByTestId("zoom").textContent).toBe("150");
    expect(paged.zoom).toBeCloseTo(1.5, 5);
    expect(getByTestId("stage").style.transform).toBe("");
  });
});
