// One My library folder: PATCH renames it; DELETE removes the folder and puts what was in it back to unfiled.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { cleanName, LIBRARY_LIMITS } from "@/lib/resources/library";
import { isDocumentId } from "@/lib/resources/papers";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { deleteFolder, renameFolder } from "@/lib/resources/server/library";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { id } = await params;
  if (!isDocumentId(id)) return fail(404, "Not found.");
  const limited = await rateLimit(`resource-library:${access.userId}`, { limit: 120, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Changing things too quickly. Wait a moment.");
  const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
  const name = cleanName(body?.name, LIBRARY_LIMITS.folderChars);
  if (!name) return fail(400, `A folder name is 1 to ${LIBRARY_LIMITS.folderChars} characters.`);
  try {
    const result = await renameFolder(access.userId, id, name);
    if (result.ok) return NextResponse.json({ folder: result.folder }, { headers: HEADERS });
    return result.reason === "exists" ? fail(409, "You already have a folder with that name.") : fail(404, "Not found.");
  } catch (error) {
    console.error("[resources/library/folders/id] rename failed", error);
    return fail(500, "The folder could not be renamed.");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { id } = await params;
  if (!isDocumentId(id)) return fail(404, "Not found.");
  try {
    return (await deleteFolder(access.userId, id)) ? NextResponse.json({ ok: true }, { headers: HEADERS }) : fail(404, "Not found.");
  } catch (error) {
    console.error("[resources/library/folders/id] delete failed", error);
    return fail(500, "The folder could not be removed.");
  }
}
