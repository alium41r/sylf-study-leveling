import { describe, expect, it } from "vitest";
import { WORLD_ENABLED, WORLD_GAME_ENABLED, WORLD_ROUTE_PREFIXES, hidesWorldLink, isWorldGamePath, isWorldPath } from "@/lib/sylf-world";

describe("Sylf World switch", () => {
  it("is off on the website until Sylf World is finished", () => {
    expect(WORLD_ENABLED).toBe(false);
  });

  it("opens /world on its own switch, apart from the Locker and Shop pages", () => {
    expect(WORLD_GAME_ENABLED).toBe(true);
    expect(isWorldPath("/world")).toBe(false);
    expect(hidesWorldLink("/world")).toBe(false);
    for (const path of ["/world", "/world/x"]) expect([path, isWorldGamePath(path)]).toEqual([path, true]);
    for (const path of ["/worlds", "/locker", "/", null, undefined]) expect([path, isWorldGamePath(path)]).toEqual([path, false]);
  });

  it("knows every Sylf World page, with queries, hashes and sub-paths", () => {
    expect(WORLD_ROUTE_PREFIXES).toEqual(["/locker", "/shop", "/inventory"]);
    for (const href of ["/locker", "/locker?tab=acoustics", "/locker?tab=identity&view=pixel-studio", "/locker/", "/shop", "/shop/x", "/inventory", "/inventory#top"]) {
      expect([href, isWorldPath(href)]).toEqual([href, true]);
    }
    for (const href of ["/", "/dashboard", "/lockers", "/shopping", "/settings/collection", "/settings/focus-backgrounds", "/profile/ali", null, undefined, ""]) {
      expect([href, isWorldPath(href)]).toEqual([href, false]);
    }
  });

  it("hides only links into Sylf World, and only while it is switched off", () => {
    expect(hidesWorldLink("/locker?tab=acoustics")).toBe(true);
    expect(hidesWorldLink("/locker?tab=acoustics", false)).toBe(true);
    expect(hidesWorldLink("/locker?tab=acoustics", true)).toBe(false);
    expect(hidesWorldLink("/settings/stats", false)).toBe(false);
    expect(hidesWorldLink("/settings/stats", true)).toBe(false);
  });
});
