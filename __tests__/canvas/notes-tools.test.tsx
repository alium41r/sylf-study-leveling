import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ focus: vi.fn(), reveal: vi.fn(), windows: [] as unknown[], notes: [] as unknown[] }));

vi.mock("@/lib/workspace/react", () => ({
  useWorkspaceModel: () => ({ focus: mocks.focus, reveal: mocks.reveal }),
  useWorkspaceState: () => ({ windows: mocks.windows }),
}));
vi.mock("@/app/canvas/components/tools/notes/CanvasNotesLibrary", () => ({
  MAX_PDF_BYTES: 50 * 1024 * 1024,
  useCanvasNotesLibrary: () => ({
    status: "ready",
    library: { create: vi.fn(), mutate: vi.fn() },
    snapshot: { notes: mocks.notes, folders: [], ready: true },
    error: "",
    retry: vi.fn(),
    importPdf: vi.fn(),
  }),
}));
vi.mock("@/app/notes/components/workspace/DocumentWorkspace", () => ({ default: () => <div>editor</div> }));
vi.mock("@/app/notes/components/workspace/WorkspaceSkeleton", () => ({ default: () => <div>skeleton</div> }));

import DocumentTool, { filterDocuments } from "@/app/canvas/components/tools/notes/DocumentTool";
import WhiteboardTool from "@/app/canvas/components/tools/WhiteboardTool";

const doc = (id: string, title: string, kind: string, extra: Record<string, unknown> = {}, updatedAt = "2026-01-01") => ({
  id,
  updatedAt,
  searchText: title.toLowerCase(),
  view: { state: "active", descriptor: { title, kind, extensions: extra } },
});
mocks.notes = [
  doc("n1", "Biology", "flow", {}, "2026-01-02"),
  doc("p1", "Paper 1", "pdf"),
  doc("b1", "Sketch", "notebook", { canvasBoard: true }),
  doc("h1", "Handwriting", "notebook"),
];
const win = (state = {}) => ({ id: "w1", tool: "notes", z: 1, minimized: false, x: 0, y: 0, width: 400, height: 400, state }) as never;

afterEach(() => {
  cleanup();
  mocks.windows = [];
});

describe("canvas notes tools", () => {
  it("filters the picker by kind", () => {
    const notes = mocks.notes as never[];
    expect(filterDocuments(notes, "note").map((n: { id: string }) => n.id).sort()).toEqual(["h1", "n1"]);
    expect(filterDocuments(notes, "pdf").map((n: { id: string }) => n.id)).toEqual(["p1"]);
    expect(filterDocuments(notes, "board").map((n: { id: string }) => n.id)).toEqual(["b1"]);
    expect(filterDocuments(notes, "note", "bio").map((n: { id: string }) => n.id)).toEqual(["n1"]);
  });

  it("patches the document id and title when a document is picked", () => {
    const patch = vi.fn();
    render(<DocumentTool window={win()} lifecycle="active" patch={patch} mode="note" />);
    fireEvent.click(screen.getByText("Biology"));
    expect(patch).toHaveBeenCalledWith({ document: "n1", title: "Biology" });
  });

  it("focuses the window that already has the document open", () => {
    mocks.windows = [{ id: "w2", state: { document: "n1" } }];
    const patch = vi.fn();
    render(<DocumentTool window={win()} lifecycle="active" patch={patch} mode="note" />);
    fireEvent.click(screen.getByText("Biology"));
    expect(mocks.focus).toHaveBeenCalledWith("w2");
    expect(patch).not.toHaveBeenCalled();
  });

  it("lists only whiteboards in the whiteboard tool", () => {
    render(<WhiteboardTool window={win()} lifecycle="active" patch={vi.fn()} />);
    expect(screen.getByText("Sketch")).toBeTruthy();
    expect(screen.queryByText("Handwriting")).toBeNull();
  });
});
