import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { readNativeHomeBootstrap } from "@/lib/home-bootstrap";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * GET /api/native/home
 * Consolidated Home bootstrap endpoint for Sylf Native.
 * Authenticates once via getSession() and executes minimal parallel DB waves
 * strictly scoped to session.userId, returning payloads matching Native's
 * homeBootstrapSchema with identical domain math to the individual routes.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const payload = await readNativeHomeBootstrap(session.userId, session);
    if (!payload) {
      return NextResponse.json({ error: "User not found" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("GET /api/native/home error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
