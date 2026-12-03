import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { normalizeAppBackgroundId } from "@/lib/cosmetics-catalog";
import { assertMayWear, CosmeticNotAllowedError, WEARER_SELECT, type WornField } from "@/lib/cosmetic-policy";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        cosmetics: true,
        activeTheme: true,
        activeBackground: true,
        activeAvatar: true,
        activeFrame: true,
        activeTitle: true,
        activeAura: true,
        activeNameColor: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({
      cosmetics: user.cosmetics || [],
      active: {
        activeTheme: user.activeTheme || "cyberpunk",
        activeBackground: normalizeAppBackgroundId(user.activeBackground) || "simple",
        activeAvatar: user.activeAvatar || "class_scholar",
        activeFrame: user.activeFrame || "none",
        activeTitle: user.activeTitle || "title_novice",
        activeAura: user.activeAura || "aura_monarch",
        activeNameColor: user.activeNameColor || "default",
      },
    }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET /api/cosmetics error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const body = await req.json();
    const { category, itemKey } = body;
    
    if (!category || typeof itemKey !== "string" || !itemKey || itemKey.length > 120) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Determine the field to update based on category
    const updateData: Record<string, string | null> = {};
    if (category === "THEME") updateData.activeTheme = itemKey;
    else if (category === "BACKGROUND") updateData.activeBackground = normalizeAppBackgroundId(itemKey);
    else if (category === "CLASS" || category === "AVATAR") updateData.activeAvatar = itemKey;
    else if (category === "FRAME") updateData.activeFrame = itemKey;
    else if (category === "TITLE") updateData.activeTitle = itemKey;
    else if (category === "AURA") updateData.activeAura = itemKey;
    else if (category === "NAME_COLOR") updateData.activeNameColor = itemKey;
    else {
      return NextResponse.json({ error: "Invalid category" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const worn = Object.keys(updateData).find((field) => field !== "activeTheme" && field !== "activeBackground") as WornField | undefined;
    if (worn) {
      const wearer = await prisma.user.findUnique({ where: { id: session.userId }, select: WEARER_SELECT });
      if (!wearer) return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE_HEADERS });
      await assertMayWear(prisma, wearer, worn, itemKey);
    }

    const safeUser = await prisma.user.update({
      where: { id: session.userId },
      data: updateData,
      select: {
        id: true,
        cosmetics: true,
        activeTheme: true,
        activeBackground: true,
        activeAvatar: true,
        activeFrame: true,
        activeTitle: true,
        activeAura: true,
        activeNameColor: true,
      },
    });

    return NextResponse.json({ success: true, user: safeUser }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof CosmeticNotAllowedError) return NextResponse.json({ error: error.message, code: error.code }, { status: 403, headers: NO_STORE_HEADERS });
    console.error("POST /api/cosmetics error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
