/**
 * @vitest-environment jsdom
 *
 * Sylvie sees the question a student asks about: with a paper or worksheet open in the Resources tool, a message that names a
 * question gets one small picture of it in the composer's image tray, and nothing else does.
 */
import React, { useState } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, waitFor } from "@testing-library/react";
import type { ComposerImage } from "@/lib/ai/sylvie/image-contract";

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ token: "t", user: { id: 7, name: "Ali", email: "a@example.com", resources: "approved" } }),
  useOptionalUser: () => ({ id: 7, resources: "approved" }),
}));
vi.mock("@/app/components/pdf-reader/Reader", () => ({
  default: (p: { title: string; aside?: (nav: { page: number; pages: number; goTo(i: number): void }) => React.ReactNode }) => (
    <div data-testid="reader">{p.title}{p.aside?.({ page: 3, pages: 12, goTo: () => undefined })}</div>
  ),
}));
vi.mock("@/app/components/pdf-reader/pdf-engine", () => {
  const pages = async () => Array.from({ length: 12 }, () => ({ width: 595, height: 842 }));
  return { openPdfSource: () => ({ pages, renderRect: vi.fn(), release: vi.fn() }) };
});
const crop = vi.hoisted(() => ({ plans: [] as { slices: { page: number }[]; width: number; height: number }[] }));
vi.mock("@/lib/resources/question-image", () => ({
  renderCropImage: vi.fn(async (_source: unknown, plan: { slices: { page: number }[]; width: number; height: number }, name: string) => {
    crop.plans.push(plan);
    return new File([new Uint8Array([1, 2, 3])], name, { type: "image/jpeg" });
  }),
}));
const doc = (id: string, fileType: string) => ({ id, title: `9709 P1 s21 v2 ${fileType}`, pageCount: 12, year: 2021, session: "s", component: "1", variant: "2", fileType });
vi.mock("@/app/resources/components/use-library-documents", () => ({
  useLibraryDocuments: () => ({ load: { state: "ready", documents: [doc("qp-12", "qp"), doc("ms-12", "ms")] }, retry: vi.fn() }),
  readThrough: vi.fn(async () => ({ worksheets: [] })),
}));
const api = vi.hoisted(() => ({ calls: [] as string[], regions: [] as unknown[] }));
vi.mock("@/lib/api-transport", () => ({
  apiFetch: vi.fn(async (url: string) => {
    api.calls.push(url);
    if (url.includes("/questions")) return { ok: true, status: 200, json: async () => ({ regions: api.regions }) };
    return { ok: true, status: 200, json: async () => ({ url: "https://files.example/doc.pdf", key: `pdf:${"a".repeat(64)}` }) };
  }),
}));

import { FocusToolsProvider } from "@/app/focus/components/FocusToolsContext";
import ResourcesTool from "@/app/focus/components/tools/ResourcesTool";
import { useOpenDocumentAttachment } from "@/app/focus/components/tools/useOpenDocumentAttachment";

/** Stands in for Sylvie's composer: the same hook, over the same kind of image list the chat's media owns. */
function Composer() {
  const [draft, setDraft] = useState("");
  const [images, setImages] = useState<ComposerImage[]>([]);
  useOpenDocumentAttachment({
    draft, images,
    addFiles: (files) => setImages((prev) => [...prev, ...files.map((file) => ({ id: `${file.name}-${prev.length}`, file, url: "blob:x", name: file.name, mimeType: file.type }))]),
    remove: (id) => setImages((prev) => prev.filter((image) => image.id !== id)),
  });
  return (
    <div>
      <textarea aria-label="Message" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <ul aria-label="Attached images">{images.map((image) => <li key={image.id}>{image.name}</li>)}</ul>
      {images.map((image) => <button key={image.id} onClick={() => setImages((prev) => prev.filter((i) => i.id !== image.id))}>Remove {image.name}</button>)}
    </div>
  );
}

const type = (text: string) => fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
const tray = () => screen.getByLabelText("Attached images").querySelectorAll("li");

async function openPaper() {
  render(<FocusToolsProvider><ResourcesTool /><Composer /></FocusToolsProvider>);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "QP" })); });
  await screen.findByTestId("reader");
  // The document is published once pdf.js has its pages.
  await act(async () => { await Promise.resolve(); });
}

beforeEach(() => { localStorage.clear(); api.calls = []; api.regions = []; crop.plans = []; });
afterEach(() => cleanup());

describe("Sylvie sees the open question", () => {
  it("attaches one picture of the named question, cut from the question bank's regions", async () => {
    api.regions = [{ page: 4, x: 40, y: 100, width: 500, height: 300 }];
    await openPaper();
    type("help with question 2");
    await waitFor(() => expect(tray()).toHaveLength(1), { timeout: 3000 });
    expect(tray()[0].textContent).toBe("Q2 · 9709 P1 s21 v2 qp.jpg");
    expect(api.calls.some((u) => u.includes("/api/resources/documents/qp-12/questions?label=2"))).toBe(true);
    expect(crop.plans[0].slices.map((s) => s.page)).toEqual([4]);
  });

  it("asks for the part the message names", async () => {
    await openPaper();
    type("stuck on 3(b)(ii)");
    await waitFor(() => expect(tray()).toHaveLength(1), { timeout: 3000 });
    expect(api.calls.some((u) => u.endsWith(`questions?label=${encodeURIComponent("3(b)(ii)")}`))).toBe(true);
  });

  it("falls back to the page in view when the bank has nothing, and for 'this question'", async () => {
    await openPaper();
    type("help with question 9");
    await waitFor(() => expect(tray()).toHaveLength(1), { timeout: 3000 });
    expect(crop.plans[0].slices.map((s) => s.page)).toEqual([4]); // the reader's page 3, counted from 0
    type("I don't get this question");
    await waitFor(() => expect(crop.plans).toHaveLength(2), { timeout: 3000 });
    expect(tray()).toHaveLength(1);
  });

  it("attaches nothing to a message that names no question, and does not put back a picture the student removed", async () => {
    api.regions = [{ page: 4, x: 40, y: 100, width: 500, height: 300 }];
    await openPaper();
    type("explain circular motion");
    await new Promise((r) => setTimeout(r, 700));
    expect(tray()).toHaveLength(0);
    type("help with question 2");
    await waitFor(() => expect(tray()).toHaveLength(1), { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: /^Remove/ }));
    type("help with question 2 please");
    await new Promise((r) => setTimeout(r, 700));
    expect(tray()).toHaveLength(0);
    expect(crop.plans).toHaveLength(1);
    // A different question is a new picture.
    type("help with question 3");
    await waitFor(() => expect(tray()).toHaveLength(1), { timeout: 3000 });
  });

  it("takes the picture away when the reader closes", async () => {
    api.regions = [{ page: 4, x: 40, y: 100, width: 500, height: 300 }];
    await openPaper();
    type("help with question 2");
    await waitFor(() => expect(tray()).toHaveLength(1), { timeout: 3000 });
    cleanup();
    render(<FocusToolsProvider><Composer /></FocusToolsProvider>);
    type("help with question 2");
    await new Promise((r) => setTimeout(r, 700));
    expect(tray()).toHaveLength(0);
  });
});
