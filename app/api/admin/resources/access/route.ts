// Who may open Resources, managed by an administrator. GET lists accounts by their Resources access; POST sets one account's.
// Resources itself stays closed to everyone else until this is called for them (lib/resources/server/access.ts).
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-admin";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { NO_INDEX, RESOURCE_ACCESS_VALUES, type ResourceAccessValue } from "@/lib/resources/server/access";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const isAccess = (value: unknown): value is ResourceAccessValue => typeof value === "string" && (RESOURCE_ACCESS_VALUES as readonly string[]).includes(value);

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin.authorized) return fail(admin.status, admin.error ?? "Forbidden");
  const access = req.nextUrl.searchParams.get("access") ?? "PENDING";
  if (!isAccess(access)) return fail(400, "Unknown access");
  const users = await prisma.user.findMany({
    where: { resourcesAccess: access },
    select: { id: true, username: true, email: true, resourcesAccess: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ users }, { headers: HEADERS });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin.authorized || !admin.user) return fail(admin.status, admin.error ?? "Forbidden");
  const limited = await rateLimit(`admin-resources-access:${admin.user.id}`, { limit: 60, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Too many changes at once.");
  let body: { userId?: unknown; email?: unknown; access?: unknown };
  try { body = (await req.json()) ?? {}; } catch { return fail(400, "Unreadable request"); }
  if (typeof body !== "object" || Array.isArray(body)) return fail(400, "Unreadable request");
  if (!isAccess(body.access)) return fail(400, "access must be PENDING, APPROVED or REVOKED");
  const where = typeof body.userId === "number" && Number.isInteger(body.userId) ? { id: body.userId }
    : typeof body.email === "string" && body.email.includes("@") ? { email: { equals: body.email.trim(), mode: "insensitive" as const } } : null;
  if (!where) return fail(400, "Name the account by userId or email");
  const found = await prisma.user.findFirst({ where, select: { id: true } });
  if (!found) return fail(404, "No such account");
  const user = await prisma.user.update({ where: { id: found.id }, data: { resourcesAccess: body.access }, select: { id: true, username: true, resourcesAccess: true } });
  console.info("[resources/access]", { by: admin.user.id, user: user.id, access: user.resourcesAccess });
  return NextResponse.json({ user }, { headers: HEADERS });
}
