// ============================================================================
// Sylf World switch
// ============================================================================
// Sylf World (the Locker and the Shop) is unfinished. While WORLD_ENABLED is false the website keeps all of its code,
// routes, APIs and data, but shows none of it:
//   - the Spaces switcher still lists "Sylf World", tagged as in development, and its rail is empty
//   - every World page (/locker, /shop, /inventory) shows one "In development" placeholder instead
//   - links, buttons and prompts elsewhere that lead into World are hidden
// Set it to true to bring every one of those back exactly as it was. The World APIs answer either way.
// Pure: no React, no browser globals, so the web, the mobile client and the tests read the same switch.
// ============================================================================

export const WORLD_ENABLED: boolean = false;

/** Every page that belongs to Sylf World. /inventory is the Shop under its older address. */
export const WORLD_ROUTE_PREFIXES: readonly string[] = ["/locker", "/shop", "/inventory"];

/** Whether a path or link (query and hash allowed) leads into a Sylf World page. */
export function isWorldPath(href: string | null | undefined): boolean {
  if (!href) return false;
  const path = href.split(/[?#]/)[0] || "/";
  return WORLD_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Whether a link into Sylf World should be hidden: only while World is switched off, and only for World pages. */
export function hidesWorldLink(href: string | null | undefined, enabled: boolean = WORLD_ENABLED): boolean {
  return !enabled && isWorldPath(href);
}
