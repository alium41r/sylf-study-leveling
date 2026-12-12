// @vitest-environment jsdom
// Render counts: a page in the stack renders again only when what it shows changes. Each layout hands pages fresh row and slice
// objects; equal numbers must not redraw a page's paper or ink, and drawing a stroke must not re-render the page at all.
import { cleanup, render } from "@testing-library/react";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";

const counts = { ink: 0, paper: 0 };
vi.mock("@/app/components/pdf-reader/InkCanvas", () => ({ default: () => { counts.ink++; return null; } }));
vi.mock("@/app/components/pdf-reader/PaperCanvas", () => ({ default: () => { counts.paper++; return null; } }));

import NotebookPage, { type NotebookPageProps } from "@/app/notes/components/workspace/NotebookPage";
import { DEFAULT_TOOL, InkScene } from "@/lib/notes/reader";
import { DEFAULT_PAPER } from "@/lib/notes/ink";
import type { NotesLibrary } from "@/lib/notes/library";
import type { OpenPage } from "@/app/notes/components/workspace/page-sources";

afterEach(() => { cleanup(); counts.ink = 0; counts.paper = 0; });

function props(scene: InkScene): NotebookPageProps {
  const open = { pageId: "p1", scene, ink: {} as never, text: null, markup: null, writable: () => true } as OpenPage;
  const noop = () => undefined;
  return {
    library: {} as NotesLibrary,
    documentId: "d1",
    page: { pageId: "p1", width: 800, height: 1100, extensions: {} } as NotebookPageProps["page"],
    row: { top: 16, left: 0, width: 800, height: 1100 },
    cut: { x: 0, y: 0, width: 800, height: 900 },
    scale: 1,
    open,
    failure: undefined,
    paper: DEFAULT_PAPER,
    mode: "write",
    typing: false,
    tool: DEFAULT_TOOL,
    selection: [],
    onSelection: noop,
    onPan: noop,
    onPanEnd: noop,
    onPagePinch: noop,
    onPenSeen: noop,
    onActivate: noop,
  };
}

describe("page render counts", () => {
  it("does not render a page again for a layout that leaves its numbers the same", () => {
    const scene = new InkScene(new Y.Doc());
    const base = props(scene);
    const view = render(<NotebookPage {...base} />);
    expect(counts).toEqual({ ink: 1, paper: 1 });
    for (let i = 0; i < 20; i++) view.rerender(<NotebookPage {...base} row={{ ...base.row }} cut={{ ...base.cut }} />);
    expect(counts).toEqual({ ink: 1, paper: 1 });
    view.rerender(<NotebookPage {...base} cut={{ ...base.cut, y: 96 }} />);
    expect(counts).toEqual({ ink: 2, paper: 2 });
  });

  it("draws a stroke without rendering the page", () => {
    const scene = new InkScene(new Y.Doc());
    render(<NotebookPage {...props(scene)} />);
    const before = { ...counts };
    scene.begin({ tool: "pen", color: "#242830", width: 3, input: "pen", brush: "perfect-freehand/1.2.3:sylf-1" });
    for (let i = 0; i < 50; i++) scene.append([[10 + i, 10, 0.5, i * 8, 0, 0, 0, 0]]);
    scene.end();
    expect(counts).toEqual(before);
  });
});
