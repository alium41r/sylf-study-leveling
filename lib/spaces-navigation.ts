/**
 * Spaces navigation for the web app.
 *
 * The web adopts Sylf Native's three Spaces (Home, Workspace and Sylf World; see
 * documentation/native/spaces/README.md). The pages differ from Native's, so this catalog is the one place that says
 * which web page lives in which Space, what each Space's rail shows, and how the switcher behaves. It holds no React and
 * no browser globals, so it is tested without a renderer.
 */

import { WORLD_ENABLED, WORLD_GAME_ENABLED, WORLD_GAME_PATH, isWorldGamePath } from "./sylf-world";

export type SpaceId = "home" | "workspace" | "world";

/** The order of the Spaces in the switcher. Transitions move in this direction, so the Spaces feel side by side. */
export const SPACE_ORDER: readonly SpaceId[] = ["home", "workspace", "world"];

export const SPACE_LABELS: Record<SpaceId, string> = {
  home: "Home",
  workspace: "Workspace",
  world: "Sylf World",
};

export type DestinationId =
  | "today"
  | "objectives"
  | "calendar"
  | "timer"
  | "social"
  | "canvas"
  | "notes"
  | "sylvie"
  | "resources"
  | "explore"
  | "locker"
  | "shop";

export interface SpaceDestination {
  id: DestinationId;
  space: SpaceId;
  label: string;
  href: string;
  /** Path prefixes that belong to this destination, `href` included. */
  matches: readonly string[];
  /** Shown only to administrators. */
  adminOnly?: boolean;
  /** Shown only to accounts approved for Resources, while Resources is switched on. */
  resourcesOnly?: boolean;
}

/** Each Space's rail, in order. Hrefs are the routes the previous sidebar linked to. */
export const SPACE_DESTINATIONS: Record<SpaceId, readonly SpaceDestination[]> = {
  home: [
    { id: "today", space: "home", label: "Today", href: "/dashboard", matches: ["/dashboard", "/home"] },
    { id: "objectives", space: "home", label: "Objectives", href: "/goals", matches: ["/goals", "/quests"] },
    { id: "calendar", space: "home", label: "Calendar", href: "/calendar", matches: ["/calendar"] },
    { id: "timer", space: "home", label: "Timer", href: "/timer", matches: ["/timer"] },
    { id: "social", space: "home", label: "Social", href: "/social", matches: ["/social"] },
  ],
  workspace: [
    { id: "canvas", space: "workspace", label: "Canvas", href: "/canvas", matches: ["/canvas"] },
    { id: "notes", space: "workspace", label: "Notes", href: "/notes", matches: ["/notes"] },
    { id: "sylvie", space: "workspace", label: "Sylvie", href: "/system", matches: ["/system"] },
    { id: "resources", space: "workspace", label: "Resources", href: "/resources", matches: ["/resources"], resourcesOnly: true },
  ],
  world: [
    { id: "explore", space: "world", label: "World", href: WORLD_GAME_PATH, matches: [WORLD_GAME_PATH] },
    { id: "locker", space: "world", label: "Locker", href: "/locker", matches: ["/locker"] },
    { id: "shop", space: "world", label: "Shop", href: "/inventory", matches: ["/inventory", "/shop"] },
  ],
};

/**
 * Pages that belong to a Space without a place on its rail. Home keeps the Planner preview (it sits with Native's Plan),
 * focus sessions and parties, and profiles (Native shows people inside Circle).
 */
const SPACE_EXTRA_PREFIXES: Record<SpaceId, readonly string[]> = {
  home: ["/planner", "/focus", "/focus-party", "/profile"],
  workspace: [],
  world: [],
};

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function normalize(pathname: string | null | undefined): string {
  if (!pathname) return "/";
  const bare = pathname.split(/[?#]/)[0] || "/";
  return bare.length > 1 && bare.endsWith("/") ? bare.slice(0, -1) : bare;
}

/** The rail destination a path belongs to, or null when the page is not on any rail. */
export function destinationForPath(pathname: string | null | undefined): SpaceDestination | null {
  const path = normalize(pathname);
  for (const space of SPACE_ORDER) {
    for (const destination of SPACE_DESTINATIONS[space]) {
      if (destination.matches.some((prefix) => matchesPrefix(path, prefix))) return destination;
    }
  }
  return null;
}

/** The Space a path belongs to. Anything unclassified belongs to Home, as Native opens on Home. */
export function spaceForPath(pathname: string | null | undefined): SpaceId {
  const destination = destinationForPath(pathname);
  if (destination) return destination.space;
  const path = normalize(pathname);
  for (const space of SPACE_ORDER) {
    if (SPACE_EXTRA_PREFIXES[space].some((prefix) => matchesPrefix(path, prefix))) return space;
  }
  return "home";
}

/** Who is looking, and which parts of Sylf World are switched on (lib/sylf-world.ts): `world` the Locker and Shop, `game` /world. */
export interface DestinationOptions {
  isAdmin?: boolean;
  resources?: boolean;
  world?: boolean;
  game?: boolean;
}

/** The destinations a person can see in a Space. In Sylf World each page answers to its own switch. */
export function destinationsFor(
  space: SpaceId,
  { isAdmin = false, resources = false, world = WORLD_ENABLED, game = WORLD_GAME_ENABLED }: DestinationOptions = {}
): SpaceDestination[] {
  return SPACE_DESTINATIONS[space].filter(
    (destination) =>
      (space !== "world" || (destination.id === "explore" ? game : world)) &&
      (!destination.adminOnly || isAdmin) &&
      (!destination.resourcesOnly || resources)
  );
}

/** A Space that is listed in the switcher but has nothing open yet: Sylf World while all of it is switched off. */
export function spaceInDevelopment(space: SpaceId, world: boolean = WORLD_ENABLED, game: boolean = WORLD_GAME_ENABLED): boolean {
  return space === "world" && !world && !game;
}

/** A Space whose only open page needs a computer, so small screens say so instead of linking to it. */
export function spaceNeedsComputer(space: SpaceId, world: boolean = WORLD_ENABLED, game: boolean = WORLD_GAME_ENABLED): boolean {
  return space === "world" && game && !world;
}

/** Routes that draw no Spaces navigation: the landing and sign-in flows, full-screen focus and /world, settings and parties. */
const CHROMELESS_EXACT = ["/", "/companion-prototype", "/login", "/register", "/focus", "/onboarding"];
const CHROMELESS_PREFIXES = ["/settings", "/focus-party"];

export function showsSpacesNavigation(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (CHROMELESS_EXACT.includes(pathname) || isWorldGamePath(pathname)) return false;
  return !CHROMELESS_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** Where a Space sits relative to another in the switcher: -1 to the left, 1 to the right, 0 the same. */
export function transitionDirection(from: SpaceId, to: SpaceId): -1 | 0 | 1 {
  const delta = SPACE_ORDER.indexOf(to) - SPACE_ORDER.indexOf(from);
  return delta === 0 ? 0 : delta > 0 ? 1 : -1;
}

/** Arrow keys move and wrap, Home and End jump. Returns the index to focus, or null for any other key. */
export function indexForKey(key: string, current: number, count: number, axis: "horizontal" | "vertical" = "horizontal"): number | null {
  if (count <= 0) return null;
  const next = axis === "horizontal" ? "ArrowRight" : "ArrowDown";
  const previous = axis === "horizontal" ? "ArrowLeft" : "ArrowUp";
  const from = current < 0 ? 0 : current;
  if (key === next) return (from + 1) % count;
  if (key === previous) return (from - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** Alt + 1, 2 or 3 goes straight to a Space. Uses the physical key, because Alt changes the character on a Mac. */
export function spaceForShortcut(event: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; code: string }): SpaceId | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const match = /^Digit([1-9])$/.exec(event.code);
  if (!match) return null;
  return SPACE_ORDER[Number(match[1]) - 1] ?? null;
}

export interface SwitcherFit {
  width: number;
  labelled: boolean;
}

/** The bar never leaves the window. Labels are dropped before the bar is, because icons keep their accessible names. */
export function fitSwitcher({ labelled, iconOnly, room }: { labelled: number; iconOnly: number; room: number }): SwitcherFit {
  return labelled <= room ? { width: labelled, labelled: true } : { width: Math.min(iconOnly, room), labelled: false };
}

/* ─── Restoration ───────────────────────────────────────────────────────────
 * Each Space remembers the destination last opened in it, so choosing a Space returns to where the person was, as
 * Native restores a Space's snapshot. Only destination ids are kept, never arbitrary paths. */

export const SPACES_MEMORY_KEY = "sylf.web.spaces.v1";

export type SpacesMemory = Partial<Record<SpaceId, DestinationId>>;

export function spacesMemoryKey(userId: string | number | null | undefined): string {
  return userId === null || userId === undefined ? SPACES_MEMORY_KEY : `${SPACES_MEMORY_KEY}:${userId}`;
}

/** Reads a stored record defensively: anything unknown or misplaced is dropped. */
export function parseSpacesMemory(raw: string | null | undefined): SpacesMemory {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const memory: SpacesMemory = {};
  for (const space of SPACE_ORDER) {
    const id = (value as Record<string, unknown>)[space];
    if (typeof id === "string" && SPACE_DESTINATIONS[space].some((destination) => destination.id === id)) {
      memory[space] = id as DestinationId;
    }
  }
  return memory;
}

/** Records the destination a path belongs to. Returns the same object when nothing changes. */
export function rememberPath(memory: SpacesMemory, pathname: string | null | undefined): SpacesMemory {
  const destination = destinationForPath(pathname);
  if (!destination || memory[destination.space] === destination.id) return memory;
  return { ...memory, [destination.space]: destination.id };
}

/**
 * Where choosing a Space leads: its remembered destination when the person may still see it, otherwise its first. A Space
 * with nothing to show (Sylf World with all of it switched off) leads to the Locker, which shows the in-development screen.
 */
export function hrefForSpace(space: SpaceId, memory: SpacesMemory, options: DestinationOptions = {}): string {
  const available = destinationsFor(space, options);
  const remembered = available.find((destination) => destination.id === memory[space]);
  const placeholder = SPACE_DESTINATIONS[space].find((destination) => destination.id !== "explore")!;
  return (remembered ?? available[0] ?? placeholder).href;
}
