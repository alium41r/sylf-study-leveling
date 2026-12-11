import { StrictMode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededPageDoc } from "@/lib/resources/annotation-keys";

const made: { closed: boolean; key: string; owner: string }[] = [];
vi.mock("@/app/components/pdf-reader/annotation-sync", () => ({
  AnnotationSync: class {
    closed = false;
    constructor(readonly key: string, readonly owner: string) { made.push(this); }
    status() { return "saved" as const; }
    subscribe() { return () => undefined; }
    page() { return seededPageDoc(); }
    close() { this.closed = true; }
  },
}));
vi.mock("@/app/components/pdf-reader/pdf-engine", () => ({
  openPdfSource: () => ({ pages: async () => [{ width: 600, height: 800 }], render: async () => undefined, release: () => undefined }),
}));
vi.mock("@/app/components/pdf-reader/InkCanvas", () => ({ default: () => null }));
vi.mock("@/app/components/pdf-reader/PdfPage", () => ({ default: () => null }));

class Observer { observe() {} disconnect() {} unobserve() {} }
vi.stubGlobal("ResizeObserver", Observer);

import Reader, { type ReaderNav } from "@/app/components/pdf-reader/Reader";

afterEach(() => { cleanup(); made.length = 0; });

describe("Reader", () => {
  it("keeps a live sync after React's development double-mount, and closes the one it leaves", async () => {
    const view = render(<StrictMode><Reader pdf={{ key: "k", url: "/x.pdf" }} annotationKey={`pdf:${"a".repeat(64)}`} owner="7" title="Paper" /></StrictMode>);
    await screen.findByLabelText("Paper");
    const live = made.filter((sync) => !sync.closed);
    expect(live).toHaveLength(1);
    view.unmount();
    expect(made.every((sync) => sync.closed)).toBe(true);
  });

  it("opens a new sync for another document or account and closes the old one", () => {
    const props = { pdf: { key: "k", url: "/x.pdf" }, title: "Paper" };
    const view = render(<Reader {...props} annotationKey={`pdf:${"a".repeat(64)}`} owner="7" />);
    view.rerender(<Reader {...props} annotationKey={`pdf:${"a".repeat(64)}`} owner="8" />);
    expect(made.map((s) => [s.owner, s.closed])).toEqual([["7", true], ["8", false]]);
  });

  it("shows its aside under the toolbar once the document is open, with the page in view and a way to go to another", async () => {
    const scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: scrollTo });
    let nav: ReaderNav | null = null;
    render(<Reader pdf={{ key: "k", url: "/x.pdf" }} annotationKey={`pdf:${"a".repeat(64)}`} owner="7" title="Paper" aside={(n) => { nav = n; return <p>Index here</p>; }} />);
    const aside = await screen.findByText("Index here");
    expect(aside.closest("header")).toBeNull();
    expect(nav).toMatchObject({ page: 0, pages: 1 });
    act(() => nav!.goTo(0));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
  });
});
