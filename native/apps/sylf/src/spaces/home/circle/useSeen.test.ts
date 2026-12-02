import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("../../../shell/context", () => ({
  useHomeNavigation: () => ({ subscribe: () => () => undefined, destination: () => "today" }),
  useSpaces: () => ({ state: { activeSpace: "home" } }),
}));

import { isDestinationSeen } from "./useSeen";

describe("isDestinationSeen", () => {
  it("returns true only when activeSpace is 'home', destination matches, and app is foregrounded", () => {
    expect(isDestinationSeen("home", "today", "today", true)).toBe(true);
    expect(isDestinationSeen("home", "circle", "circle", true)).toBe(true);
    expect(isDestinationSeen("home", "plan", "plan", true)).toBe(true);
  });

  it("returns false when another Space is active (Workspace or World)", () => {
    expect(isDestinationSeen("workspace", "today", "today", true)).toBe(false);
    expect(isDestinationSeen("world", "today", "today", true)).toBe(false);
    expect(isDestinationSeen("workspace", "circle", "circle", true)).toBe(false);
    expect(isDestinationSeen("world", "plan", "plan", true)).toBe(false);
  });

  it("returns false when a different Home destination is active or the app is backgrounded", () => {
    expect(isDestinationSeen("home", "plan", "today", true)).toBe(false);
    expect(isDestinationSeen("home", "today", "today", false)).toBe(false);
  });
});
