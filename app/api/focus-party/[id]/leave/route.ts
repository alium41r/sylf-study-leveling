import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { leaveParty, mapFocusPartyError } from "@/lib/focus-party-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * POST /api/focus-party/[id]/leave
 * Beacon-friendly wrapper around leaveParty for pagehide/sendBeacon and
 * keepalive end-of-session exits. Authenticates via cookie session.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getSession(req);
    if (!payload) {
      return NextResponse.json(
        { error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const { id } = await params;
    const partyId = parseInt(id, 10);
    if (isNaN(partyId)) {
      return NextResponse.json(
        { error: "Invalid party ID", code: "PARTY_NOT_FOUND" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const result = await leaveParty(partyId, payload.userId);
    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (err) {
    const mapped = mapFocusPartyError(err);
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.statusCode, headers: NO_STORE_HEADERS }
    );
  }
}
