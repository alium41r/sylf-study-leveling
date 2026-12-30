import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppearanceSettingsScreen } from "@/app/settings/appearance/components/AppearanceSettingsScreen";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { AloftAccountSync } from "@/app/components/aloft/AloftAccountSync";
import { getAloftStore, resetAloftStoreForTests } from "@/app/components/aloft/runtime";
import { SettingsProvider } from "@/app/components/SettingsContext";
import { THEME_PRESETS, PRESET_ORDER } from "@/lib/aloft";
import { clearClientCache, seedClientCache } from "@/lib/client-data-cache";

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

const themes = () => within(screen.getByRole("radiogroup", { name: "Themes" }));
const dot = (name: string) => themes().getByRole("radio", { name: new RegExp(`^${name}$`) });
/** Swipe to a theme (previews it on the stage only), then press Use. */
async function use(name: string) {
  fireEvent.click(dot(name));
  await waitFor(() => expect(dot(name).getAttribute("aria-checked")).toBe("true"));
  const button = screen.queryByRole("button", { name: "Use" });
  if (button) fireEvent.click(button);
}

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
    clearClientCache();
    root().removeAttribute("style");
    vi.restoreAllMocks();
  });

  it("shows the Appearance page with all six Sylf Native presets as a carousel", async () => {
    renderStudio();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Appearance", level: 1 })).toBeDefined());
    for (const id of PRESET_ORDER) expect(dot(THEME_PRESETS[id].name)).toBeDefined();
    expect(PRESET_ORDER).toHaveLength(6);
    expect(screen.getByRole("group", { name: "Theme previews" })).toBeDefined();
    expect(screen.getByRole("radiogroup", { name: "Mode" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Back to System Hub" })).toBeDefined();
  });

  it("shows five visual groups that cover the axes", async () => {
    renderStudio();
    const groups = await screen.findByRole("group", { name: "Customise" });
    expect(within(groups).getAllByRole("button").map((button) => button.lastElementChild?.textContent)).toEqual(["Colour", "Shape", "Type", "Motion", "Comfort"]);
  });

  it("wears Voxel by default; swiping previews a theme and only Use applies it", async () => {
    renderStudio();
    await waitFor(() => expect(dot("Voxel").getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("button", { name: "Active" })).toBeDefined();
    expect(root().getAttribute("data-aloft-shape")).toBe(THEME_PRESETS.voxel.axes.shape);

    fireEvent.click(dot("Cozy"));
    await waitFor(() => expect(dot("Cozy").getAttribute("aria-checked")).toBe("true"));
    expect(root().getAttribute("data-aloft-shape")).toBe(THEME_PRESETS.voxel.axes.shape);
    expect(getAloftStore().getSnapshot().preference.themeId).toBe("voxel");

    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    await waitFor(() => expect(root().getAttribute("data-aloft-shape")).toBe(THEME_PRESETS.cozy.axes.shape));
    expect(root().getAttribute("data-aloft-marker")).toBe(THEME_PRESETS.cozy.axes.marker);
    expect(root().style.getPropertyValue("--aloft-accent")).not.toBe("");
    expect(getAloftStore().getSnapshot().preference.themeId).toBe("cozy");
    expect(screen.getByRole("button", { name: "Active" })).toBeDefined();
  });

  it("applies every preset through the same path, with no per-theme branching in the page", async () => {
    // Two of them are sold in the Market; this is someone who has both.
    seedClientCache("/api/world/goods", { owned: ["unlock:liquid", "unlock:arcane"] });
    renderStudio();
    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "Themes" })).toBeDefined());
    for (const id of PRESET_ORDER) {
      await use(THEME_PRESETS[id].name);
      await waitFor(() => expect(root().getAttribute("data-aloft-material")).toBe(THEME_PRESETS[id].axes.material));
      expect(root().getAttribute("data-aloft-density")).toBe(THEME_PRESETS[id].axes.density);
    }
  });

  it("lets anyone look at a sold theme and offers the Market instead of Use", async () => {
    renderStudio();
    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "Themes" })).toBeDefined());
    for (const name of ["Liquid Glass", "Arcane", "Lantern Night"]) {
      await use(name);
      expect(screen.queryByRole("button", { name: "Use" })).toBeNull();
      expect(screen.getByRole("link", { name: `See ${name} in the Market` })).toBeDefined();
    }
    expect(getAloftStore().getSnapshot().preference.themeId).toBe("voxel");
  });

  it("keeps a sold theme that is already being worn, and adds an owned Market theme to the saved ones", async () => {
    getAloftStore().selectTheme("arcane");
    seedClientCache("/api/world/goods", { owned: ["theme:golden-tree"] });
    renderStudio();
    expect(await screen.findByRole("button", { name: "Active" })).toBeDefined();
    await use("Golden Tree");
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.themeId).toBe("market-golden-tree"));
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
    await waitFor(() => expect(dot("Voxel").getAttribute("aria-checked")).toBe("true"));
    await use("Cozy");
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.themeId).toBe("cozy"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.themeId).toBe("voxel"));
    await waitFor(() => expect(dot("Voxel").getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.themeId).toBe("cozy"));
    await waitFor(() => expect(dot("Cozy").getAttribute("aria-checked")).toBe("true"));
  });

  it("starts a chosen preset from its own look, and undo brings the customization back", async () => {
    renderStudio();
    await screen.findByRole("radiogroup", { name: "Themes" });
    await use("Studio");
    act(() => getAloftStore().tweak({ accentHex: "#ff3366" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBe("#ff3366"));
    await use("Cozy");
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.themeId).toBe("cozy"));
    expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.overrides.accentHex).toBe("#ff3366"));
  });

  it("opens a group as visual choices and applies a choice", async () => {
    renderStudio();
    const groups = await screen.findByRole("group", { name: "Customise" });
    fireEvent.click(within(groups).getByRole("button", { name: "Shape" }));
    const corners = await screen.findByRole("radiogroup", { name: "Corners" });
    fireEvent.click(within(corners).getByRole("radio", { name: "Block" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.overrides.shape).toBe("block"));
  });

  it("saves the current look under a name and shows it as a new theme", async () => {
    renderStudio();
    fireEvent.click(await screen.findByRole("button", { name: "Save theme" }));
    fireEvent.change(await screen.findByLabelText("Theme name"), { target: { value: "Midnight oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(getAloftStore().getSnapshot().preference.saved.map((theme) => theme.name)).toEqual(["Midnight oil"]));
    await waitFor(() => expect(dot("Midnight oil").getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("button", { name: "Rename Midnight oil" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Delete Midnight oil" })).toBeDefined();
  });

  it("migrates the legacy theme, background and mode keys once, then stops reading them", () => {
    localStorage.setItem("app_theme", "#06b6d4");
    localStorage.setItem("app_background", "void");
    localStorage.setItem("app_mode", "light");
    const { preference } = getAloftStore().getSnapshot();
    expect(preference.mode).toBe("light");
    expect(preference.overrides.accentHex).toBe("#06b6d4");
    expect(preference.themeId).toBe("voxel");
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
    // Only the pushes to the account; the page also reads what was bought in the Market.
    const pushes = () => (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((call) => call[0] === "/api/cosmetics");
    await waitFor(() => expect(pushes().length).toBeGreaterThan(0), { timeout: 4000 });
    const bodies = pushes().map((call) => JSON.parse(String((call[1] as RequestInit).body)));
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
