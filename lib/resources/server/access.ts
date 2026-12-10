import "server-only";
// Who may use Resources, decided on the server for every Resources page and API. Hiding the rail entry is only a courtesy.
//
// - The whole module is behind ENABLE_RESOURCES: "true" turns it on, "false" off. Unset, it is on in development and off in
//   production, so a deployment never opens it by accident. When it is off, every Resources route answers 404 as if it did not exist.
// - A student needs User.resourcesAccess = APPROVED, set by an administrator. Administrators always have access.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export type ResourcesAccess = "approved" | "pending" | "off";
export const RESOURCE_ACCESS_VALUES = ["PENDING", "APPROVED", "REVOKED"] as const;
export type ResourceAccessValue = (typeof RESOURCE_ACCESS_VALUES)[number];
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
  return user.isAdmin || user.resourcesAccess === "APPROVED" ? "approved" : "pending";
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

/** For Resources pages (server components): true only for an approved student, read from this request's cookies. */
export async function pageHasResourcesAccess(): Promise<boolean> {
  if (!resourcesEnabled()) return false;
  const { headers } = await import("next/headers");
  const session = await getSession(new Request("http://localhost/resources", { headers: await headers() }));
  return session?.userId ? (await resourcesAccessFor(session.userId as number)) === "approved" : false;
}
