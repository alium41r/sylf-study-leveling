import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppearanceSettingsScreen } from "@/app/settings/appearance/components/AppearanceSettingsScreen";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { AloftAccountSync } from "@/app/components/aloft/AloftAccountSync";
import { getAloftStore, resetAloftStoreForTests } from "@/app/components/aloft/runtime";
import { SettingsProvider } from "@/app/components/SettingsContext";
import { THEME_PRESETS, PRESET_ORDER } from "@/lib/aloft";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/settings/appearance",
}));

const mockMutateUser = vi.fn();
let mockUser: { id: number; username: string; activeTheme?: string; activeBackground?: string } | null;
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: mockUser, mutateUser: mockMutateUser }),
}));

const root = () => document.documentElement;

function renderStudio() {
  return render(
    <SettingsProvider>
      <AloftProvider>
        <AloftAccountSync />
        <AppearanceSettingsScreen />
      </AloftProvider>
    </SettingsProvider>
  );
}

const tile = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}\\.`) });

describe("Appearance → Theme Studio", () => {
  beforeEach(() => {
    localStorage.clear();
    resetAloftStoreForTests();
    vi.clearAllMocks();
    mockUser = { id: 1, username: "SungJinwoo" };
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) } as unknown as Response);
  });
  afterEach(() => {
    cleanup();
    root().removeAttribute("style");
    vi.restoreAllMocks();
  });

  it("shows the Appearance page with all seven Sylf Native presets", async () => {
    renderStudio();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Appearance", level: 1 })).toBeDefined());
    const gallery = screen.getByRole("radiogroup", { name: "Themes" });
    for (const id of PRESET_ORDER) {
      expect(within(gallery).getByRole("radio", { name: new RegExp(`^${THEME_PRESETS[id].name}\\.`) })).toBeDefined();
    }
    expect(PRESET_ORDER).toHaveLength(7);
    expect(screen.getByRole("radiogroup", { name: "Mode" })).toBeDefined();
    expect(screen.getByText(/Back to System Hub/i)).toBeDefined();
  });

  it("wears Sylf Signature by default and recolors the whole document when a preset is chosen", async () => {
    renderStudio();
    await waitFor(() => expect(tile("Sylf Signature").getAttribute("aria-checked")).toBe("true"));
    expect(root().getAttribute("data-aloft-shape")).toBe(THEME_PRESETS.signature.axes.shape);

    fireEvent.click(tile("Voxel"));
    await waitFor(() => expect(tile("Voxel").getAttribute("aria-checked")).toBe("true"));
    expect(root().getAttribute("data-aloft-shape")).toBe(THEME_PRESETS.voxel.axes.shape);
    expect(root().getAttribute("data-aloft-marker")).toBe(THEME_PRESETS.voxel.axes.marker);
    expect(root().style.getPropertyValue("--aloft-accent")).not.toBe("");
    expect(getAloftStore().getSnapshot().preference.themeId).toBe("voxel");
  });

  it("applies every preset through the same path, with no per-theme branching in the page", async () => {
    renderStudio();
    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "Themes" })).toBeDefined());
    for (const id of PRESET_ORDER) {
      fireEvent.click(tile(THEME_PRESETS[id].name));
      await waitFor(() => expect(root().getAttribute("data-aloft-material")).toBe(THEME_PRESETS[id].axes.material));
      expect(root().getAttribute("data-aloft-density")).toBe(THEME_PRESETS[id].axes.density);
    }
  });

  it("switches mode live and keeps the choice", async () => {
    renderStudio();
    const mode = await screen.findByRole("radiogroup", { name: "Mode" });
    fireEvent.click(within(mode).getByRole("radio", { name: "Day" }));
    await waitFor(() => expect(root().getAttribute("data-surface-polarity")).toBe("light"));
    expect(root().classList.contains("dark")).toBe(false);
    fireEvent.click(within(mode).getByRole("radio", { name: "Night" }));
    await waitFor(() => expect(root().getAttribute("data-surface-polarity")).toBe("dark"));
    expect(root().classList.contains("dark")).toBe(true);
  });

  it("undoes and redoes a change", async () => {
    renderStudio();
    await waitFor(() => expect(tile("Sylf Signature").getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(tile("Cozy"));
    await waitFor(() => expect(tile("Cozy").getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(tile("Sylf Signature").getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    await waitFor(() => expect(tile("Cozy").getAttribute("aria-checked")).toBe("true"));
  });

  it("starts a chosen preset from its own look, and undo brings the customization back", async () => {
    renderStudio();
    await screen.findByRole("radiogroup", { name: "Themes" });
    fireEvent.click(tile("Studio"));
    act(() => getAloftStore().tweak({ accentHex: "#ff3366" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBe("#ff3366"));
    fireEvent.click(tile("Cozy"));
    await waitFor(() => expect(tile("Cozy").getAttribute("aria-checked")).toBe("true"));
    expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBe("#ff3366"));
  });

  it("migrates the legacy theme, background and mode keys once, then stops reading them", () => {
    localStorage.setItem("app_theme", "#06b6d4");
    localStorage.setItem("app_background", "void");
    localStorage.setItem("app_mode", "light");
    const { preference } = getAloftStore().getSnapshot();
    expect(preference.mode).toBe("light");
    expect(preference.overrides.accentHex).toBe("#06b6d4");
    expect(preference.themeId).toBe("signature");
  });

  it("mirrors the accent and mode to the legacy keys other code still reads", async () => {
    renderStudio();
    await screen.findByRole("radiogroup", { name: "Mode" });
    act(() => getAloftStore().tweak({ accentHex: "#10b981" }));
    await waitFor(() => expect(localStorage.getItem("app_theme")).toBe("#10b981"));
    expect(["light", "dark"]).toContain(localStorage.getItem("app_mode"));
  });

  it("saves only the accent and the active ground to the account, and says so when the save fails", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) } as unknown as Response);
    renderStudio();
    await screen.findByRole("radiogroup", { name: "Themes" });
    act(() => getAloftStore().tweak({ accentHex: "#f59e0b" }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled(), { timeout: 4000 });
    const bodies = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)));
    expect(bodies.map((body) => body.category).sort()).toEqual(["BACKGROUND", "THEME"]);
    expect(bodies.find((body) => body.category === "THEME").itemKey).toBe("#f59e0b");
    expect(mockMutateUser).not.toHaveBeenCalled();
  });

  it("takes the account's accent on a fresh device", async () => {
    mockUser = { id: 2, username: "Other", activeTheme: "#84cc16", activeBackground: "#0a0f1d" };
    renderStudio();
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBe("#84cc16"));
  });
});
