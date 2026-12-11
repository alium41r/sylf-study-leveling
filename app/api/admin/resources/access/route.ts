// Who may open Resources, managed by an administrator (the screen is app/settings/resources-access). GET lists accounts by their
// Resources access, or searches every account by name or email; POST sets one account's. Resources stays closed to everyone
// else until this approves them (lib/resources/server/access.ts).
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-admin";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { NO_INDEX, RESOURCE_ACCESS_VALUES, type ResourceAccessValue } from "@/lib/resources/server/access";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const isAccess = (value: unknown): value is ResourceAccessValue => typeof value === "string" && (RESOURCE_ACCESS_VALUES as readonly string[]).includes(value);
/** What an administrator may set. REQUESTED is the student's own step. */
const SETTABLE = ["PENDING", "APPROVED", "REVOKED"] as const;
const isSettable = (value: unknown): value is (typeof SETTABLE)[number] => typeof value === "string" && (SETTABLE as readonly string[]).includes(value);
const SELECT = { id: true, username: true, email: true, isAdmin: true, resourcesAccess: true, resourcesRequestedAt: true, createdAt: true } as const;

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin.authorized) return fail(admin.status, admin.error ?? "Forbidden");
  const params = req.nextUrl.searchParams;
  const query = (params.get("q") ?? "").trim().slice(0, 80);
  const access = params.get("access") ?? "REQUESTED";
  if (!query && !isAccess(access)) return fail(400, "Unknown access");

  const grouped = await prisma.user.groupBy({ by: ["resourcesAccess"], _count: { _all: true } });
  const counts = Object.fromEntries(RESOURCE_ACCESS_VALUES.map((value) => [value, grouped.find((g) => g.resourcesAccess === value)?._count._all ?? 0]));

  // A search looks across every account, whatever its access, so an administrator can approve someone who never asked.
  const users = query.length >= 2
    ? await prisma.user.findMany({
      where: { OR: [{ username: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] },
      select: SELECT,
      orderBy: { username: "asc" },
      take: 30,
    })
    : query ? []
    : await prisma.user.findMany({
      where: { resourcesAccess: access },
      select: SELECT,
      // Requests oldest first, so whoever has waited longest is at the top.
      orderBy: access === "REQUESTED" ? [{ resourcesRequestedAt: "asc" }, { id: "asc" }] : [{ username: "asc" }],
      take: 200,
    });
  return NextResponse.json({ users, counts }, { headers: HEADERS });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin.authorized || !admin.user) return fail(admin.status, admin.error ?? "Forbidden");
  const limited = await rateLimit(`admin-resources-access:${admin.user.id}`, { limit: 60, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Too many changes at once.");
  let body: { userId?: unknown; email?: unknown; access?: unknown };
  try { body = (await req.json()) ?? {}; } catch { return fail(400, "Unreadable request"); }
  if (typeof body !== "object" || Array.isArray(body)) return fail(400, "Unreadable request");
  if (!isSettable(body.access)) return fail(400, "access must be PENDING, APPROVED or REVOKED");
  const where = typeof body.userId === "number" && Number.isInteger(body.userId) ? { id: body.userId }
    : typeof body.email === "string" && body.email.includes("@") ? { email: { equals: body.email.trim(), mode: "insensitive" as const } } : null;
  if (!where) return fail(400, "Name the account by userId or email");
  const found = await prisma.user.findFirst({ where, select: { id: true } });
  if (!found) return fail(404, "No such account");
  // Declining (back to PENDING) clears the request, so the student can ask again later.
  const data = body.access === "PENDING" ? { resourcesAccess: body.access, resourcesRequestedAt: null } : { resourcesAccess: body.access };
  const user = await prisma.user.update({ where: { id: found.id }, data, select: { id: true, username: true, resourcesAccess: true } });
  console.info("[resources/access]", { by: admin.user.id, user: user.id, access: user.resourcesAccess });
  return NextResponse.json({ user }, { headers: HEADERS });
}
