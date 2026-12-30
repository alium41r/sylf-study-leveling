import { describe, expect, it } from "vitest";
import { WORLD_GAME_ENABLED, WORLD_ROUTE_PREFIXES, isWorldGamePath, isWorldPath } from "@/lib/sylf-world";

describe("Sylf World", () => {
  it("is on", () => {
    expect(WORLD_GAME_ENABLED).toBe(true);
  });

  it("knows /world", () => {
    for (const path of ["/world", "/world/x"]) expect([path, isWorldGamePath(path)]).toEqual([path, true]);
    for (const path of ["/worlds", "/locker", "/", null, undefined]) expect([path, isWorldGamePath(path)]).toEqual([path, false]);
  });

  it("knows the old Shop and Locker addresses, with queries, hashes and sub-paths", () => {
    expect(WORLD_ROUTE_PREFIXES).toEqual(["/locker", "/shop", "/inventory"]);
    for (const href of ["/locker", "/locker?tab=acoustics", "/locker/", "/shop", "/shop/x", "/inventory", "/inventory#top"]) {
      expect([href, isWorldPath(href)]).toEqual([href, true]);
    }
    for (const href of ["/", "/world", "/dashboard", "/lockers", "/shopping", "/settings/collection", null, undefined, ""]) {
      expect([href, isWorldPath(href)]).toEqual([href, false]);
    }
  });
});
