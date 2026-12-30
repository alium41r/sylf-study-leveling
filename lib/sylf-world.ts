// ============================================================================
// Sylf World
// ============================================================================
// Sylf World is one place: the full-screen /world page, on computers. Its Market and Locker are inside it, and the old
// Shop and Locker addresses lead there (next.config.ts). Small screens and the mobile client say it needs a computer.
// Pure: no React, no browser globals, so the web, the mobile client and the tests read the same rules.
// ============================================================================

/** The one switch for /world. */
export const WORLD_GAME_ENABLED: boolean = true;
export const WORLD_GAME_PATH = "/world";

/** Whether a path is the full-screen /world page, which draws no site chrome or floating overlays. */
export function isWorldGamePath(pathname: string | null | undefined): boolean {
  return pathname === WORLD_GAME_PATH || Boolean(pathname?.startsWith(`${WORLD_GAME_PATH}/`));
}

/** The old Shop and Locker addresses. /inventory is the Shop under its older address. */
export const WORLD_ROUTE_PREFIXES: readonly string[] = ["/locker", "/shop", "/inventory"];

/** Whether a path or link (query and hash allowed) is one of the old Shop or Locker addresses. */
export function isWorldPath(href: string | null | undefined): boolean {
  if (!href) return false;
  const path = href.split(/[?#]/)[0] || "/";
  return WORLD_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
