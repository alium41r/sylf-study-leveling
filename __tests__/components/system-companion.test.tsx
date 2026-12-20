import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SystemAIProvider } from "@/app/components/system/SystemAIProvider";
import Sidebar from "@/app/components/Sidebar";
import { CompanionCard } from "@/app/settings/appearance/components/CompanionCard";
import type { UserStats } from "@/app/components/AuthProvider";

const state = vi.hoisted(() => ({
  user: { id: 1, username: "scholar", name: "Scholar", level: 1, hunterRank: "E" } as UserStats | null,
  pathname: "/goals",
  searchParams: new URLSearchParams(),
  reducedMotion: false,
  simple: false,
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => state.searchParams,
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: state.user, logout: vi.fn(), refreshStats: vi.fn() }),
}));
vi.mock("@/app/components/SettingsContext", () => ({
  useSettings: () => ({ openSettings: vi.fn() }),
}));
vi.mock("@/app/components/ProfileModalContext", () => ({
  useProfileModal: () => ({ openProfile: vi.fn() }),
}));
vi.mock("@/lib/client-data-cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-data-cache")>();
  return {
    ...actual,
    fetchCachedJSON: vi.fn(async () => ({})),
    invalidateClientCache: vi.fn(),
  };
});
vi.mock("@/lib/client-prefetch", () => ({
  prefetchRouteData: vi.fn(),
}));
vi.mock("@/app/components/super-simple", () => ({
  useSuperSimple: () => ({ simple: state.simple, setSimple: vi.fn() }),
}));
vi.mock("@/app/hooks/useSocialUnreadIndicator", () => ({
  useSocialUnreadIndicator: () => ({ hasUnread: false, count: 0 }),
}));
vi.mock("@/app/components/AiPlannerModal", () => ({ AiPlannerModal: () => null }));
vi.mock("@/app/components/system/SystemOverlay", () => ({
  default: ({ open, onClose }: { open: boolean; onClose: () => void }) => open ? (
    <div role="dialog" aria-label="Sylvie"><button onClick={onClose}>Close conversation</button></div>
  ) : null,
}));
vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motion = Object.fromEntries(["button", "span", "div"].map(tag => [tag,
    React.forwardRef<HTMLElement, Record<string, unknown>>(function MotionElement(props, ref) {
      const domProps = { ...props };
      for (const key of ["initial", "animate", "exit", "transition", "whileHover", "whileTap", "layout"]) delete domProps[key];
      domProps.onMouseEnter = domProps.onHoverStart;
      domProps.onMouseLeave = domProps.onHoverEnd;
      delete domProps.onHoverStart;
      delete domProps.onHoverEnd;
      return React.createElement(tag, { ...domProps, ref });
    }),
  ]));
  return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => children, useReducedMotion: () => state.reducedMotion };
});

function App({ mobile = false, onClose = vi.fn() } = {}) {
  return (
    <SystemAIProvider>
      <CompanionCard />
      <Sidebar mobile={mobile} onCloseMobile={onClose} />
    </SystemAIProvider>
  );
}
const companion = () => document.querySelector("[data-sylf-companion]");
const findLauncher = () => screen.findByRole("button", { name: /Ask Sylvie/ });

beforeEach(() => {
  localStorage.clear();
  state.user = { id: 1, username: "scholar", name: "Scholar", level: 1, hunterRank: "E" } as UserStats;
  state.pathname = "/goals";
  state.searchParams = new URLSearchParams();
  state.reducedMotion = false;
  state.simple = false;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Floating System companion", () => {
  it("reuses the canonical companion and opens/closes the existing conversation", async () => {
    render(<App />);
    const fab = await findLauncher();
    expect(companion()).toHaveAttribute("data-expression", "NEUTRAL");
    expect(screen.getByRole("switch", { name: "Show companion" })).toHaveAttribute("aria-checked", "true");
    // The toggle lives in Appearance (CompanionCard), not in the Sidebar rail.
    expect(document.querySelector("[data-spaces-rail] [role='switch']")).toBeNull();
    fireEvent.click(fab);
    expect(await screen.findByRole("dialog", { name: "Sylvie" })).toBeInTheDocument();
    expect(companion()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close conversation" }));
    expect(await findLauncher()).toBeInTheDocument();
  });

  it("smiles and waves on hover/focus and returns to idle without replacing the art", async () => {
    render(<App />);
    const fab = await findLauncher();
    const svg = companion()?.querySelector("svg");
    fireEvent.mouseEnter(fab);
    expect(fab).toHaveAttribute("data-attentive", "true");
    expect(companion()).toHaveAttribute("data-expression", "HAPPY");
    expect(companion()).toHaveAttribute("data-action", "HELLO");
    fireEvent.focus(fab);
    fireEvent.mouseLeave(fab);
    expect(companion()).toHaveAttribute("data-expression", "HAPPY");
    fireEvent.blur(fab);
    expect(companion()).toHaveAttribute("data-expression", "NEUTRAL");
    expect(companion()?.querySelector("svg")).toBe(svg);
  });

  it("remembers visibility across visits and keeps different accounts isolated", async () => {
    const view = render(<App />);
    await findLauncher();
    fireEvent.click(screen.getByRole("switch", { name: "Show companion" }));
    expect(localStorage.getItem("sylf:companion-visible:1")).toBe("false");
    expect(companion()).not.toBeInTheDocument();
    view.unmount();
    const nextVisit = render(<App />);
    expect(companion()).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Show companion" })).toHaveAttribute("aria-checked", "false");
    state.user = { ...state.user!, id: 2 };
    nextVisit.rerender(<App />);
    await waitFor(() => expect(companion()).toBeInTheDocument());
    state.user = { ...state.user!, id: 1 };
    nextVisit.rerender(<App />);
    expect(companion()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Show companion" }));
    await waitFor(() => expect(companion()).toBeInTheDocument());
  });

  it("syncs changes from another tab and hides on logout or unsupported routes", async () => {
    const view = render(<App />);
    await findLauncher();
    act(() => {
      localStorage.setItem("sylf:companion-visible:1", "false");
      window.dispatchEvent(new StorageEvent("storage", { key: "sylf:companion-visible:1" }));
    });
    expect(companion()).not.toBeInTheDocument();
    act(() => {
      localStorage.removeItem("sylf:companion-visible:1");
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    await waitFor(() => expect(companion()).toBeInTheDocument());
    state.pathname = "/system";
    view.rerender(<App />);
    expect(companion()).not.toBeInTheDocument();
    state.pathname = "/goals";
    state.user = null;
    view.rerender(<App />);
    expect(companion()).not.toBeInTheDocument();
  });

  it("keeps the toggle usable without storage and hides the card in Super Simple or without provider", async () => {
    vi.spyOn(localStorage, "getItem").mockImplementation(() => { throw new Error("Storage blocked"); });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("Storage blocked"); });
    const view = render(<App mobile />);
    await findLauncher();
    const companionSwitch = screen.getByRole("switch", { name: "Show companion" });
    expect(companionSwitch).toHaveAttribute("aria-checked", "true");
    // The toggle is no longer rendered inside the legacy mobile drawer.
    expect(document.querySelector("[data-spaces-drawer] [role='switch']")).toBeNull();
    fireEvent.click(companionSwitch);
    expect(companion()).not.toBeInTheDocument();
    expect(companionSwitch).toHaveAttribute("aria-checked", "false");
    fireEvent.click(companionSwitch);
    await waitFor(() => expect(companion()).toBeInTheDocument());

    state.simple = true;
    view.rerender(<App mobile />);
    expect(screen.queryByRole("switch", { name: "Show companion" })).toBeNull();
    expect(companion()).not.toBeInTheDocument();

    state.simple = false;
    view.unmount();
    const { container } = render(<CompanionCard />);
    expect(container.firstChild).toBeNull();
  });

  it("respects reduced motion while retaining the expression change", async () => {
    state.reducedMotion = true;
    render(<App />);
    const fab = await findLauncher();
    expect(companion()).toHaveAttribute("data-motion", "none");
    fireEvent.focus(fab);
    expect(companion()).toHaveAttribute("data-expression", "HAPPY");
  });
});
