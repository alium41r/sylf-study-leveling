import { NextRequest } from "next/server";
import { jsonOk, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { leaveServer } from "@/lib/social-rooms/server/study-server-service";

/** POST /api/servers/[id]/leave → { left: true }; the owner gets 409 (delete the server instead). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withServerSession(req, "POST /api/servers/[id]/leave", undefined, async (userId) => {
    const result = await leaveServer(userId, id);
    return result.ok ? jsonOk({ left: true }) : respond(result, () => null);
  });
}
