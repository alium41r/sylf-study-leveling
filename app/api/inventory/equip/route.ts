import { executionTransaction } from "@/lib/execution-coordination";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { revalidateTag } from "next/cache";
import { parseStrictPositiveInt } from "@/lib/api-validation";

class InventoryItemNotFoundError extends Error {
  constructor() {
    super("Item not found in inventory");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = Number(session.userId);
    const body = await req.json().catch(() => ({}));
    const inventoryId = parseStrictPositiveInt(body.inventoryId);

    if (inventoryId === null) {
      return NextResponse.json({ error: "Valid inventoryId is required" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const result = await executionTransaction(userId, async (tx) => {
      const target = await tx.userInventory.findFirst({
        where: { id: inventoryId, userId },
        include: { item: true },
      });

      if (!target) {
        throw new InventoryItemNotFoundError();
      }

      const nextEquipState = !target.isEquipped;

      // If equipping, unequip existing item in the same slot/category
      if (nextEquipState) {
        if (target.item.category === "CONSUMABLE") {
          await tx.userInventory.updateMany({
            where: {
              userId,
              isEquipped: true,
              item: { category: "CONSUMABLE" },
            },
            data: { isEquipped: false },
          });
        } else {
          await tx.userInventory.updateMany({
            where: {
              userId,
              isEquipped: true,
              OR: [
                ...(target.item.slot !== "NONE" ? [{ item: { slot: target.item.slot } }] : []),
                { item: { category: target.item.category } },
              ],
            },
            data: { isEquipped: false },
          });
        }
      }

      return await tx.userInventory.update({
        where: { id: target.id },
        data: { isEquipped: nextEquipState },
        include: { item: true },
      });
    });

    // Invalidate edge caches for real-time profile/inventory reflection
    if (user.username) {
      try {
        revalidateTag(`user-${user.username.toLowerCase()}`, "max");
        revalidateTag(`profile-stats-${user.username.toLowerCase()}`, "max");
      } catch {
        // Invariant: ignore cache tag error in non-static contexts
      }
    }

    return NextResponse.json(
      {
        success: true,
        isEquipped: result.isEquipped,
        itemSlot: result.item.slot,
        item: result,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    if (error instanceof InventoryItemNotFoundError) {
      return NextResponse.json({ error: "Item not found in inventory" }, { status: 404 });
    }
    console.error("POST /api/inventory/equip error:", error);
    return NextResponse.json(
      { error: "Failed to toggle equipment state" },
      { status: 500 }
    );
  }
}
