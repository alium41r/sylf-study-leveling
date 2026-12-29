// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";

vi.mock("@/app/components/ImmersiveModeButton", () => ({ ImmersiveModeButton: () => null }));
vi.mock("@/app/components/pdf-reader/InkCanvas", () => ({ default: () => <div data-testid="mock-ink-canvas" /> }));
vi.mock("@/app/components/pdf-reader/PdfPage", () => ({ default: () => <div data-testid="mock-pdf-page" /> }));

import NotesToolbar from "@/app/notes/components/workspace/NotesToolbar";
import PdfPageView from "@/app/notes/components/workspace/PdfPageView";
import PageContentBox from "@/app/notes/components/PageContentBox";
import { createInkToolStore, NOTE_START } from "@/app/components/pdf-reader/ink-tool-store";
import { extractPdfPageText, searchPdf } from "@/lib/notes/pdf-reader";
import { buildAnnotatedPdf } from "@/lib/notes/pdf-export-core";
import { initialPdfUpdate, PdfMarkup, pdfPageMaps } from "@/lib/notes/pdf";
import { DEFAULT_TOOL, InkScene } from "@/lib/notes/reader";
import type { TextBox } from "@/lib/notes/text-boxes";
import type { OpenPage } from "@/app/notes/components/workspace/page-sources";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PDF text extraction & search regressions", () => {
  it("preserves kerned words split across spans while keeping real word gaps and line breaks", () => {
    const items = [
      { str: "In", width: 10, transform: [12, 0, 0, 12, 10, 700], hasEOL: false },
      { str: "tegration", width: 45, transform: [12, 0, 0, 12, 20, 700], hasEOL: false },
      { str: "by", width: 14, transform: [12, 0, 0, 12, 70, 700], hasEOL: false },
      { str: "Parts", width: 28, transform: [12, 0, 0, 12, 88, 700], hasEOL: true },
      { str: "Next", width: 24, transform: [12, 0, 0, 12, 10, 680], hasEOL: false },
    ];
    expect(extractPdfPageText(items)).toBe("Integration by Parts Next");
  });

  it("searches multiple occurrences per page and skips page.cleanup when cleanup:false is set", async () => {
    const cleanupSpy = vi.fn();
    const fakeDoc = {
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => ({
          items: [
            { str: "Cal", width: 15, transform: [12, 0, 0, 12, 10, 700], hasEOL: false },
            { str: "culus", width: 25, transform: [12, 0, 0, 12, 25, 700], hasEOL: false },
            { str: "and", width: 18, transform: [12, 0, 0, 12, 56, 700], hasEOL: false },
            { str: "calculus", width: 40, transform: [12, 0, 0, 12, 80, 700], hasEOL: true },
          ],
        }),
        cleanup: cleanupSpy,
      }),
    };
    const res = await searchPdf(fakeDoc as never, "calculus", new AbortController().signal, undefined, { cleanup: false });
    expect(res.hits).toHaveLength(1);
    expect(res.hits[0].matches).toBe(2);
    expect(res.hits[0].excerpt).toContain("Calculus and calculus");
    expect(cleanupSpy).not.toHaveBeenCalled();
  });
});

describe("NotesToolbar calm save status, inline title rename, and palette persistence", () => {
  const makeToolbarProps = (overrides: Partial<React.ComponentProps<typeof NotesToolbar>> = {}) => {
    const store = createInkToolStore(`test.toolbar.${Math.random()}`, NOTE_START);
    return {
      title: "Lecture 1",
      onRename: vi.fn(),
      onBack: vi.fn(),
      kind: "notebook" as const,
      mode: "write" as const,
      onMode: vi.fn(),
      tool: store.get(),
      onTool: vi.fn(),
      store,
      canUndo: false,
      canRedo: false,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      status: "local-durable" as const,
      selection: null,
      pages: { open: false, toggle: vi.fn() },
      more: [],
      ...overrides,
    };
  };

  it("never flickers to saving on quick local saves (<1000ms), shows saving only on slow saves, and surfaces errors immediately", () => {
    vi.useFakeTimers();
    const base = makeToolbarProps({ status: "local-durable" });
    const view = render(<NotesToolbar {...base} />);
    const statusEl = () => screen.getByRole("status");
    expect(statusEl().getAttribute("data-status")).toBe("saved");

    // Simulate 10 rapid 40ms typing saves — must stay calmly "saved" with ZERO flicker!
    for (let i = 0; i < 10; i++) {
      view.rerender(<NotesToolbar {...base} status="saving" />);
      act(() => { vi.advanceTimersByTime(40); });
      expect(statusEl().getAttribute("data-status")).toBe("saved");
      view.rerender(<NotesToolbar {...base} status="local-durable" />);
      act(() => { vi.advanceTimersByTime(40); });
      expect(statusEl().getAttribute("data-status")).toBe("saved");
    }

    // Genuine slow save (>1000ms) shows "saving" and holds for min dwell (700ms).
    view.rerender(<NotesToolbar {...base} status="saving" />);
    act(() => { vi.advanceTimersByTime(1050); });
    expect(statusEl().getAttribute("data-status")).toBe("saving");
    view.rerender(<NotesToolbar {...base} status="local-durable" />);
    act(() => { vi.advanceTimersByTime(300); });
    expect(statusEl().getAttribute("data-status")).toBe("saving");
    act(() => { vi.advanceTimersByTime(450); });
    expect(statusEl().getAttribute("data-status")).toBe("saved");

    // Real local failure overrides immediately.
    view.rerender(<NotesToolbar {...base} status="failed" />);
    expect(statusEl().getAttribute("data-status")).toBe("error");
  });

  it("supports inline note title rename on Enter without flashing back to old title, and reverts on Escape", () => {
    const onRename = vi.fn();
    render(<NotesToolbar {...makeToolbarProps({ title: "Old title", onRename })} />);
    const input = screen.getByLabelText("Note title") as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Quantum Mechanics" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledWith("Quantum Mechanics");
    expect(input.value).toBe("Quantum Mechanics");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Abandoned" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("Old title");
  });

  it("renders clickable calm storage indicator with connected email tooltip and triggers onOpenStorage on click", () => {
    const onOpenStorage = vi.fn();
    render(
      <NotesToolbar
        {...makeToolbarProps({
          storageLabel: "Saved · Synced to alex.chen@gmail.com",
          storageTone: "saved",
          onOpenStorage,
        })}
      />
    );
    const btn = screen.getByRole("button", {
      name: "Saved · Synced to alex.chen@gmail.com",
    });
    expect(btn).toHaveAttribute("title", "Saved · Synced to alex.chen@gmail.com");
    expect(btn).toHaveAttribute("data-status", "saved");
    fireEvent.click(btn);
    expect(onOpenStorage).toHaveBeenCalledTimes(1);
  });

  it("preserves extra palette colours when switching from eraser back to pen", () => {
    const onTool = vi.fn();
    const base = makeToolbarProps({
      tool: { ...DEFAULT_TOOL, tool: "eraser", color: "#2f8f5b" },
      onTool,
    });
    render(<NotesToolbar {...base} />);
    fireEvent.click(screen.getByRole("button", { name: "Pen" }));
    expect(onTool).toHaveBeenCalledWith(expect.objectContaining({ tool: "pen", color: "#2f8f5b" }));
  });
});

describe("PdfPageView layering & highlight interaction regressions", () => {
  it("stacks ink above marks and disables mark pointer events while inking", () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, initialPdfUpdate());
    const scene = new InkScene(doc, { records: pdfPageMaps(doc).ink });
    const markup = new PdfMarkup(doc);
    markup.put({
      kind: "comment",
      rects: [{ x: 20, y: 20, width: 120, height: 40 }],
      text: "Check sign",
      color: "#242830",
      size: 16,
    });
    const open = { pageId: "p1", scene, ink: {} as never, text: null, markup, writable: () => true } as OpenPage;
    const onPlace = vi.fn();
    const { container } = render(
      <PdfPageView
        page={{ pageId: "p1", streamId: "s1", width: 600, height: 800, extensions: { pdfRotation: 0 } }}
        row={{ top: 0, left: 0, width: 600, height: 800 }}
        cut={{ x: 0, y: 0, width: 600, height: 800 }}
        scale={1}
        source={null}
        open={open}
        failure={undefined}
        pdfTool="ink"
        current
        tool={DEFAULT_TOOL}
        selection={[]}
        onSelection={vi.fn()}
        onTextSelection={vi.fn()}
        onPlace={onPlace}
        onSelectMark={vi.fn()}
        onPan={vi.fn()}
        onPanEnd={vi.fn()}
        onPagePinch={vi.fn()}
        onPenSeen={vi.fn()}
        onActivate={vi.fn()}
      />,
    );
    const markLayer = container.querySelector("[data-inking='true']");
    expect(markLayer).toBeTruthy();
    const noteEl = screen.getByRole("note");
    fireEvent.click(noteEl);
    expect(onPlace).not.toHaveBeenCalled();
    scene.close();
    markup.close();
    doc.destroy();
  });
});

describe("PageContentBox drag cancel & mobile top-edge clamping regressions", () => {
  const box = { id: "box-1", kind: "text", x: 40, y: 30, width: 300, height: 100 } as TextBox;

  it("marks boxes near the top edge so handles tuck inside instead of clipping", () => {
    const { container } = render(
      <PageContentBox
        box={box}
        selected
        enabled
        zoom={() => 0.5}
        pageWidth={800}
        pageHeight={1100}
        peers={[box]}
        guides={() => {}}
        onSelect={() => {}}
        onChange={() => {}}
      >
        <div>Body</div>
      </PageContentBox>,
    );
    expect(container.querySelector("[data-near-top='true']")).toBeTruthy();
  });

  it("does not commit changes when a drag is cancelled via pointercancel", () => {
    const onChange = vi.fn();
    render(
      <PageContentBox
        box={box}
        selected
        enabled
        zoom={() => 1}
        pageWidth={800}
        pageHeight={600}
        peers={[box]}
        guides={() => {}}
        onSelect={() => {}}
        onChange={onChange}
      >
        <div>Body</div>
      </PageContentBox>,
    );
    const moveBtn = screen.getByLabelText("Move text box");
    fireEvent.pointerDown(moveBtn, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerMove(moveBtn, { pointerId: 1, clientX: 150, clientY: 200 });
    fireEvent.pointerCancel(moveBtn, { pointerId: 1, clientX: 150, clientY: 200 });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("PDF export rotation normalization regression", () => {
  it("normalizes combined page rotations >= 360 to [0, 90, 180, 270]", async () => {
    const src = await PDFDocument.create();
    const p = src.addPage([600, 800]);
    p.setRotation({ type: "degrees", angle: 180 } as never);
    const srcBytes = await src.save();
    const outBytes = await buildAnnotatedPdf({
      title: "Rotated",
      assets: [{ id: "a1", bytes: srcBytes }],
      pages: [
        {
          page: {
            pageId: "p1",
            streamId: "s1",
            width: 600,
            height: 800,
            originalAssetId: "a1",
            sourcePage: 0,
            extensions: { pdfTransform: [1, 0, 0, -1, 0, 800], pdfRotation: 270 },
          },
          strokes: [],
          paper: { template: "blank", color: "#ffffff", rule: "#d9dfea", spacing: 28 },
          marks: [],
          textImages: [],
        },
      ],
    });
    const out = await PDFDocument.load(outBytes);
    expect(out.getPage(0).getRotation().angle).toBe(90);
  });
});

describe("NotesToolbar pen/highlighter settings popover regression", () => {
  it("portals the colour/width popover to document.body (unclipped by toolbar overflow) and toggles from both the colour dot and active tool button", () => {
    const store = createInkToolStore("notes-popover-test", NOTE_START);
    const onTool = vi.fn();
    const { container } = render(
      <NotesToolbar
        title="Sketch"
        onBack={() => {}}
        kind="notebook"
        mode="write"
        tool={{ ...DEFAULT_TOOL, tool: "pen" }}
        onTool={onTool}
        store={store}
        canUndo={false}
        canRedo={false}
        onUndo={() => {}}
        onRedo={() => {}}
        status="local-durable"
        selection={null}
        pages={{ open: false, toggle: () => {} }}
        more={[]}
      />,
    );

    // Clicking the colour dot opens the popover portaled into document.body (outside .barCenter).
    fireEvent.click(screen.getByRole("button", { name: "Colour and width" }));
    const popover = screen.getByRole("group", { name: "Colour and width" });
    expect(popover.parentElement).toBe(document.body);
    expect(container.contains(popover)).toBe(false);

    // Selecting a width inside the portaled popover calls onTool without closing unexpectedly.
    fireEvent.click(screen.getByRole("button", { name: "Broad" }));
    expect(onTool).toHaveBeenCalledWith(expect.objectContaining({ width: expect.any(Number) }));

    // Re-clicking the already-active Pen button toggles the popover closed, and clicking it again opens it.
    fireEvent.pointerDown(screen.getByRole("button", { name: "Pen" }));
    fireEvent.click(screen.getByRole("button", { name: "Pen" }));
    expect(screen.queryByRole("group", { name: "Colour and width" })).toBeNull();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pen" }));
    fireEvent.click(screen.getByRole("button", { name: "Pen" }));
    expect(screen.getByRole("group", { name: "Colour and width" })).toBeTruthy();
  });
});
