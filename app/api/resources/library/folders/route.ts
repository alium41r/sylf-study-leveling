// My library folders: POST makes one.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { cleanName, LIBRARY_LIMITS } from "@/lib/resources/library";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { createFolder } from "@/lib/resources/server/library";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });

export async function POST(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const limited = await rateLimit(`resource-library:${access.userId}`, { limit: 120, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Changing things too quickly. Wait a moment.");
  const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
  const name = cleanName(body?.name, LIBRARY_LIMITS.folderChars);
  if (!name) return fail(400, `A folder name is 1 to ${LIBRARY_LIMITS.folderChars} characters.`);
  try {
    const result = await createFolder(access.userId, name);
    if (result.ok) return NextResponse.json({ folder: result.folder }, { status: 201, headers: HEADERS });
    return result.reason === "limit" ? fail(400, `You can have ${LIBRARY_LIMITS.folders} folders.`) : fail(409, "You already have a folder with that name.");
  } catch (error) {
    console.error("[resources/library/folders] create failed", error);
    return fail(500, "The folder could not be made.");
  }
}
