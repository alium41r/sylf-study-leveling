import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = session.userId;

    const [sylphAggRows, hpAggRows, user] = await Promise.all([
      prisma.$queryRaw<Array<{ totalEarned: number; totalSpent: number }>>`
        SELECT
          COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0)::double precision AS "totalEarned",
          COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0)::double precision AS "totalSpent"
        FROM "SylphLedger"
        WHERE "userId" = ${userId}
      `,
      prisma.$queryRaw<Array<{ totalHpLost: number }>>`
        SELECT
          COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0)::double precision AS "totalHpLost"
        FROM "HpLedger"
        WHERE "userId" = ${userId}
      `,
      prisma.user.findUnique({
        where: { id: userId },
        select: { sylph: true, hp: true, maxHp: true },
      }),
    ]);

    const totalEarned = Number(sylphAggRows[0]?.totalEarned ?? 0);
    const totalSpent = Number(sylphAggRows[0]?.totalSpent ?? 0);
    const totalHpLost = Number(hpAggRows[0]?.totalHpLost ?? 0);

    return NextResponse.json({
      currentBalance: user?.sylph || 0,
      totalEarned,
      totalSpent,
      totalHpLost,
      currentHp: user?.hp || 0,
      maxHp: user?.maxHp || 100,
    }, { status: 200, headers: NO_STORE_HEADERS });

  } catch (error) {
    console.error("GET /api/currency/stats error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
