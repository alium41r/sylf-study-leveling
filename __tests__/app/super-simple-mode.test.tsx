import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setSuperSimple } from "@/app/components/super-simple/SuperSimple";
import { SUPER_SIMPLE_STORAGE_KEY } from "@/lib/super-simple";
import { SettingsProvider, useSettings } from "@/app/components/SettingsContext";
import SettingsPanel from "@/app/components/SettingsPanel";
import MobileBottomNav from "@/app/components/MobileBottomNav";
import { SuperSimpleCard } from "@/app/settings/appearance/components/SuperSimpleCard";
import { ThemeStudio } from "@/app/settings/appearance/components/ThemeStudio";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { ChatInputBar } from "@/app/social/components/ChatInputBar";

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: 1, name: "Scholar", isAdmin: false, resourceRequests: 0 }, logout: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/dashboard",
}));

vi.mock("@/lib/client-prefetch", () => ({ prefetchRouteData: vi.fn() }));

beforeEach(() => {
  window.localStorage.clear();
  act(() => setSuperSimple(false));
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 200 }))));
});

afterEach(() => {
  act(() => setSuperSimple(false));
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

function on(value: boolean) {
  act(() => setSuperSimple(value));
}

describe("SuperSimpleCard", () => {
  it("toggles the mode, storage and the html attribute", () => {
    render(<SuperSimpleCard />);
    const toggle = screen.getByRole("switch", { name: "Super Simple" });
    expect(document.documentElement.getAttribute("data-simple")).toBeNull();

    fireEvent.click(toggle);
    expect(window.localStorage.getItem(SUPER_SIMPLE_STORAGE_KEY)).toBe("1");
    expect(document.documentElement.getAttribute("data-simple")).toBe("on");

    fireEvent.click(screen.getByRole("switch", { name: "Super Simple" }));
    expect(window.localStorage.getItem(SUPER_SIMPLE_STORAGE_KEY)).toBe("0");
    expect(document.documentElement.hasAttribute("data-simple")).toBe(false);
  });
});

function Opener() {
  const { openSettings } = useSettings();
  return <button onClick={openSettings}>open-hub</button>;
}

function renderHub() {
  render(
    <SettingsProvider>
      <Opener />
      <SettingsPanel />
    </SettingsProvider>,
  );
  act(() => {
    screen.getByText("open-hub").click();
  });
}

describe("SettingsPanel (System Hub)", () => {
  it("shows the normal tiles when off", () => {
    renderHub();
    expect(screen.getByText("Stats")).toBeTruthy();
    expect(screen.getByText("Rankings")).toBeTruthy();
    expect(screen.getByText("Collection")).toBeTruthy();
    expect(screen.getByText("Appearance")).toBeTruthy();
  });

  it("keeps only Appearance, Account, Alerts and Logout when on", () => {
    on(true);
    renderHub();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Appearance")).toBeTruthy();
    expect(within(dialog).getByText("Account")).toBeTruthy();
    expect(within(dialog).getByText("Alerts")).toBeTruthy();
    expect(within(dialog).getByText(/log ?out/i)).toBeTruthy();
    for (const hidden of ["Stats", "Rankings", "Collection"]) {
      expect(within(dialog).queryByText(hidden)).toBeNull();
    }
    expect(within(dialog).getAllByRole("button").filter((b) => b.textContent && !/close/i.test(b.getAttribute("aria-label") ?? "")).length).toBeLessThanOrEqual(6);
  });
});

describe("MobileBottomNav", () => {
  const props = { activeDestination: null, isAdmin: false, resources: true, onSelectSpace: vi.fn() };
  const destinations = () =>
    Array.from(document.querySelectorAll("[data-destination]")).map((el) => el.getAttribute("data-destination"));

  const SIMPLE_TABS = { home: ["today", "objectives", "timer", "social"], workspace: ["notes", "sylvie"] } as const;

  it("shows only the simple destinations of the current Space when on", () => {
    on(true);
    for (const space of ["home", "workspace"] as const) {
      const { unmount } = render(
        <SettingsProvider>
          <MobileBottomNav space={space} {...props} />
        </SettingsProvider>,
      );
      expect(screen.getByRole("navigation", { name: /navigation/i })).toBeTruthy();
      expect(destinations()).toEqual([...SIMPLE_TABS[space]]);
      unmount();
    }
  });

  it("shows the per-Space tabs when off", () => {
    const home = render(
      <SettingsProvider>
        <MobileBottomNav space="home" {...props} />
      </SettingsProvider>,
    );
    const homeTabs = destinations();
    expect(screen.getByRole("navigation", { name: /home navigation/i })).toBeTruthy();
    home.unmount();
    render(
      <SettingsProvider>
        <MobileBottomNav space="workspace" {...props} />
      </SettingsProvider>,
    );
    const workspaceTabs = destinations();
    expect(homeTabs).not.toEqual(workspaceTabs);
    expect(homeTabs).toContain("calendar");
  });

  it("swaps to the simple tabs when the mode turns on after mount (as it does after hydration)", async () => {
    render(
      <SettingsProvider>
        <MobileBottomNav space="home" {...props} />
      </SettingsProvider>,
    );
    expect(destinations()).toContain("calendar");
    act(() => setSuperSimple(true));
    // Behaviour guard only: jsdom finishes exit animations at once, so the real-browser case (Space tabs stranded behind
    // a pending "wait" exit after hydration) is covered by keying AnimatePresence in MobileBottomNav, checked in a browser.
    await vi.waitFor(() => expect(destinations()).toEqual(["today", "objectives", "timer", "social"]));
  });
});

describe("ThemeStudio", () => {
  const renderStudio = () =>
    render(
      <AloftProvider>
        <ThemeStudio />
      </AloftProvider>,
    );

  it("shows the five groups and Save theme when off", () => {
    renderStudio();
    expect(screen.getByLabelText("Customise")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save theme" })).toBeTruthy();
  });

  it("hides the groups and Save theme when on, keeping the presets and Mode", () => {
    on(true);
    renderStudio();
    expect(screen.queryByLabelText("Customise")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save theme" })).toBeNull();
    expect(screen.getByLabelText("Mode")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Themes" })).toBeTruthy();
  });
});

describe("ChatInputBar", () => {
  const renderBar = () => render(<ChatInputBar onSendMessage={vi.fn(async () => {})} isSending={false} />);

  it("marks emoji and quick insert as hidden-in-simple (CSS contract) and keeps Send", () => {
    renderBar();
    // Off: the buttons exist and nothing is hiding them.
    expect(document.documentElement.hasAttribute("data-simple")).toBe(false);
    expect(screen.getByRole("button", { name: "Add emoji" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Quick insert" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send message" })).toBeTruthy();
  });

  it("flags them data-simple-hide while on, and the stylesheet removes that attribute's elements", () => {
    on(true);
    renderBar();
    expect(document.documentElement.getAttribute("data-simple")).toBe("on");
    // jsdom loads no stylesheet, so assert the hook the stylesheet acts on.
    const emoji = screen.getByRole("button", { name: "Add emoji", hidden: true });
    const insert = screen.getByRole("button", { name: "Quick insert", hidden: true });
    expect(emoji.hasAttribute("data-simple-hide")).toBe(true);
    expect(insert.hasAttribute("data-simple-hide")).toBe(true);
    expect(screen.getByRole("button", { name: "Send message" }).hasAttribute("data-simple-hide")).toBe(false);
    expect(screen.getByPlaceholderText("Message")).toBeTruthy();
    const css = readFileSync(join(process.cwd(), "app/super-simple.css"), "utf8");
    expect(css).toMatch(/\[data-simple-hide\]/);
  });
});
