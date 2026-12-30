import { executionTransaction } from "@/lib/execution-coordination";
import { NextRequest, NextResponse } from "next/server";
import { assertNoLinkedQuests, assertNoPlannerGoals, isPlannerConflict } from "@/lib/planner/server/mutation-guards";
import { getSession } from "@/lib/auth-server";
import { attachReissuedSession } from "@/lib/auth-session-service";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { checkSecurityCode } from "@/lib/security-code";
import { invalidateRankingsCache } from "@/lib/cache-service";
import { rateLimit } from "@/lib/rate-limit";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, password: true, verificationStatus: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    await assertNoLinkedQuests(session.userId);
    await assertNoPlannerGoals(session.userId);
    const body = await req.json().catch(() => ({}));
    const { code, password } = body;
    let verifiedTokenId: number | null = null;

    // Unverified accounts can authenticate directly via password (rate-limited per user)
    if (user.verificationStatus === "UNVERIFIED" && password) {
      if (!user.password) {
        return NextResponse.json({ error: "No password configured for this account." }, { status: 400, headers: NO_STORE_HEADERS });
      }
      if (typeof password !== "string") {
        return NextResponse.json({ error: "Invalid password." }, { status: 400, headers: NO_STORE_HEADERS });
      }
      const attempts = await rateLimit(`reset-progress-pw:${session.userId}`, { limit: 5, windowMs: 10 * 60_000 });
      if (!attempts.allowed) {
        return NextResponse.json(
          { error: "Too many password attempts. Wait a few minutes." },
          { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(attempts.retryAfterSeconds) } }
        );
      }
      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) {
        return NextResponse.json({ error: "Incorrect password. Progress reset cancelled." }, { status: 400, headers: NO_STORE_HEADERS });
      }
    } else {
      // Verified accounts (or OTP path) require valid 6-digit OTP
      if (!code || typeof code !== "string" || code.trim().length !== 6) {
        return NextResponse.json(
          { error: "A valid 6-digit security code or password is required." },
          { status: 400 }
        );
      }

      const check = await checkSecurityCode(session.userId, "RESET_PROGRESS", code.trim());
      if (!check.valid) {
        return NextResponse.json(
          { error: check.retryAfterSeconds ? "Too many wrong codes. Request a new one." : "Invalid or expired security code. Please request a new one." },
          { status: check.retryAfterSeconds ? 429 : 400 }
        );
      }

      verifiedTokenId = check.tokenId;
    }

    // Execute atomic reset
    const updatedUser = await executionTransaction(session.userId, async tx => {
      await assertNoLinkedQuests(session.userId, {}, tx);
      await assertNoPlannerGoals(session.userId, undefined, tx);
      if (await tx.studySession.findFirst({ where: { userId: session.userId, endedAt: null }, select: { id: true } })) {
        throw new Error("PLANNER_EXECUTION_PROTECTED: end the active study session before resetting progress");
      }
      if (verifiedTokenId !== null) {
        const consumed = await tx.verificationToken.deleteMany({ where: { id: verifiedTokenId, userId: session.userId,
          token: `RESET_PROGRESS:${code.trim()}`, expiresAt: { gt: new Date() } } });
        if (consumed.count !== 1) throw new Error("SECURITY_CODE_EXPIRED_OR_USED");
      }
      // 1. Reset user progress fields
      const u = await tx.user.update({
        where: { id: session.userId },
        data: {
          level: 1,
          currentXP: 0,
          hunterRank: "E",
          hp: 100,
          maxHp: 100,
          streakDays: 0,
          totalStudyMinutes: 0,
          totalStudySeconds: 0,
        },
      });
      // User and UserStats are mirrors of the same progression authority.
      // Preserve purchases/investments while resetting the requested XP history.
      await tx.userStats.updateMany({ where: { userId: session.userId }, data: { level: 1, xp: 0, rank: "RANK E" } });
      await tx.xpLedger.deleteMany({ where: { userId: session.userId } });

      // Sylf World's story starts again, and a burning candle goes out with the study it was counting. Purchases, side quests and jobs are kept, as every purchase is. The tables are
      // looked for first, because a failed statement would undo the whole reset.
      const [world] = await tx.$queryRaw<{ present: boolean }[]>`SELECT to_regclass('public."WorldReceipt"') IS NOT NULL AS present`;
      if (world?.present) {
        await tx.worldReceipt.deleteMany({ where: { userId: session.userId, kind: { in: ["CHAPTER", "CANDLE"] } } });
        await tx.worldProgress.deleteMany({ where: { userId: session.userId } });
      }

      // 2. Wipe user quest logs and active quests
      await tx.quest.deleteMany({ where: { userId: session.userId } });

      // 3. Wipe study sessions
      await tx.studySession.deleteMany({ where: { userId: session.userId } });

      // 4. Wipe currency and HP transaction histories
      await tx.sylphLedger.deleteMany({ where: { userId: session.userId } });
      await tx.hpLedger.deleteMany({ where: { userId: session.userId } });

      return u;
    });

    invalidateRankingsCache();

    // Sign fresh token with updated stats
    const tokenPayload = {
      userId: updatedUser.id,
      email: updatedUser.email,
      username: updatedUser.username,
      name: updatedUser.name,
      scholarId: updatedUser.scholarId,
      verificationStatus: updatedUser.verificationStatus,
      hunterRank: updatedUser.hunterRank,
      level: updatedUser.level,
      hasCompletedOnboarding: updatedUser.hasCompletedOnboarding,
      hasPassword: updatedUser.password !== null,
      tokenVersion: updatedUser.tokenVersion,
    };

    const response = NextResponse.json(
      {
        success: true,
        message: "Your hunter progression has been reset to Level 1.",
        user: {
          id: updatedUser.id,
          username: updatedUser.username,
          level: updatedUser.level,
          currentXP: updatedUser.currentXP,
          hunterRank: updatedUser.hunterRank,
          hp: updatedUser.hp,
          maxHp: updatedUser.maxHp,
          streakDays: updatedUser.streakDays,
          totalStudyMinutes: updatedUser.totalStudyMinutes,
        },
      },
      { status: 200 }
    );

    await attachReissuedSession(response, session, tokenPayload);
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === "SECURITY_CODE_EXPIRED_OR_USED") return NextResponse.json({ error: "Invalid or expired security code. Please request a new one." }, { status: 400 });
    if (isPlannerConflict(error)) return NextResponse.json({ error: "PLANNER_REVIEW_REQUIRED" }, { status: 409 });
    console.error("Reset progress error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
