import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { CollectionSettingsScreen } from "@/app/settings/collection/components/CollectionSettingsScreen";
import {
  characterStyles,
  ownedInventory,
  storedProfileCosmetics,
  type CollectionItem,
} from "@/lib/system-collection";

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: {
      id: 1,
      name: "Scholar",
      level: 4,
      hunterRank: "E",
      characterConfig: { outfit: "form_deadpool", pedestal: "pedestal_cyber" },
    },
  }),
}));
vi.mock("@/app/components/BackToSettings", () => ({
  default: () => <button>Back to System Hub</button>,
}));
vi.mock("@/app/components/CustomAudioContext", async () => {
  const track = {
    id: "track",
    title: "Rain study",
    originalFilename: "rain.mp3",
    mimeType: "audio/mpeg",
    sizeBytes: 1000000,
    duration: 60,
  };
  const value = {
    library: [track],
    activeTrackId: "track",
    activeEntry: track,
    duration: 60,
    subscribeToTime: () => () => {},
    getCurrentTime: () => 0,
  };
  return {
    CustomAudioContext: (await import("react")).createContext(value),
    useCustomAudio: () => value,
  };
});

const item = (
  id: number,
  quantity: number,
  equipped = false
): CollectionItem => ({
  id,
  quantity,
  isEquipped: equipped,
  acquiredAt: "2026-10-01",
  item: {
    id,
    sku: `item-${id}`,
    name: `Item ${id}`,
    description: "From the live inventory",
    category: "WEAPON",
    slot: "WEAPON",
    rarity: "RARE",
    rankRequirement: "RANK E",
  },
});
const responses: Record<string, unknown> = {
  "/api/inventory": { inventory: [item(1, 2, true), item(2, 0)], stats: {} },
  "/api/cosmetics": {
    cosmetics: [
      { category: "AVATAR", itemKey: "class_scholar" },
      { category: "THEME", itemKey: "theme_emerald" },
      { category: "FRAME", itemKey: "frame_default" },
      { category: "FRAME", itemKey: "frame_gold" },
    ],
    active: { activeFrame: "frame_gold" },
  },
  "/api/user/focus-backgrounds": {
    backgrounds: [{ id: 9, name: "My study space", layoutKey: "landscape" }],
    quota: { used: 1, max: 10 },
  },
  "/api/focus-backgrounds": {
    categories: [
      {
        name: "Official",
        layoutKey: "fantasy",
        backgrounds: [{ id: 2, name: "Sanctum" }],
      },
    ],
  },
  "/api/currency/stats": {
    currentBalance: 50,
    totalEarned: 300,
    totalSpent: 250,
    totalHpLost: 20,
  },
};
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(JSON.stringify(responses[url]), { status: 200 })
    )
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Current System collection", () => {
  it("reads current inventory quantities and equipped state without treating zero as one", async () => {
    render(<CollectionSettingsScreen />);
    const tiles = await screen.findAllByRole("button", { name: /^Item 1,/ });
    // Once in the equipped showcase, once in the gallery.
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toHaveAccessibleName(/Rare, equipped, quantity 2/);
    expect(screen.queryByRole("button", { name: /^Item 2/ })).not.toBeInTheDocument();
    fireEvent.click(tiles[1]);
    const sheet = document.querySelector("dialog") as HTMLElement;
    expect(within(sheet).getByRole("heading", { name: "Item 1" })).toBeVisible();
    expect(within(sheet).getByText("From the live inventory")).toBeVisible();
    expect(within(sheet).getByText("×2")).toBeVisible();
    // Old Shop items are kept and listed; there is no screen left to manage them on.
    expect(within(sheet).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "System library" })).not.toBeInTheDocument();
  });
  it("distinguishes saved personal images, official availability and local audio", async () => {
    render(<CollectionSettingsScreen />);
    await screen.findAllByRole("button", { name: /^Item 1,/ });
    const shelf = screen.getByRole("navigation", { name: "Collection" });
    expect(within(shelf).queryByRole("button", { name: /^Styles/ })).not.toBeInTheDocument();
    fireEvent.click(within(shelf).getByRole("button", { name: /^Backdrops/ }));
    expect(screen.getByRole("button", { name: "My study space" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Sanctum" }));
    expect(within(document.querySelector("dialog") as HTMLElement).getByText("Shared")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close Sanctum" }));
    fireEvent.click(within(shelf).getByRole("button", { name: /^Audio/ }));
    const library = within(screen.getByRole("region", { name: "My audio" }));
    for (const name of ["Rename Rain study", "Remove Rain study", "Restart track", "Loop track", "Play Rain study"])
      expect(library.getByRole("button", { name })).toBeVisible();
    expect(library.getByRole("button", { name: /import/i })).toBeVisible();
    // The library has its own search; the hub's is not offered beside it.
    expect(screen.queryByRole("button", { name: "Search collection" })).not.toBeInTheDocument();
  });
  it("surfaces failed sources without reporting them as empty owned collections", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (url: string) =>
          new Response(JSON.stringify(responses[url]), {
            status: url === "/api/inventory" ? 500 : 200,
          })
      )
    );
    render(<CollectionSettingsScreen />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Some items didn't load"));
    await screen.findByRole("heading", { name: "Items unavailable" });
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
  });
  it("excludes appearance preferences, old portraits, duplicates and baseline defaults from acquisitions", () => {
    expect(
      storedProfileCosmetics([
        { category: "CLASS", itemKey: "class_scholar" },
        { category: "AVATAR", itemKey: "class_scholar" },
        { category: "THEME", itemKey: "emerald" },
        { category: "BACKGROUND", itemKey: "void" },
        { category: "FRAME", itemKey: "none" },
        { category: "TITLE", itemKey: "title_novice" },
        { category: "NAME_COLOR", itemKey: "default" },
        { category: "FRAME", itemKey: "frame_gold" },
        { category: "FRAME", itemKey: "frame_gold" },
      ])
    ).toEqual([{ category: "FRAME", itemKey: "frame_gold" }]);
    expect(ownedInventory([item(1, 0), item(2, 3)])).toHaveLength(1);
    expect(
      characterStyles(1, "E").some(
        (style) => style.id === "none" || style.id.startsWith("class_")
      )
    ).toBe(false);
  });
});

describe("Collection links", () => {
  it("leads keepsakes to the profile editor and nothing into the old Locker", async () => {
    render(<CollectionSettingsScreen />);
    const shelf = await screen.findByRole("navigation", { name: "Collection" });
    fireEvent.click(within(shelf).getByRole("button", { name: /^Keepsakes/ }));
    expect(screen.getByRole("link", { name: /Profile/ })).toHaveAttribute("href", "/settings/profile");
    for (const name of [/^Items/, /^Audio/, /^Keepsakes/]) {
      fireEvent.click(within(shelf).getByRole("button", { name }));
      expect(document.querySelector('a[href^="/locker"]')).toBeNull();
    }
  });
});
