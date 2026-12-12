/**
 * @vitest-environment jsdom
 *
 * The Focus page's Resources tool (past papers, topicals, notes and worksheets in a compact reader), its place in the dock for
 * approved accounts only, and Sylvie's controls sitting in her window's own title bar instead of a second bar.
 */
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within, act } from "@testing-library/react";

const auth = vi.hoisted(() => ({ user: { id: 7, name: "Ali", email: "a@example.com", resources: "approved" as string } }));
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ token: "t", user: auth.user }),
  useOptionalUser: () => auth.user,
}));
vi.mock("@/app/components/AcousticsContext", () => ({ useAcoustics: () => ({ isPlaying: false }) }));
vi.mock("@/app/components/ImmersiveModeButton", () => ({ ImmersiveModeButton: () => null }));

// The shared reader is tested on its own; here it only shows what it was given.
vi.mock("@/app/components/pdf-reader/Reader", () => ({
  default: (p: { title: string; compact?: boolean; annotationKey: string; onClose?: () => void; extra?: React.ReactNode }) => (
    <div data-testid="reader" data-compact={String(!!p.compact)} data-key={p.annotationKey}>
      {p.title}
      <button onClick={p.onClose}>Back</button>
      {p.extra}
    </div>
  ),
}));

const doc = (id: string, fileType: string, variant = "2") => ({ id, title: `9709 P1 s21 v${variant} ${fileType}`, pageCount: 20, year: 2021, session: "s", component: "1", variant, fileType });
vi.mock("@/app/resources/components/use-library-documents", () => ({
  useLibraryDocuments: () => ({ load: { state: "ready", documents: [doc("qp-12", "qp"), doc("ms-12", "ms")] }, retry: vi.fn() }),
  readThrough: vi.fn(async () => ({ worksheets: [] })),
}));
const SHA = "a".repeat(64);
vi.mock("@/lib/api-transport", () => ({
  apiFetch: vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ url: "https://files.example/doc.pdf", key: `pdf:${SHA}` }) })),
}));

// Sylvie's chat is tested elsewhere; here only her header controls matter.
vi.mock("@/app/components/system/chat/useSylvieChat", () => ({
  useSylvieChat: () => ({
    messages: [], busy: false, loading: false, historyError: "", viewKey: "v", sessionId: null, choices: [], answering: null, quotaReached: false, uploading: false,
    media: { images: [], addFiles: vi.fn(), remove: vi.fn(), error: "", addReference: vi.fn() },
    send: vi.fn(), draft: "", setDraft: vi.fn(), selectSession: vi.fn(), reload: vi.fn(), stop: vi.fn(), submitDraft: vi.fn(), answerFreely: vi.fn(),
  }),
}));
vi.mock("@/app/components/system/chat/ChatConversation", () => ({ default: () => <div data-testid="conversation" /> }));
vi.mock("@/app/components/system/chat/ChatComposer", () => ({ default: () => <div data-testid="composer" /> }));

import { FocusToolsProvider, useFocusTools } from "@/app/focus/components/FocusToolsContext";
import FocusToolWindow from "@/app/focus/components/FocusToolWindow";
import FocusToolsDock from "@/app/focus/components/FocusToolsDock";
import ResourcesTool from "@/app/focus/components/tools/ResourcesTool";

function Harness({ tool }: { tool: "ai" | "resources" }) {
  const { openTool } = useFocusTools();
  return (
    <div data-focus-workspace="true">
      <button onClick={() => openTool(tool)}>Open</button>
      <FocusToolWindow />
    </div>
  );
}

beforeEach(() => {
  auth.user = { ...auth.user, resources: "approved" };
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ sessions: [] }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Resources in the Focus tools", () => {
  it("is in the dock for approved accounts only", () => {
    render(<FocusToolsProvider><FocusToolsDock defaultExpanded /></FocusToolsProvider>);
    expect(screen.getAllByRole("button", { name: /Resources/i }).length).toBeGreaterThan(0);
    cleanup();
    auth.user = { ...auth.user, resources: "pending" };
    render(<FocusToolsProvider><FocusToolsDock defaultExpanded /></FocusToolsProvider>);
    expect(screen.queryAllByRole("button", { name: /Resources/i })).toHaveLength(0);
  });

  it("tells an account without access where to ask, and opens nothing", () => {
    auth.user = { ...auth.user, resources: "requested" };
    render(<FocusToolsProvider><ResourcesTool /></FocusToolsProvider>);
    expect(screen.getByText(/approved accounts/i)).toBeDefined();
    expect(screen.queryByRole("tablist", { name: "Kind" })).toBeNull();
  });

  it("lists a sitting's files and opens the question paper in the compact reader, with a switch to its mark scheme and back", async () => {
    render(<FocusToolsProvider><ResourcesTool /></FocusToolsProvider>);
    expect(screen.getByText("2021")).toBeDefined();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "QP" })); });

    const reader = await screen.findByTestId("reader");
    expect(reader.dataset.compact).toBe("true");
    expect(reader.dataset.key).toBe(`pdf:${SHA}`);
    expect(reader.textContent).toContain("9709 P1 s21 v2 qp");

    await act(async () => { fireEvent.click(within(reader).getByRole("button", { name: /mark scheme/i })); });
    const scheme = await screen.findByTestId("reader");
    expect(scheme.textContent).toContain("9709 P1 s21 v2 ms");
    expect(within(scheme).getByRole("button", { name: /question paper/i })).toBeDefined();

    fireEvent.click(within(scheme).getByRole("button", { name: "Back" }));
    expect(screen.getByRole("tablist", { name: "Kind" })).toBeDefined();
  });

  it("opens in its own window from the focus tools", () => {
    render(<FocusToolsProvider><Harness tool="resources" /></FocusToolsProvider>);
    fireEvent.click(screen.getByText("Open"));
    expect(screen.getByRole("dialog", { name: "RESOURCES" })).toBeDefined();
  });
});

describe("Sylvie's window", () => {
  it("has one title bar: her new-chat and history buttons sit in the window's own bar", () => {
    render(<FocusToolsProvider subjectName="Physics"><Harness tool="ai" /></FocusToolsProvider>);
    fireEvent.click(screen.getByText("Open"));
    const slot = screen.getByTestId("tool-header-slot-ai");
    expect(within(slot).getByRole("button", { name: "New conversation" })).toBeDefined();
    expect(within(slot).getByRole("button", { name: "Conversation history" })).toBeDefined();
    // No second bar inside the content.
    const content = screen.getByTestId("tool-content-ai");
    expect(within(content).queryByText("Study assistant")).toBeNull();
    expect(within(content).queryByRole("button", { name: "New conversation" })).toBeNull();
  });
});
