import { describe, expect, it } from "vitest";
import { WORLD_ENABLED, WORLD_ROUTE_PREFIXES, hidesWorldLink, isWorldPath } from "@/lib/sylf-world";

describe("Sylf World switch", () => {
  it("is off on the website until Sylf World is finished", () => {
    expect(WORLD_ENABLED).toBe(false);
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
