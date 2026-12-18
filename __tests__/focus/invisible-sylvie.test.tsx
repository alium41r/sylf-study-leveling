/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { FocusToolsProvider, useFocusTools } from "@/app/focus/components/FocusToolsContext";
import FocusToolWindow from "@/app/focus/components/FocusToolWindow";
import InvisibleSylvie from "@/app/focus/components/sylvie/InvisibleSylvie";

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ token: "mock-token", user: { id: 1, name: "Test", email: "test@example.com" } }),
  useOptionalUser: () => ({ id: 1, name: "Test", email: "test@example.com", resources: "approved" }),
}));

function OpenSylvie() {
  const { openTool } = useFocusTools();
  return <button type="button" onClick={() => openTool("ai")}>open sylvie</button>;
}

function renderFocus(timerAlign: "left" | "center" | "right" = "center") {
  return render(<FocusToolsProvider subjectName="Physics">
    <div data-focus-workspace="true" data-testid="workspace">
      <OpenSylvie />
      <FocusToolWindow />
      <InvisibleSylvie timerAlign={timerAlign} scenic />
    </div>
  </FocusToolsProvider>);
}

describe("Invisible Sylvie on the Focus page", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const path = String(url);
      if (path === "/api/system-messages/chat") return { ok: true, status: 200, json: async () => ({ sessionId: 42, reply: "Light bends toward the normal." }) } as Response;
      if (path.includes("/api/system-messages")) return { ok: true, status: 200, json: async () => ({ messages: [] }) } as Response;
      if (path.includes("/api/chats")) return { ok: true, status: 200, json: async () => ({ sessions: [] }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    }) as typeof fetch;
  });

  it("moves Sylvie out of her window onto the background, shifts a centred timer away, and remembers the choice", async () => {
    await act(async () => { renderFocus("center"); });
    await act(async () => { fireEvent.click(screen.getByText("open sylvie")); });
    expect(screen.queryByTestId("invisible-sylvie")).toBeNull();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Switch to invisible mode" })); });
    const invisible = await screen.findByTestId("invisible-sylvie");
    expect(invisible.getAttribute("data-side")).toBe("right");
    expect(invisible.hasAttribute("data-scenic")).toBe(true);
    // One composer only: her window stepped aside.
    expect(screen.getAllByRole("textbox", { name: "Message Sylvie" })).toHaveLength(1);
    expect(screen.getByTestId("workspace").dataset.sylvieShift).toBe("left");
    expect(localStorage.getItem("focus_sylvie_invisible")).toBe("true");

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Show Sylvie in a window" })); });
    await waitFor(() => expect(screen.queryByTestId("invisible-sylvie")).toBeNull());
    expect(screen.getByTestId("workspace").dataset.sylvieShift).toBeUndefined();
    expect(screen.getByRole("button", { name: "Switch to invisible mode" })).toBeDefined();
    expect(localStorage.getItem("focus_sylvie_invisible")).toBe("false");
  });

  it("takes the left side when the timer sits on the right, without moving it", async () => {
    localStorage.setItem("focus_sylvie_invisible", "true");
    await act(async () => { renderFocus("right"); });
    await act(async () => { fireEvent.click(screen.getByText("open sylvie")); });
    expect((await screen.findByTestId("invisible-sylvie")).getAttribute("data-side")).toBe("left");
    expect(screen.getByTestId("workspace").dataset.sylvieShift).toBe("none");
  });

  it("keeps the conversation when switching modes, and closes from invisible mode", async () => {
    await act(async () => { renderFocus(); });
    await act(async () => { fireEvent.click(screen.getByText("open sylvie")); });
    fireEvent.change(screen.getByPlaceholderText(/Ask Sylvie/i), { target: { value: "Why does light bend?" } });
    await act(async () => { fireEvent.click(screen.getByTitle("Send Message (Enter)")); });
    await screen.findByText("Light bends toward the normal.");

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Switch to invisible mode" })); });
    await screen.findByTestId("invisible-sylvie");
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/api/system-messages?limit=100&sessionId=42"))).toBe(true));

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Close Sylvie" })); });
    await waitFor(() => expect(screen.queryByTestId("invisible-sylvie")).toBeNull());
    expect(screen.getByTestId("workspace").dataset.sylvieSide).toBeUndefined();
  });
});
