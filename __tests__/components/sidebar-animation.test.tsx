import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within, cleanup, waitFor } from "@testing-library/react";
import Sidebar from "@/app/components/Sidebar";
import MobileBottomNav from "@/app/components/MobileBottomNav";
import { clearClientCache } from "@/lib/client-data-cache";

// The Spaces navigation: the corner switcher, the current Space's rail, its foot, and the mobile drawer.

const state = vi.hoisted(() => ({
  pathname: "/dashboard",
  push: vi.fn(),
  user: null as Record<string, unknown> | null,
  socialUnread: { hasUnread: false, count: 0 },
  // Sylf World's switch (lib/sylf-world.ts). Most of these tests cover the navigation as it is with World on, which is
  // what switching it back on restores; "Sylf World switched off" covers the website as it ships now.
  world: true,
  game: true,
}));

vi.mock("@/lib/sylf-world", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sylf-world")>()),
  get WORLD_ENABLED() {
    return state.world;
  },
  get WORLD_GAME_ENABLED() {
    return state.game;
  },
}));

const baseUser = {
  id: 1,
  email: "scholar@example.com",
  username: "ali",
  name: "ali",
  hunterRank: "E",
  level: 4,
  currentXP: 100,
  xpToNextLevel: 500,
  hp: 100,
  maxHp: 100,
  streakDays: 4,
  totalStudyMinutes: 240,
  sylph: 50,
  hasCompletedOnboarding: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  avatarUrl: "https://example.com/avatar.jpg",
  isAdmin: false,
};

const mockLogout = vi.fn();
const mockOpenSettings = vi.fn();
const mockOpenProfile = vi.fn();

vi.mock("@/app/hooks/useSocialUnreadIndicator", () => ({
  useSocialUnreadIndicator: () => state.socialUnread,
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: state.user, logout: mockLogout, refreshStats: vi.fn() }),
}));

vi.mock("@/app/components/SettingsContext", () => ({
  useSettings: () => ({ openSettings: mockOpenSettings }),
}));

vi.mock("@/app/components/ProfileModalContext", () => ({
  useProfileModal: () => ({ openProfile: mockOpenProfile }),
}));

vi.mock("@/lib/client-prefetch", () => ({ prefetchRouteData: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
}));

async function renderSidebar(props: React.ComponentProps<typeof Sidebar> = {}) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(<Sidebar {...props} />);
  });
  return result;
}

const rail = () => screen.getByRole("navigation", { name: /pages$/ });
const railLinks = () => within(rail()).getAllByRole("link");

beforeEach(() => {
  vi.clearAllMocks();
  clearClientCache();
  localStorage.clear();
  state.pathname = "/dashboard";
  state.user = { ...baseUser };
  state.socialUnread = { hasUnread: false, count: 0 };
  state.world = true;
  state.game = true;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Spaces rail", () => {
  it("shows Home's pages at /dashboard with Today selected", async () => {
    await renderSidebar();
    expect(screen.getByRole("navigation", { name: "Home pages" })).toBeInTheDocument();
    expect(railLinks().map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Today", "/dashboard"],
      ["Objectives", "/goals"],
      ["Calendar", "/calendar"],
      ["Timer", "/timer"],
      ["Social", "/social"],
    ]);
    expect(within(rail()).getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");
    // Roving focus: only the selected page is in the tab order.
    expect(railLinks().map((link) => link.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1", "-1"]);
    expect(screen.getByTestId("rail-marker")).toBeInTheDocument();
  });

  it("shows Workspace's pages on Sylvie's page, keeping Sylvie's own icon", async () => {
    state.pathname = "/system";
    await renderSidebar();
    expect(screen.getByRole("navigation", { name: "Workspace pages" })).toBeInTheDocument();
    const sylvie = within(rail()).getByRole("link", { name: "Sylvie" });
    expect(sylvie).toHaveAttribute("href", "/system");
    expect(sylvie).toHaveAttribute("aria-current", "page");
    expect(sylvie.querySelector("[data-sylvie-icon]")).toBeInTheDocument();
    expect(within(rail()).queryByRole("link", { name: /Studio/ })).toBeNull();
  });

  it("keeps Studio off the rail for administrators; it lives in the System Hub", async () => {
    state.pathname = "/notes";
    state.user = { ...baseUser, isAdmin: true };
    await renderSidebar();
    expect(within(rail()).queryByRole("link", { name: /Studio/ })).toBeNull();
  });

  it("shows Sylf World's pages in the shop, with /shop and /inventory as one page", async () => {
    state.pathname = "/shop";
    await renderSidebar();
    expect(screen.getByRole("navigation", { name: "Sylf World pages" })).toBeInTheDocument();
    expect(railLinks().map((link) => link.textContent)).toEqual(["World", "Locker", "Shop"]);
    expect(within(rail()).getByRole("link", { name: "Shop" })).toHaveAttribute("aria-current", "page");
  });

  it("selects nothing on a Home page that has no place on the rail", async () => {
    state.pathname = "/planner";
    await renderSidebar();
    expect(screen.getByRole("navigation", { name: "Home pages" })).toBeInTheDocument();
    expect(railLinks().every((link) => !link.hasAttribute("aria-current"))).toBe(true);
    expect(railLinks()[0]).toHaveAttribute("tabindex", "0");
  });

  it("moves focus along the rail with the arrow keys", async () => {
    await renderSidebar();
    const [today, objectives] = railLinks();
    today.focus();
    fireEvent.keyDown(today, { key: "ArrowDown" });
    expect(document.activeElement).toBe(objectives);
    fireEvent.keyDown(objectives, { key: "ArrowUp" });
    fireEvent.keyDown(today, { key: "ArrowUp" });
    expect(document.activeElement).toBe(railLinks()[4]);
  });
});

describe("Spaces switcher", () => {
  it("rests as a single icon that names the current Space, with the bar hidden", async () => {
    await renderSidebar();
    const icon = screen.getByRole("button", { name: "Spaces. Current Space: Home" });
    expect(icon).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Spaces" })).toBeNull();
    expect(document.getElementById("sylf-spaces-bar")).toHaveAttribute("aria-hidden", "true");
  });

  it("lets clicks through everywhere but its icon while closed, since it spans the open bar's width", async () => {
    await renderSidebar();
    const switcher = document.querySelector("[data-spaces-switcher]") as HTMLElement;
    expect(switcher.className).toContain("pointer-events-none");
    const icon = screen.getByTestId("spaces-icon");
    expect(icon.parentElement?.className).toContain("pointer-events-auto");
    expect(document.getElementById("sylf-spaces-bar")).toHaveStyle({ pointerEvents: "none" });
  });

  it("opens into Home, Workspace and Sylf World, leading to each Space's first page", async () => {
    await renderSidebar();
    await act(async () => {
      fireEvent.click(screen.getByTestId("spaces-icon"));
    });
    const bar = screen.getByRole("navigation", { name: "Spaces" });
    const links = within(bar).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Home", "/dashboard"],
      ["Workspace", "/canvas"],
      ["Sylf World", "/world"],
    ]);
    expect(within(bar).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("spaces-icon")).toHaveAttribute("aria-expanded", "true");
  });

  it("returns each Space to the page last opened in it", async () => {
    localStorage.setItem("sylf.web.spaces.v1:1", JSON.stringify({ workspace: "sylvie", world: "shop" }));
    state.pathname = "/calendar";
    await renderSidebar();
    await act(async () => {
      fireEvent.click(screen.getByTestId("spaces-icon"));
    });
    const bar = screen.getByRole("navigation", { name: "Spaces" });
    expect(within(bar).getByRole("link", { name: "Workspace" })).toHaveAttribute("href", "/system");
    expect(within(bar).getByRole("link", { name: "Sylf World" })).toHaveAttribute("href", "/inventory");
    expect(within(bar).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/calendar");
    expect(JSON.parse(localStorage.getItem("sylf.web.spaces.v1:1")!)).toEqual({ home: "calendar", workspace: "sylvie", world: "shop" });
  });

  it("closes on Escape and on an outside click, returning focus to the icon", async () => {
    await renderSidebar();
    const icon = screen.getByTestId("spaces-icon");
    await act(async () => {
      fireEvent.click(icon);
    });
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(icon).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(icon);
    await act(async () => {
      fireEvent.click(icon);
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("spaces-outside"));
    });
    expect(icon).toHaveAttribute("aria-expanded", "false");
  });

  it("goes straight to a Space with Alt + 1, 2 or 3, but not while typing", async () => {
    await renderSidebar();
    await act(async () => {
      fireEvent.keyDown(window, { code: "Digit2", key: "2", altKey: true });
    });
    expect(state.push).toHaveBeenCalledWith("/canvas");
    await act(async () => {
      fireEvent.keyDown(window, { code: "Digit1", key: "1", altKey: true });
    });
    expect(state.push).toHaveBeenCalledTimes(1);

    const input = document.createElement("input");
    document.body.appendChild(input);
    await act(async () => {
      fireEvent.keyDown(input, { code: "Digit3", key: "3", altKey: true });
    });
    expect(state.push).toHaveBeenCalledTimes(1);
    input.remove();
  });
});

describe("Rail foot", () => {
  it("keeps notifications and the System Hub without the companion switch", async () => {
    await renderSidebar();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open System Hub" }));
    });
    expect(mockOpenSettings).toHaveBeenCalled();
  });

  it("shows a subtle unread dot on Social when unread messages or pings exist", async () => {
    state.socialUnread = { hasUnread: true, count: 2 };
    await renderSidebar();
    const socialLink = within(rail()).getByRole("link", { name: /Social/ });
    expect(within(socialLink).getByTestId("social-unread-dot")).toBeInTheDocument();
    expect(socialLink).toHaveTextContent("Unread messages or pings");
  });

  it("shows numeric badge, preserves unread highlight while viewing, dismisses single item, navigates, and closes on Escape", async () => {
    state.pathname = "/goals";
    const sample = [
      {
        id: 101,
        type: "QUEST",
        content: "[QUEST_COMPLETE] Morning Math\n+50 XP",
        read: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 102,
        type: "INFO",
        content: "Welcome to Sylf",
        read: true,
        createdAt: new Date().toISOString(),
      },
    ];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return { ok: true, json: async () => ({ success: true }) };
      if (init?.method === "DELETE") return { ok: true, json: async () => ({ success: true }) };
      return { ok: true, json: async () => sample };
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderSidebar();
    await waitFor(() => expect(screen.getByTestId("notifications-unread-badge")).toHaveTextContent("1"));

    const bell = screen.getByRole("button", { name: "Notifications (1 unread)" });
    await act(async () => {
      fireEvent.click(bell);
    });

    const dialog = screen.getByRole("dialog", { name: "Notifications" });
    expect(dialog).toBeInTheDocument();
    // Unread highlight stays preserved while popover is open even after PATCH marks it read
    expect(dialog.querySelector('[data-notification-id="101"]')).toHaveAttribute("data-unread", "true");
    expect(dialog.querySelector('[data-notification-id="102"]')).toHaveAttribute("data-unread", "false");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/notifications",
      expect.objectContaining({ method: "PATCH" })
    );

    // Dismiss single item
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /Dismiss Morning Math/i }));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/notifications?id=101",
      expect.objectContaining({ method: "DELETE" })
    );
    expect(dialog.querySelector('[data-notification-id="101"]')).toBeNull();

    // Escape closes popover and restores focus to bell button
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notifications" })).toBeNull());
    expect(document.activeElement).toBe(bell);
  });

  it("navigates and closes notifications popover when clicking a linked notification", async () => {
    state.pathname = "/goals";
    const sample = [
      {
        id: 201,
        type: "QUEST",
        content: "[QUEST_COMPLETE] Physics Review\n+40 XP",
        read: false,
        createdAt: new Date().toISOString(),
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PATCH") return { ok: true, json: async () => ({ success: true }) };
        return { ok: true, json: async () => sample };
      })
    );

    await renderSidebar();
    const bell = await screen.findByRole("button", { name: "Notifications (1 unread)" });
    await act(async () => {
      fireEvent.click(bell);
    });
    const dialog = screen.getByRole("dialog", { name: "Notifications" });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /QUEST.*Physics Review/i }));
    });
    expect(state.push).toHaveBeenCalledWith("/objectives");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notifications" })).toBeNull());
  });

  it("opens the account menu with the profile and logout", async () => {
    await renderSidebar();
    const account = screen.getByRole("button", { name: "Account: ali" });
    await act(async () => {
      fireEvent.click(account);
    });
    const menu = screen.getByRole("menu", { name: "Account" });
    expect(within(menu).getByText("E-Rank • Lv. 4")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: "View profile" }));
    });
    expect(mockOpenProfile).toHaveBeenCalledWith("ali");

    await act(async () => {
      fireEvent.click(account);
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("menu", { name: "Account" })).getByRole("menuitem", { name: "Logout" }));
    });
    expect(mockLogout).toHaveBeenCalled();
  });
});

describe("Mobile drawer", () => {
  it("shows a tab per Space and the viewed Space's pages, starting with the current Space", async () => {
    const onClose = vi.fn();
    await renderSidebar({ mobile: true, onCloseMobile: onClose });
    const tabs = screen.getByRole("tablist", { name: "Spaces" });
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Home (current)", "Workspace", "Sylf World"]);
    expect(within(tabs).getByRole("tab", { name: /Home/ })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("tabpanel")).getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");

    await act(async () => {
      fireEvent.click(within(tabs).getByRole("tab", { name: "Sylf World" }));
    });
    expect(within(tabs).getByRole("tab", { name: "Sylf World" })).toHaveAttribute("aria-selected", "true");
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Locker", "/locker"],
      ["Shop", "/inventory"],
    ]);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("link", { name: "Locker" }));
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the profile card, System Hub and logout in the drawer", async () => {
    await renderSidebar({ mobile: true });
    expect(screen.getByText("E-Rank • Lv. 4")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /view profile card/i }));
    });
    expect(mockOpenProfile).toHaveBeenCalledWith("ali");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open System Hub" }));
    });
    expect(mockOpenSettings).toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    });
    expect(mockLogout).toHaveBeenCalled();
    // The desktop switcher is not part of the drawer.
    expect(screen.queryByTestId("spaces-icon")).toBeNull();
  });
});

describe("Sylf World with the Locker and Shop off", () => {
  beforeEach(() => {
    state.world = false;
  });

  it("opens /world from the switcher, with no Soon tag, whatever was remembered", async () => {
    localStorage.setItem("sylf.web.spaces.v1:1", JSON.stringify({ world: "shop" }));
    await renderSidebar();
    await act(async () => {
      fireEvent.click(screen.getByTestId("spaces-icon"));
    });
    const bar = screen.getByRole("navigation", { name: "Spaces" });
    const world = within(bar).getByRole("link", { name: "Sylf World" });
    expect(world).toHaveAttribute("href", "/world");
    expect(world.querySelector("[data-space-soon]")).toBeNull();
  });

  it("shows exactly the World page on the rail", async () => {
    state.pathname = "/locker";
    await renderSidebar();
    expect(railLinks().map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["World", "/world"]]);
  });

  it("says Sylf World is on a computer in the drawer, without linking to it", async () => {
    await renderSidebar({ mobile: true });
    const tab = within(screen.getByRole("tablist", { name: "Spaces" })).getByRole("tab", { name: /^Sylf World/ });
    expect(tab).toHaveTextContent("On a computer");
    await act(async () => {
      fireEvent.click(tab);
    });
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).queryAllByRole("link")).toEqual([]);
    expect(panel.querySelector("[data-space-needs-computer]")).toHaveTextContent("On a computer");
    expect(within(panel).queryByText("In development")).toBeNull();
  });

  it("says the same in the phone's bottom bar, without linking to it", () => {
    render(<MobileBottomNav space="world" activeDestination={null} isAdmin={false} resources={false} onSelectSpace={vi.fn()} />);
    const nav = screen.getByTestId("mobile-bottom-nav");
    expect(within(nav).getByText("Sylf World is on a computer")).toBeInTheDocument();
    expect(within(nav).queryAllByRole("link")).toEqual([]);
  });
});

describe("Sylf World switched off", () => {
  beforeEach(() => {
    state.world = false;
    state.game = false;
  });

  it("keeps Sylf World in the switcher, tagged as in development, leading to its in-development page", async () => {
    localStorage.setItem("sylf.web.spaces.v1:1", JSON.stringify({ world: "shop" }));
    await renderSidebar();
    await act(async () => {
      fireEvent.click(screen.getByTestId("spaces-icon"));
    });
    const bar = screen.getByRole("navigation", { name: "Spaces" });
    const world = within(bar).getByRole("link", { name: "Sylf World, in development" });
    expect(world).toHaveAttribute("href", "/locker");
    expect(world.querySelector("[data-space-soon]")).toHaveTextContent("Soon");
    expect(within(bar).getByRole("link", { name: "Home" }).querySelector("[data-space-soon]")).toBeNull();
    expect(within(bar).getByRole("link", { name: "Workspace" })).toHaveAttribute("href", "/canvas");
  });

  it("shows no Locker or Shop on the rail at a World address", async () => {
    state.pathname = "/locker";
    await renderSidebar();
    expect(screen.getByRole("navigation", { name: "Sylf World pages" })).toBeInTheDocument();
    expect(within(rail()).queryAllByRole("link")).toEqual([]);
  });

  it("shows the drawer's World tab as in development, with no pages", async () => {
    await renderSidebar({ mobile: true });
    const tabs = screen.getByRole("tablist", { name: "Spaces" });
    const world = within(tabs).getByRole("tab", { name: "Sylf World, in development" });
    await act(async () => {
      fireEvent.click(world);
    });
    expect(world).toHaveAttribute("aria-selected", "true");
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).queryAllByRole("link")).toEqual([]);
    expect(within(panel).getByText("In development")).toBeInTheDocument();
    expect(within(panel).queryByText("Locker")).toBeNull();
    expect(within(panel).queryByText("Shop")).toBeNull();
  });
});
