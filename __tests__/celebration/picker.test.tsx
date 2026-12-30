import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCelebrationStyle, setCelebrationStyle } from "@/app/components/celebration/preference";
import { LevelUpProvider, useLevelUp } from "@/app/components/LevelUpProvider";
import { setSuperSimple } from "@/app/components/super-simple/SuperSimple";
import { CelebrationCard } from "@/app/settings/appearance/components/CelebrationCard";
import { CELEBRATION_STORAGE_KEY } from "@/lib/celebration/styles";
import { clearClientCache, seedClientCache } from "@/lib/client-data-cache";
import { getNextRank } from "@/lib/game-engine";

const LEVEL = 26;
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 1, level: 26 }, isLoading: false }) }));

const reported = vi.fn();
function Reported() {
  const { lastLevelUp } = useLevelUp();
  useEffect(() => reported(lastLevelUp), [lastLevelUp]);
  return null;
}
const open = () => render(<LevelUpProvider><CelebrationCard /><Reported /></LevelUpProvider>);
const choice = (name: RegExp) => within(screen.getByRole("radiogroup", { name: "Level-up animation" })).getByRole("radio", { name });

beforeEach(() => {
  window.localStorage.clear();
  act(() => { setSuperSimple(false); setCelebrationStyle("starfall"); });
  reported.mockClear();
  // Skybreak is sold in the Market; most of these tests are someone who has it.
  clearClientCache();
  seedClientCache("/api/world/goods", { owned: ["unlock:skybreak"] });
});
afterEach(() => {
  cleanup();
  act(() => setSuperSimple(false));
});

describe("the celebration picker", () => {
  it("lets anyone look at Skybreak, and only its owner choose it", () => {
    clearClientCache();
    open();
    fireEvent.click(choice(/^Skybreak/));
    expect(getCelebrationStyle()).toBe("starfall");
    expect(screen.getByRole("link", { name: "See Skybreak in the Market" })).toBeDefined();
  });

  it("saves the chosen style on this device", () => {
    open();
    expect(choice(/^Starfall/).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(choice(/^Skybreak/));
    expect(choice(/^Skybreak/).getAttribute("aria-checked")).toBe("true");
    expect(getCelebrationStyle()).toBe("skybreak");
    expect(window.localStorage.getItem(CELEBRATION_STORAGE_KEY)).toBe("skybreak");
  });

  it("follows a choice made in another tab", () => {
    open();
    act(() => {
      window.localStorage.setItem(CELEBRATION_STORAGE_KEY, "skybreak");
      window.dispatchEvent(new StorageEvent("storage", { key: CELEBRATION_STORAGE_KEY, newValue: "skybreak" }));
    });
    expect(choice(/^Skybreak/).getAttribute("aria-checked")).toBe("true");
  });

  it("previews the next level and the next rank without reporting a level-up", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Play level up" }));
    expect((await screen.findByRole("dialog")).getAttribute("aria-label")).toContain(String(LEVEL + 1));
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Play rank up" }));
    const next = getNextRank(LEVEL)!;
    await vi.waitFor(() => expect(screen.getByRole("dialog").getAttribute("aria-label")).toContain(String(next.level)));
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toContain(next.display);
    // The dashboard companion reacts to this, so a preview must leave it alone.
    expect(reported.mock.calls).toEqual([[null]]);
  });

  it("is not offered in Super Simple, where nothing plays", () => {
    act(() => setSuperSimple(true));
    open();
    expect(screen.queryByRole("radiogroup", { name: "Level-up animation" })).toBeNull();
  });
});
