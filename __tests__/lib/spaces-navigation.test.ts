import { describe, expect, it } from "vitest";
import {
  SPACE_DESTINATIONS,
  SPACE_ORDER,
  destinationForPath,
  destinationsFor,
  fitSwitcher,
  hrefForSpace,
  indexForKey,
  parseSpacesMemory,
  rememberPath,
  showsSpacesNavigation,
  spaceForPath,
  spaceNeedsComputer,
  spaceForShortcut,
  spacesMemoryKey,
  transitionDirection,
} from "@/lib/spaces-navigation";

describe("spaces navigation catalog", () => {
  it("puts every navigable web page in the right Space", () => {
    const expected: Record<string, string> = {
      "/dashboard": "home",
      "/home": "home",
      "/goals": "home",
      "/quests": "home",
      "/calendar": "home",
      "/timer": "home",
      "/social": "home",
      "/social/chat/abc": "home",
      "/planner": "home",
      "/planner/plan_123": "home",
      "/profile/kai": "home",
      "/focus": "home",
      "/canvas": "workspace",
      "/canvas/x": "workspace",
      "/notes": "workspace",
      "/system": "workspace",
      "/resources": "workspace",
      "/world": "world",
      "/locker": "world",
      "/shop": "world",
      "/inventory": "world",
    };
    for (const [path, space] of Object.entries(expected)) expect([path, spaceForPath(path)]).toEqual([path, space]);
  });

  it("falls back to Home for unknown or empty paths, and ignores query strings and trailing slashes", () => {
    expect(spaceForPath(null)).toBe("home");
    expect(spaceForPath("/dev/pixel-display")).toBe("home");
    expect(spaceForPath("/notes/?doc=1")).toBe("workspace");
    expect(spaceForPath("/locker/")).toBe("world");
    // A prefix only matches whole segments.
    expect(spaceForPath("/notesy")).toBe("home");
    expect(destinationForPath("/shopping")).toBeNull();
  });

  it("matches rail destinations, including aliases", () => {
    expect(destinationForPath("/quests")?.id).toBe("objectives");
    expect(destinationForPath("/shop")?.id).toBe("market");
    expect(destinationForPath("/inventory")?.id).toBe("market");
    expect(destinationForPath("/social/chat/1")?.id).toBe("social");
    // Studio left the Workspace rail for the System Hub's admin area; its old addresses redirect to /settings/studio.
    for (const path of ["/studio", "/studio/backgrounds", "/admin/background-studio", "/settings/studio"]) {
      expect([path, destinationForPath(path)]).toEqual([path, null]);
      expect([path, spaceForPath(path)]).toEqual([path, "home"]);
    }
    expect(destinationForPath("/planner")).toBeNull();
    expect(destinationForPath("/profile/kai")).toBeNull();
  });

  it("keeps every destination inside its own Space and gives each a unique id", () => {
    const ids = new Set<string>();
    for (const space of SPACE_ORDER) {
      for (const destination of SPACE_DESTINATIONS[space]) {
        expect(destination.space).toBe(space);
        // Market and Locker are places inside /world, so their path is World's.
        expect(destinationForPath(destination.href)?.id).toBe(destination.href.startsWith("/world") ? "explore" : destination.id);
        expect(spaceForPath(destination.href)).toBe(space);
        expect(ids.has(destination.id)).toBe(false);
        ids.add(destination.id);
      }
    }
  });

  it("keeps Studio off the rail for everyone, administrators included", () => {
    expect(destinationsFor("workspace").map((d) => d.id)).toEqual(["canvas", "notes", "sylvie"]);
    expect(destinationsFor("workspace", { resources: true }).map((d) => d.id)).toEqual(["canvas", "notes", "sylvie", "resources"]);
    expect(destinationsFor("workspace", { isAdmin: true, resources: true }).map((d) => d.id)).toEqual(["canvas", "notes", "sylvie", "resources"]);
    expect(destinationsFor("home").map((d) => d.id)).toEqual(["today", "objectives", "calendar", "timer", "social"]);
  });

  it("lists World, Market and Locker in Sylf World, the last two opening /world at that place", () => {
    expect(destinationsFor("world").map((d) => [d.label, d.href])).toEqual([
      ["World", "/world"],
      ["Market", "/world?open=market"],
      ["Locker", "/world?open=locker"],
    ]);
    expect(destinationForPath("/world")?.id).toBe("explore");
    expect(spaceForPath("/locker")).toBe("world");
    expect(spaceForPath("/inventory")).toBe("world");
    expect(spaceNeedsComputer("world")).toBe(true);
    expect(spaceNeedsComputer("home")).toBe(false);
    expect(spaceNeedsComputer("workspace")).toBe(false);
    expect(hrefForSpace("world", {})).toBe("/world");
    expect(hrefForSpace("world", { world: "market" })).toBe("/world?open=market");
  });

  it("hides the navigation on the same routes the previous sidebar did", () => {
    for (const path of ["/", "/login", "/register", "/focus", "/onboarding", "/companion-prototype", "/settings", "/settings/appearance", "/focus-party/1", "/world"]) {
      expect([path, showsSpacesNavigation(path)]).toEqual([path, false]);
    }
    for (const path of ["/dashboard", "/notes", "/locker", "/focus/abc", "/social/chat/1"]) {
      expect([path, showsSpacesNavigation(path)]).toEqual([path, true]);
    }
    expect(showsSpacesNavigation(null)).toBe(false);
  });
});

describe("switcher behaviour", () => {
  it("moves in the direction a Space sits in the bar", () => {
    expect(transitionDirection("home", "workspace")).toBe(1);
    expect(transitionDirection("world", "home")).toBe(-1);
    expect(transitionDirection("workspace", "workspace")).toBe(0);
  });

  it("wraps arrow keys and jumps with Home and End", () => {
    expect(indexForKey("ArrowRight", 2, 3)).toBe(0);
    expect(indexForKey("ArrowLeft", 0, 3)).toBe(2);
    expect(indexForKey("ArrowDown", 1, 5, "vertical")).toBe(2);
    expect(indexForKey("ArrowUp", 0, 5, "vertical")).toBe(4);
    expect(indexForKey("ArrowDown", 0, 3)).toBeNull();
    expect(indexForKey("Home", 2, 3)).toBe(0);
    expect(indexForKey("End", 0, 3)).toBe(2);
    expect(indexForKey("Enter", 0, 3)).toBeNull();
    expect(indexForKey("ArrowRight", -1, 3)).toBe(1);
    expect(indexForKey("ArrowRight", 0, 0)).toBeNull();
  });

  it("maps Alt + 1, 2, 3 to the Spaces and nothing else", () => {
    const key = (code: string, mods: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) => ({
      altKey: true,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      code,
      ...mods,
    });
    expect(spaceForShortcut(key("Digit1"))).toBe("home");
    expect(spaceForShortcut(key("Digit2"))).toBe("workspace");
    expect(spaceForShortcut(key("Digit3"))).toBe("world");
    expect(spaceForShortcut(key("Digit4"))).toBeNull();
    expect(spaceForShortcut(key("KeyB"))).toBeNull();
    expect(spaceForShortcut(key("Digit1", { altKey: false }))).toBeNull();
    expect(spaceForShortcut(key("Digit1", { metaKey: true }))).toBeNull();
    expect(spaceForShortcut(key("Digit1", { ctrlKey: true }))).toBeNull();
    expect(spaceForShortcut(key("Digit1", { shiftKey: true }))).toBeNull();
  });

  it("drops labels before the bar would leave the window", () => {
    expect(fitSwitcher({ labelled: 400, iconOnly: 180, room: 500 })).toEqual({ width: 400, labelled: true });
    expect(fitSwitcher({ labelled: 400, iconOnly: 180, room: 300 })).toEqual({ width: 180, labelled: false });
    expect(fitSwitcher({ labelled: 400, iconOnly: 180, room: 150 })).toEqual({ width: 150, labelled: false });
  });
});

describe("restoration", () => {
  it("keys memory by account", () => {
    expect(spacesMemoryKey(7)).toBe("sylf.web.spaces.v1:7");
    expect(spacesMemoryKey(undefined)).toBe("sylf.web.spaces.v1");
  });

  it("parses defensively", () => {
    expect(parseSpacesMemory(null)).toEqual({});
    expect(parseSpacesMemory("not json")).toEqual({});
    expect(parseSpacesMemory("[1,2]")).toEqual({});
    expect(parseSpacesMemory(JSON.stringify({ home: "calendar", workspace: "locker", world: 4, extra: "x" }))).toEqual({ home: "calendar" });
  });

  it("remembers the destination of a path and returns the same object when nothing changes", () => {
    const first = rememberPath({}, "/social/chat/12");
    expect(first).toEqual({ home: "social" });
    expect(rememberPath(first, "/social")).toBe(first);
    expect(rememberPath(first, "/planner")).toBe(first);
    expect(rememberPath(first, "/system")).toEqual({ home: "social", workspace: "sylvie" });
  });

  it("leads to the remembered page, or the first page the person may see", () => {
    expect(hrefForSpace("home", {})).toBe("/dashboard");
    expect(hrefForSpace("workspace", {})).toBe("/canvas");
    expect(hrefForSpace("world", {})).toBe("/world");
    expect(hrefForSpace("home", { home: "calendar" })).toBe("/calendar");
    expect(hrefForSpace("world", { world: "locker" })).toBe("/world?open=locker");
    // A remembered Studio from before it moved is dropped, so the Space opens on its first page.
    expect(parseSpacesMemory('{"workspace":"studio"}')).toEqual({});
    expect(hrefForSpace("workspace", { workspace: "studio" } as never, { isAdmin: true })).toBe("/canvas");
  });
});
