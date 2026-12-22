// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCE, DEFAULT_PRESET_ID, createAppearanceStore, fromWebAccount, normalizePreference, resolveAxes } from "@/lib/aloft";

describe("the retired Signature theme", () => {
  it("quietly becomes the default, wherever it was stored", () => {
    const preference = normalizePreference({ themeId: "signature", saved: [{ id: "mine", name: "Mine", baseId: "signature", axes: {} }] });
    expect(preference.themeId).toBe(DEFAULT_PRESET_ID);
    expect(preference.saved[0].baseId).toBe(DEFAULT_PRESET_ID);
    const store = createAppearanceStore({ getItem: () => JSON.stringify({ themeId: "signature" }), setItem: () => undefined });
    expect(store.getSnapshot().preference.themeId).toBe(DEFAULT_PRESET_ID);
  });

  it("leaves none of its colours behind, but keeps the ones that were chosen", () => {
    const preference = normalizePreference({ themeId: "signature", overrides: { accentHex: "#6E5BE6", groundDay: "#f3f2f8", groundNight: "#101010" } });
    expect(preference.overrides).toEqual({ groundNight: "#101010" });
    expect(resolveAxes(preference).accentHex).toBe(resolveAxes(DEFAULT_PREFERENCE).accentHex);
  });

  it.each(["#f3f2f8", "#100E17"])("imports nothing from an account synced on it (ground %s)", (activeBackground) => {
    expect(fromWebAccount({ activeTheme: "#6e5be6", activeBackground }).overrides).toEqual({});
  });
});
