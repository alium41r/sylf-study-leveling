import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SystemScreen } from "@/app/system/components/SystemScreen";
import { setSuperSimple } from "@/app/components/super-simple/SuperSimple";
import { preparePlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";
import { consumePlannerHandoff, discardPlannerHandoff, openPlannerHandoff } from "@/lib/ai/sylvie/planner-handoff-client";

const auth = vi.hoisted(() => ({ user: { id: 7 } as { id: number } | null }));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/lib/client-data-cache", () => ({ fetchCachedJSON: vi.fn(async () => ({ sessions: [] })), invalidateClientCache: vi.fn() }));
vi.mock("@/app/system/components/SessionSidebar", () => ({ default: () => null }));
vi.mock("@/app/system/components/ConversationPanel", () => ({ default: () => <div>Conversation</div> }));
vi.mock("@/app/system/components/PlannerTab", async () => {
  const { useState } = await import("react");
  return {
    default: function PlannerDraft({ handoff }: { handoff?: { request: string } }) {
      // An intake may retain its initial request internally; account changes must remount it.
      const [request] = useState(handoff?.request ?? "No carried request");
      return <div>{request}</div>;
    },
  };
});

beforeEach(() => {
  auth.user = { id: 7 };
  discardPlannerHandoff();
  window.history.replaceState({}, "", "/system");
});
afterEach(() => { cleanup(); discardPlannerHandoff(); });

describe("Planner request account boundaries", () => {
  it("clears the carried request and its child intake when the signed-in account changes", () => {
    const handoff = preparePlannerHandoff({ id: "account-test-1", message: "Plan my private biology exam revision" });
    const view = render(<SystemScreen />);
    act(() => openPlannerHandoff(handoff, vi.fn(), 7));
    expect(screen.getByText(handoff.request)).toBeInTheDocument();

    auth.user = { id: 8 };
    view.rerender(<SystemScreen />);
    expect(screen.queryByText(handoff.request)).not.toBeInTheDocument();
    expect(screen.getByText("No carried request")).toBeInTheDocument();

    auth.user = null;
    view.rerender(<SystemScreen />);
    auth.user = { id: 7 };
    view.rerender(<SystemScreen />);
    expect(screen.queryByText(handoff.request)).not.toBeInTheDocument();
  });

  it("discards an unconsumed request when the workspace is signed out", () => {
    const handoff = preparePlannerHandoff({ id: "account-test-2", message: "Plan my private chemistry exam revision" });
    openPlannerHandoff(handoff, vi.fn(), 7);
    auth.user = null;
    render(<SystemScreen />);
    expect(consumePlannerHandoff(7)).toBeNull();
  });

  it("starts a new chat from the compact header and returns to the conversation tab", () => {
    render(<SystemScreen />);
    fireEvent.click(screen.getByRole("tab", { name: "PLANNER" }));
    expect(screen.queryByText("Conversation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.getByRole("tab", { name: "CONVERSATION" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Conversation")).toBeInTheDocument();
  });

  it("keeps the Planner tab switcher visible and functional in Super Simple / mobile mode", () => {
    act(() => setSuperSimple(true));
    try {
      render(<SystemScreen />);
      const tablist = screen.getByRole("tablist", { name: "Sylvie mode" });
      expect(tablist.hasAttribute("data-simple-hide")).toBe(false);
      fireEvent.click(screen.getByRole("tab", { name: "PLANNER" }));
      expect(screen.getByRole("tab", { name: "PLANNER" })).toHaveAttribute("aria-selected", "true");
      expect(screen.queryByText("Conversation")).not.toBeInTheDocument();
      expect(screen.getByText("No carried request")).toBeInTheDocument();
    } finally {
      act(() => setSuperSimple(false));
    }
  });
});
