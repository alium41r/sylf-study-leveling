import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ status: "ready" as string, focus: vi.fn(), reveal: vi.fn(), create: vi.fn(), mutate: vi.fn(), windows: [] as unknown[], notes: [] as unknown[] }));

vi.mock("@/app/canvas/components/engine", () => ({
  useWorkspaceModel: () => ({ focus: mocks.focus, reveal: mocks.reveal }),
  useWorkspaceState: () => ({ windows: mocks.windows }),
}));
vi.mock("@/app/canvas/components/tools/notes/CanvasNotesLibrary", () => ({
  MAX_PDF_BYTES: 50 * 1024 * 1024,
  useCanvasNotesLibrary: () => ({
    status: mocks.status,
    storageMode: "local",
    library: { create: mocks.create, mutate: mocks.mutate },
    snapshot: { notes: mocks.notes, folders: [], ready: true },
    error: mocks.status === "error" ? "Browser storage is unavailable." : "",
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
  mocks.status = "ready";
  mocks.windows = [];
  mocks.create.mockReset();
  mocks.mutate.mockReset();
  mocks.focus.mockClear();
  mocks.reveal.mockClear();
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

  it("shows the picker, not a second editor, when an earlier window already shows the document", () => {
    mocks.windows = [{ id: "w2", state: { document: "n1" } }, { id: "w1", state: { document: "n1" } }];
    render(<DocumentTool window={win({ document: "n1" })} lifecycle="active" patch={vi.fn()} mode="note" />);
    expect(screen.queryByText("editor")).toBeNull();
    fireEvent.click(screen.getByText("Open in other window"));
    expect(mocks.focus).toHaveBeenCalledWith("w2");
    expect(mocks.reveal).toHaveBeenCalledWith("w2");
  });

  it("keeps the document in the earlier window", () => {
    mocks.windows = [{ id: "w1", state: { document: "n1" } }, { id: "w2", state: { document: "n1" } }];
    render(<DocumentTool window={win({ document: "n1" })} lifecycle="active" patch={vi.fn()} mode="note" />);
    expect(screen.getByText("skeleton")).toBeTruthy();
    expect(screen.queryByText("Open in other window")).toBeNull();
  });

  it("still opens a new whiteboard when tagging it fails, and says so", async () => {
    mocks.create.mockResolvedValue("b2");
    mocks.mutate.mockRejectedValue(new Error("Tag failed"));
    const patch = vi.fn();
    render(<WhiteboardTool window={win()} lifecycle="active" patch={patch} />);
    fireEvent.click(screen.getByText("New whiteboard"));
    await waitFor(() => expect(patch).toHaveBeenCalledWith({ document: "b2", title: "Whiteboard" }));
    expect(screen.getByRole("alert").textContent).toContain("Tag failed");
  });

  it("re-tags an ink notebook opened in a whiteboard window that is missing the board tag", async () => {
    mocks.mutate.mockResolvedValue(undefined);
    render(<WhiteboardTool window={win({ document: "h1" })} lifecycle="active" patch={vi.fn()} />);
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1));
    expect(mocks.mutate.mock.calls[0][0]).toBe("h1");
  });

  it("shows a clean recovery prompt on storage error instead of a Connect Drive gate", () => {
    mocks.status = "error";
    render(<DocumentTool mode="note" window={win()} lifecycle="active" patch={vi.fn()} />);
    expect(screen.getByText("Notes couldn’t open")).toBeTruthy();
    expect(screen.getByText("Browser storage is unavailable.")).toBeTruthy();
    expect(screen.queryByText(/Connect Drive/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Open Notes" }).getAttribute("href")).toBe("/notes");
  });
});
