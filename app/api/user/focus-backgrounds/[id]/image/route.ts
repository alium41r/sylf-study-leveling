import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { readUserBackgroundFile } from "@/lib/supabase-storage";
import { detectImageType } from "@/lib/upload-security";

export const dynamic = "force-dynamic";

function parseStrictPositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: idParam } = await params;
    const id = parseStrictPositiveInt(idParam);
    if (id === null) {
      return NextResponse.json({ error: "Invalid background ID" }, { status: 400 });
    }

    const bg = await prisma.userFocusBackground.findFirst({
      where: { id, userId: session.userId },
      select: { storagePath: true },
    });

    if (!bg) {
      return NextResponse.json({ error: "Background not found" }, { status: 404 });
    }

    const bytes = await readUserBackgroundFile(session.userId, bg.storagePath);
    if (!bytes) {
      return NextResponse.json({ error: "Background image unavailable" }, { status: 404 });
    }

    const mime = detectImageType(bytes);
    if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      return NextResponse.json({ error: "Unsupported image content" }, { status: 415 });
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=1800",
      },
    });
  } catch (err) {
    console.error("[api/user/focus-backgrounds/[id]/image] GET error:", err);
    return NextResponse.json({ error: "Failed to load background image" }, { status: 500 });
  }
}
