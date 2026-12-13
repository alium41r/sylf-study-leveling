// One piece of the student's work in My library. PATCH renames it, files it in a folder or pins it; DELETE removes the student's work
// on it (their ink, or the worksheet). The paper, topical or note itself stays in Resources.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { isAnnotationKey } from "@/lib/resources/annotation-keys";
import { validateEdit } from "@/lib/resources/library";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { deleteEntry, editEntry } from "@/lib/resources/server/library";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });

export async function PATCH(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const limited = await rateLimit(`resource-library:${access.userId}`, { limit: 120, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Changing things too quickly. Wait a moment.");
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || !isAnnotationKey(body.key)) return fail(400, "Unknown document.");
  const { key, ...changes } = body;
  const edit = validateEdit(changes);
  if (!edit.ok) return fail(400, edit.error);
  try {
    const result = await editEntry(access.userId, key as string, edit.edit);
    if (result === "missing") return fail(404, "Not found.");
    if (result === "folder") return fail(400, "Unknown folder.");
    return NextResponse.json({ ok: true }, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/library/items] edit failed", error);
    return fail(500, "The change could not be saved.");
  }
}

export async function DELETE(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const limited = await rateLimit(`resource-library:${access.userId}`, { limit: 120, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Removing things too quickly. Wait a moment.");
  const key = req.nextUrl.searchParams.get("key");
  if (!isAnnotationKey(key)) return fail(400, "Unknown document.");
  try {
    return (await deleteEntry(access.userId, key)) ? NextResponse.json({ ok: true }, { headers: HEADERS }) : fail(404, "Not found.");
  } catch (error) {
    console.error("[resources/library/items] delete failed", error);
    return fail(500, "It could not be removed.");
  }
}
