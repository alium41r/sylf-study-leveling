// A student asking for Resources. The only change a student can make to their own access: PENDING becomes REQUESTED, with the
// time, so an administrator sees the request (app/settings/resources-access). Approving stays an administrator's
// (POST /api/admin/resources/access). Switched off, this answers 404 like every Resources route.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { NO_INDEX, resourcesEnabled, resourcesStatusOf } from "@/lib/resources/server/access";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const answer = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: HEADERS });

export async function POST(req: NextRequest) {
  if (!resourcesEnabled()) return answer(404, { error: "Not found" });
  const session = await getSession(req);
  const userId = session?.userId ? (session.userId as number) : null;
  if (!userId) return answer(401, { error: "Unauthorized" });
  const limited = await rateLimit(`resources-access-request:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!limited.allowed) return answer(429, { error: "Too many requests." });

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true, resourcesAccess: true } });
  if (!user) return answer(401, { error: "Unauthorized" });
  const status = resourcesStatusOf(user, true);
  // Approved, already asked, or removed by an administrator: nothing changes, and the answer says where it stands.
  if (status !== "pending") return answer(status === "revoked" ? 403 : 200, { status });
  // Only a PENDING row moves, so a request racing an administrator's decision can never undo it.
  await prisma.user.updateMany({ where: { id: userId, resourcesAccess: "PENDING" }, data: { resourcesAccess: "REQUESTED", resourcesRequestedAt: new Date() } });
  return answer(200, { status: "requested" });
}
