import "server-only";
// Who may use Resources, decided on the server for every Resources page and API. Hiding the rail entry is only a courtesy.
//
// - The whole module is behind ENABLE_RESOURCES: "true" turns it on, "false" off. Unset, it is on in development and off in
//   production, so a deployment never opens it by accident. When it is off, every Resources route answers 404 as if it did not exist.
// - A student needs User.resourcesAccess = APPROVED, set by an administrator. Administrators always have access.
// - A signed-in student who is not approved sees Resources in the rail and one screen that asks for access (PENDING → REQUESTED).
//   Nothing else opens: every Resources API still answers 404 until they are approved.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export type ResourcesAccess = "approved" | "pending" | "off";
export const RESOURCE_ACCESS_VALUES = ["PENDING", "REQUESTED", "APPROVED", "REVOKED"] as const;
export type ResourceAccessValue = (typeof RESOURCE_ACCESS_VALUES)[number];
/** What a signed-in account sees of Resources: the library, the request screen in one of its states, or nothing. */
export type ResourcesStatus = "approved" | "pending" | "requested" | "revoked" | "off";

/** One account's status, from its row. Pure, so the stats route, the layout and the APIs agree. */
export function resourcesStatusOf(user: { isAdmin?: boolean | null; resourcesAccess?: string | null }, enabled = resourcesEnabled()): ResourcesStatus {
  if (!enabled) return "off";
  if (user.isAdmin || user.resourcesAccess === "APPROVED") return "approved";
  if (user.resourcesAccess === "REQUESTED") return "requested";
  if (user.resourcesAccess === "REVOKED") return "revoked";
  return "pending";
}
/**
 * The Resources fields every copy of the signed-in user carries (the stats route and the home and dashboard bootstrap), so
 * whichever copy reaches the client last never drops the Resources space. Administrators also get how many students wait.
 */
export async function resourcesUserFields(user: { isAdmin?: boolean | null; resourcesAccess?: string | null }): Promise<{ resources: ResourcesStatus; resourceRequests?: number }> {
  const resources = resourcesStatusOf(user);
  if (!user.isAdmin || resources === "off") return { resources };
  return { resources, resourceRequests: await prisma.user.count({ where: { resourcesAccess: "REQUESTED" } }) };
}
/** How long a signed file URL lives (Phase 2): long enough for pdf.js to start, short enough that a copied link is useless. */
export const SIGNED_URL_SECONDS = 120;
/** Every Resources response carries this, so nothing from it is indexed or archived even if a URL leaks. */
export const NO_INDEX = { "X-Robots-Tag": "noindex, nofollow, noarchive" } as const;

export function resourcesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const flag = env.ENABLE_RESOURCES?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return env.NODE_ENV === "development";
}

export async function resourcesAccessFor(userId: number): Promise<ResourcesAccess> {
  if (!resourcesEnabled()) return "off";
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true, resourcesAccess: true } });
  if (!user) return "pending";
  return resourcesStatusOf(user, true) === "approved" ? "approved" : "pending";
}

/** For Resources APIs: the approved student's id, or the response to send instead. */
export async function requireResourcesAccess(req: Request): Promise<{ userId: number } | { response: NextResponse }> {
  const headers = { "Cache-Control": "private, no-store", ...NO_INDEX };
  // Off answers before the session is read, so a switched-off module reveals nothing, signed in or not.
  if (!resourcesEnabled()) return { response: NextResponse.json({ error: "Not found" }, { status: 404, headers }) };
  const session = await getSession(req);
  const userId = session?.userId ? (session.userId as number) : null;
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401, headers }) };
  const access = await resourcesAccessFor(userId);
  if (access !== "approved") return { response: NextResponse.json({ error: "Not found" }, { status: 404, headers }) };
  return { userId };
}

/**
 * For Resources pages (server components): this request's account status, read from its cookies. Signed out counts as "off",
 * so the page answers 404 (the proxy sends signed-out visitors to sign in before they get here).
 */
export async function pageResourcesStatus(): Promise<ResourcesStatus> {
  if (!resourcesEnabled()) return "off";
  const { headers } = await import("next/headers");
  const session = await getSession(new Request("http://localhost/resources", { headers: await headers() }));
  if (!session?.userId) return "off";
  const user = await prisma.user.findUnique({ where: { id: session.userId as number }, select: { isAdmin: true, resourcesAccess: true } });
  return user ? resourcesStatusOf(user, true) : "off";
}

/** For Resources pages that must stay closed to anyone not approved (the development reader). */
export async function pageHasResourcesAccess(): Promise<boolean> {
  return (await pageResourcesStatus()) === "approved";
}
