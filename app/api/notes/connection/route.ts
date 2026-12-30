import { prisma } from "@/lib/prisma";
import {
  beginOAuth,
  disconnectConnection,
  publicBinding,
} from "@/lib/notes/server/connections";
import {
  configured,
  driveConfigured,
  publicOrigin,
  notesRequestOrigin,
  requireOrigin,
  NotesServerError,
} from "@/lib/notes/server/security";
import { owner, body, json, failure } from "@/lib/notes/server/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const userId = await owner(req);
    const connection = await prisma.notesConnection.findUnique({
      where: { userId },
    });
    const ready = configured();
    const isConnected =
      !!connection?.verifiedAt && connection.status !== "DISCONNECTED";
    return json({
      configured: ready,
      driveConfigured: driveConfigured(),
      notesUrl: ready ? `${publicOrigin()}/notes` : null,
      localAccess: ready && !!notesRequestOrigin(req),
      connection: isConnected ? publicBinding(connection) : null,
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: Request) {
  try {
    requireOrigin(req);
    const userId = await owner(req);
    const input = await body(req);
    if (
      Object.keys(input).length !== 1 ||
      (input.action !== "connect" && input.action !== "disconnect")
    )
      throw new NotesServerError("Unknown Notes connection command.");
    if (input.action === "disconnect") {
      await disconnectConnection(userId);
      return json({ disconnected: true });
    }
    return json({ url: await beginOAuth(userId, req) });
  } catch (error) {
    return failure(error);
  }
}
