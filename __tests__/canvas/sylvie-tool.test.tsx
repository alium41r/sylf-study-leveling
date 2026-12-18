// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { WorkspaceWindow } from "@/lib/workspace/windows";

const chatState = vi.hoisted(() => ({ options: null as null | { sessionId?: number | null; onSession?: (v: unknown) => void }, sessionId: null as number | null }));

vi.mock("@/app/components/system/chat/useSylvieChat", () => ({
  useSylvieChat: (options: { sessionId?: number | null; onSession?: (v: unknown) => void }) => {
    chatState.options = options;
    return { messages: [], busy: false, loading: false, historyError: "", quotaReached: false, viewKey: 0, sessionId: options.sessionId ?? chatState.sessionId,
      send: vi.fn(), stop: vi.fn(), selectSession: vi.fn(), reload: vi.fn(), media: { images: [], addFiles: vi.fn(), remove: vi.fn(), addReference: vi.fn(), error: "" },
      uploading: false, draft: "", setDraft: vi.fn(), submitDraft: vi.fn(), choices: null, answering: false, answerFreely: vi.fn() };
  },
}));
vi.mock("@/app/components/system/chat/ChatConversation", () => ({ default: () => <div data-testid="conversation" /> }));
vi.mock("@/app/components/system/chat/ChatComposer", () => ({ default: () => <div data-testid="composer" /> }));
vi.mock("@/app/components/system/chat/ImageDrop", () => ({ ImageDropOverlay: () => null, useImageDrop: () => ({ dragging: false, dropProps: {} }) }));

import SylvieTool from "@/app/canvas/components/tools/SylvieTool";

const win = (state: WorkspaceWindow["state"] = {}) => ({ id: "w1", tool: "sylvie", x: 0, y: 0, w: 400, h: 500, z: 1, minimized: false, state }) as unknown as WorkspaceWindow;

describe("SylvieTool", () => {
  beforeEach(() => {
    chatState.options = null; chatState.sessionId = null;
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ sessions: [{ id: 7, title: "Integration by parts" }] }) })));
  });

  it("patches the session id when a session starts", async () => {
    const patch = vi.fn();
    render(<SylvieTool window={win()} lifecycle="active" patch={patch} />);
    await screen.findByTestId("conversation");
    act(() => chatState.options!.onSession!({ sessionId: 42, session: { id: 42, title: "Hello" } }));
    expect(patch).toHaveBeenCalledWith({ sessionId: 42 });
  });

  it("restores the conversation from window.state.sessionId and titles the window", async () => {
    const patch = vi.fn();
    render(<SylvieTool window={win({ sessionId: 7 })} lifecycle="visible" patch={patch} />);
    expect(chatState.options!.sessionId).toBe(7);
    await waitFor(() => expect(patch).toHaveBeenCalledWith({ title: "Integration by parts" }));
  });

  it("starts blank when nothing is saved", () => {
    render(<SylvieTool window={win()} lifecycle="background" patch={vi.fn()} />);
    expect(chatState.options!.sessionId).toBeNull();
  });
});
