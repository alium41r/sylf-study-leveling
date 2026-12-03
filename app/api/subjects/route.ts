import { executionTransaction } from "@/lib/execution-coordination";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { TimezoneService } from "@/lib/timezone-service";
import { getUserTimezone } from "@/lib/timezone-server";
import { SKELETON_NODES } from "@/lib/skill-tree-skeleton";
import { revalidateTag } from "next/cache";
import { activeSubjectWhere } from "@/lib/subject-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

async function getUserId(req: NextRequest): Promise<number | null> {
  const session = await getSession(req);
  if (session && session.userId) {
    return session.userId as number;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const timezone = await getUserTimezone(userId);
    const now = new Date();
    const todayStart = TimezoneService.getStartOfDayUTC(timezone, now);
    const today = TimezoneService.getUserLocalDate(timezone, now);
    const includeTotals = req.nextUrl.searchParams.get("totals") === "1";

    const totalsWhere = { userId, subjectId: { not: null } };

    // Fetch active subjects and (when requested) per-subject lifetime totals in parallel
    const [subjects, currentTotals, legacyTotals] = await Promise.all([
      prisma.subject.findMany({
        where: activeSubjectWhere(userId),
        select: {
          id: true,
          name: true,
          code: true,
          examBoard: true,
          level: true,
          color: true,
          syllabusNote: true,
          createdAt: true,
          lastCompiledAt: true,
          _count: {
            select: { nodes: true },
          },
          sessions: {
            where: {
              userId,
              OR: [
                { executionState: null, startedAt: { gte: todayStart } },
                { executionState: { not: null }, executionContext: { path: ["actualCivilDate"], equals: today } },
              ],
            },
            select: {
              durationMinutes: true,
              durationSeconds: true,
              endedAt: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      includeTotals
        ? prisma.studySession.groupBy({
            by: ["subjectId"],
            where: totalsWhere,
            _sum: { durationSeconds: true },
          })
        : Promise.resolve([]),
      includeTotals
        ? prisma.studySession.groupBy({
            by: ["subjectId"],
            where: { ...totalsWhere, durationSeconds: 0 },
            _sum: { durationMinutes: true },
          })
        : Promise.resolve([]),
    ]);

    const totals = new Map<number | null, number>();
    if (includeTotals && subjects.length) {
      for (const row of currentTotals) totals.set(row.subjectId, row._sum.durationSeconds ?? 0);
      for (const row of legacyTotals) totals.set(row.subjectId, (totals.get(row.subjectId) ?? 0) + (row._sum.durationMinutes ?? 0) * 60);
    }

    const enriched = subjects.map((sub) => {
      const todaySeconds = sub.sessions.reduce((acc: number, session) => {
        // Both ended sessions and active (unended) sessions contribute their
        // stored durationSeconds — active sessions keep endedAt = NULL between
        // flushes now, so their flushed progress must still count.
        return acc + (session.durationSeconds || (session.durationMinutes * 60) || 0);
      }, 0);

      return {
        id: sub.id,
        name: sub.name,
        code: sub.code,
        examBoard: sub.examBoard,
        level: sub.level,
        color: sub.color,
        syllabusNote: sub.syllabusNote,
        createdAt: sub.createdAt,
        lastCompiledAt: sub.lastCompiledAt,
        nodesCount: sub._count?.nodes || 0,
        todaySeconds,
        ...(includeTotals ? { totalSeconds: totals.get(sub.id) ?? 0 } : {}),
      };
    });

    return NextResponse.json(enriched, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET subjects error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const body = await req.json();
    if (!body.name || !body.code) {
      return NextResponse.json(
        { error: "Subject name and code are required" },
        { status: 400 }
      );
    }

    const cleanCode = String(body.code).trim().toUpperCase();
    const cleanName = String(body.name).trim();
    const cleanExamBoard = String(body.examBoard || "CAIE").trim().toUpperCase();
    const cleanLevel = String(body.level || "A-Level").trim();
    const cleanColor = String(body.color || "#8B5CF6").trim();
    const cleanSyllabusNote = body.syllabusNote ? String(body.syllabusNote).trim().slice(0, 2000) : null;

    const result = await executionTransaction(userId, async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { username: true },
      });

      const subject = await tx.subject.upsert({
        where: {
          userId_code: { userId, code: cleanCode },
        },
        create: {
          userId,
          name: cleanName,
          code: cleanCode,
          examBoard: cleanExamBoard,
          level: cleanLevel,
          color: cleanColor,
          syllabusNote: cleanSyllabusNote,
          archivedAt: null,
        },
        update: {
          name: cleanName,
          examBoard: cleanExamBoard,
          level: cleanLevel,
          color: cleanColor,
          syllabusNote: cleanSyllabusNote,
          archivedAt: null,
        },
      });

      // Synchronously provision all 48 constellation skeleton nodes
      const nodePayloads = SKELETON_NODES.map((node) => ({
        subjectId: subject.id,
        nodeId: node.id,
        tier: node.tier,
        title: `${cleanName} - ${node.label}`,
        description: node.description,
        difficulty: Math.min(5, Math.max(1, Math.ceil(node.tier / 2))),
        spAward: node.tier <= 3 ? 1 : node.tier <= 5 ? 2 : node.tier <= 7 ? 3 : node.tier <= 9 ? 4 : 0,
        progress: 0.0,
        isMastered: false,
      }));

      await tx.subjectNode.createMany({
        data: nodePayloads,
        skipDuplicates: true,
      });

      return { subject, username: user?.username };
    });

    if (result.username) {
      try {
        revalidateTag(`user-${result.username.toLowerCase()}`, "max");
        revalidateTag(`profile-stats-${result.username.toLowerCase()}`, "max");
      } catch {}
    }

    return NextResponse.json(
      {
        ...result.subject,
        nodesCount: SKELETON_NODES.length,
        todaySeconds: 0,
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("POST subject error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
