/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { NavigationProvider } from "@/mobile/src/adapters/navigation/NavigationContext";
import { MobileRouteOutlet } from "@/mobile/src/components/MobileRouteOutlet";
import {
  resetMockShopState,
  setupMockApiInterception,
  isMockApiInterceptionActive,
  resetMockApiInterception,
} from "@/mobile/src/adapters/api/mock-api";

// Use mobile navigation adapter for next/navigation
vi.mock("next/navigation", async () => import("@/mobile/src/adapters/navigation/next-navigation"));

// Mock AuthProvider so screens render without full Next.js auth backend
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: {
      id: 1,
      name: "Sung Jin-Woo",
      email: "scholar@sylf.app",
      hunterRank: "S",
      sylph: 1250,
      characterConfig: {
        skinColor: "fair",
        hairStyle: "messy",
        hairColor: "black",
        eyeColor: "blue",
        expression: "calm",
        outfit: "uniform",
        outfitColor: "dark",
        aura: "aura_monarch",
        pedestal: "pedestal_obsidian",
        pedestalKey: "pedestal_obsidian",
        gender: "male",
      },
    },
    isLoading: false,
    mutateUser: vi.fn(),
  }),
}));

describe("Phase 1D-F: Inventory mock API", () => {
  beforeEach(() => {
    window.location.hash = "";
    resetMockShopState();
    resetMockApiInterception();
  });

  afterEach(() => {
    resetMockApiInterception();
    vi.restoreAllMocks();
  });

  it("serves mock /api/inventory with user inventory and hunter stats", async () => {
    const originalFetch = window.fetch;
    setupMockApiInterception(true);

    try {
      const res = await fetch("/api/inventory");
      expect(res.ok).toBe(true);
      const data = await res.json();

      expect(data.inventory).toBeDefined();
      expect(data.inventory.length).toBe(2);
      expect(data.inventory[0].item.sku).toBe("pedestal-cyber-matrix");
      expect(data.stats).toBeDefined();
    } finally {
      window.fetch = originalFetch;
    }
  });

  it("fails closed when VITE_ENABLE_MOCK_API is not 'true'", () => {
    const originalFetch = window.fetch;
    const dummyFetch = vi.fn();
    window.fetch = dummyFetch as unknown as typeof fetch;

    setupMockApiInterception(false);
    expect(isMockApiInterceptionActive()).toBe(false);
    // Fetch should NOT be replaced by mock handler
    expect(window.fetch).toBe(dummyFetch);

    window.fetch = originalFetch;
  });
});

describe("Mobile old Shop and Locker addresses", () => {
  beforeEach(() => {
    window.location.hash = "";
  });

  it.each(["/locker", "/shop", "/inventory", "/shop/item/1", "/locker/identity"])("shows the computer notice at %s", async (path) => {
    window.location.hash = `#${path}`;
    render(
      <NavigationProvider initialPath={path}>
        <MobileRouteOutlet />
      </NavigationProvider>
    );
    expect(await screen.findByRole("heading", { name: "Sylf World", level: 1 })).toBeDefined();
    expect(screen.getByText("On a computer")).toBeDefined();
    expect(screen.queryByText(/Sub-Route/)).toBeNull();
  });
});

describe("Mobile /world", () => {
  it("shows a plain notice instead of the 3D page", async () => {
    window.location.hash = "#/world";
    render(
      <NavigationProvider initialPath="/world">
        <MobileRouteOutlet />
      </NavigationProvider>
    );
    expect(await screen.findByRole("heading", { name: "Sylf World", level: 1 })).toBeDefined();
    expect(screen.getByText("On a computer")).toBeDefined();
  });
});
