import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { invalidateRankingsCache } from "@/lib/cache-service";
import { revalidateTag } from "next/cache";
import { durablePlanner } from "@/lib/planner/v2/server/web";
import { DurablePlannerError } from "@/lib/planner/v2/server/database";
import { StudySessionTransitionV2Schema } from "@/lib/planner/v2/contracts";
import { nextPage, pageLimit } from "@/lib/pagination";

const startSessionSchema = z.object({
  questId: z.number().int().optional(),
  subjectId: z.number().int().optional(),
  initialSeconds: z.number().int().min(0).optional(),
  executionProtocol: z.literal(2).optional(),
  clientSessionKey: z.string().uuid().optional(),
  startedAt: z.string().datetime().optional(),
  expectedOwnerId: z.number().int().positive().optional(),
});

const endSessionSchema = z.object({
  id: z.number().int(),
  durationMinutes: z.number().int().min(0),
  durationSeconds: z.number().int().min(0).optional(),
  breakSeconds: z.number().int().min(0).optional(),
  questId: z.number().int().optional(),
  completeQuest: z.boolean().optional(),
  final: z.boolean().optional(),
  endedAt: z.string().datetime().optional(),
});

function invalidateSessionViews(userId: number) {
  invalidateRankingsCache();
  try {
    after(async () => {
      try {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
        if (user?.username) {
          revalidateTag(`user-${user.username.toLowerCase()}`, "max");
          revalidateTag(`profile-stats-${user.username.toLowerCase()}`, "max");
        }
      } catch { /* Cache refresh cannot invalidate a committed settlement. */ }
    });
  } catch { /* Direct route tests have no Next.js request lifecycle. */ }
}

/** A student's finished sessions, newest first, a page at a time. It reads the (userId, startedAt) index, and costs the same at any history size. */
async function listRecentSessions(req: NextRequest, userId: number) {
  const limit = pageLimit(req.nextUrl.searchParams, 50);
  const cursor = req.nextUrl.searchParams.get("cursor");
  if (limit === null || limit === "invalid" || (cursor !== null && !/^\d{1,10}$/.test(cursor))) return NextResponse.json({ error: "Invalid session" }, { status: 400 });
  const rows = await prisma.studySession.findMany({
    where: { userId, endedAt: { not: null } },
    select: { id: true, startedAt: true, endedAt: true, durationMinutes: true, durationSeconds: true, breakSeconds: true, focusRate: true,
      subject: { select: { name: true, color: true } }, quest: { select: { title: true } } },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: Number(cursor) }, skip: 1 } : {}),
  });
  const { page, nextCursor } = nextPage(rows, limit);
  return NextResponse.json({
    sessions: page.map(row => ({ id: row.id, startedAt: row.startedAt, endedAt: row.endedAt, durationSeconds: row.durationSeconds > 0 ? row.durationSeconds : row.durationMinutes * 60,
      breakSeconds: row.breakSeconds || 0, focusRate: row.focusRate, subjectName: row.subject?.name ?? null, subjectColor: row.subject?.color ?? null, questTitle: row.quest?.title ?? null })),
    nextCursor,
  });
}

/** Restore an owned authoritative timer after refresh/client takeover. */
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = req.nextUrl.searchParams.get("expectedOwnerId");
  if (owner !== null && Number(owner) !== session.userId) return NextResponse.json({ error: "ACCOUNT_CHANGED", message: "Sign in to the original account to sync this saved session." }, { status: 409 });
  if (!req.nextUrl.searchParams.has("id")) return listRecentSessions(req, session.userId);
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid session" }, { status: 400 });
  try {
    const record = await durablePlanner().sessions.restore(session.userId, id);
    if (!req.nextUrl.searchParams.has("receipt")) return NextResponse.json(record);
    const xp = record.endedAt ? await prisma.xpLedger.aggregate({
      where: { userId: session.userId, reason: "FOCUS_SESSION", metadata: { path: ["sessionId"], equals: id } },
      _sum: { amount: true },
    }) : null;
    return NextResponse.json({ ...record, xp: xp?._sum.amount ?? 0 });
  }
  catch (error) {
    if (error instanceof DurablePlannerError) return NextResponse.json({ error: error.detail.code, detail: error.detail }, { status: 404 });
    return NextResponse.json({ error: "SAVE_FAILED" }, { status: 503 });
  }
}

/**
 * POST /api/sessions
 * Start a new study session (optionally linked to a quest). When the client
 * has already accumulated focus seconds before the row existed (lazy start),
 * initialSeconds backdates the session's startedAt so the server-side
 * wall-clock clamp never truncates legitimate carried-over time.
 */
export async function POST(req: NextRequest) {
  try {
    const authSession = await getSession(req);
    if (!authSession) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = authSession.userId;

    const body = await req.json();
    const validation = startSessionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validation.error.format() },
        { status: 400 }
      );
    }

    const { questId, subjectId, initialSeconds, executionProtocol, clientSessionKey, startedAt, expectedOwnerId } = validation.data;
    if (expectedOwnerId !== undefined && expectedOwnerId !== userId) return NextResponse.json({ error: "ACCOUNT_CHANGED", message: "Sign in to the original account to sync this saved session." }, { status: 409 });
    if (Boolean(clientSessionKey) !== Boolean(startedAt)) return NextResponse.json({ error: "A timer identity and start time are required together." }, { status: 400 });
    const identity = clientSessionKey && startedAt ? { clientSessionKey, startedAt } : undefined;
    if (questId) {
      // Read the V2 marker without requiring its column on an older deployment.
      // This still protects adopted work even if V2 admission is disabled.
      const [linked] = await prisma.$queryRaw<Array<{ plannedMinutes: number | null }>>`
        SELECT (to_jsonb(q)->>'plannedMinutes')::int AS "plannedMinutes"
        FROM public."Quest" AS q WHERE id=${questId} AND "userId"=${userId}
      `;
      if (linked?.plannedMinutes !== null && linked?.plannedMinutes !== undefined) {
        if (executionProtocol !== 2) return NextResponse.json({ error: "PLANNER_EXECUTION_PROTOCOL_REQUIRED", message: "Update this client before starting this plan's work." }, { status: 409 });
        const execution = identity ? await durablePlanner().sessions.start(userId, questId, identity, subjectId) : await durablePlanner().sessions.start(userId, questId);
        return NextResponse.json({ id: execution.sessionId, userId, questId, subjectId: subjectId ?? null,
          durationMinutes: Math.floor(execution.acceptedFocusSeconds / 60), durationSeconds: execution.acceptedFocusSeconds,
          startedAt: execution.startedAt, execution }, { status: 201 });
      }
    }

    if (identity) return NextResponse.json(await durablePlanner().sessions.startLegacy(userId, questId, subjectId, identity, executionProtocol === 2), { status: 201 });

    // Execute atomic PostgreSQL start_study_session RPC
    const rows = await prisma.$queryRaw<
      [{ start_study_session: { id: number; userId: number; questId: number | null; subjectId: number | null; durationMinutes: number; durationSeconds: number; focusRate: number; startedAt: string } }]
    >`
      SELECT public.start_study_session(
        ${userId},
        ${questId ?? null},
        ${subjectId ?? null},
        ${initialSeconds ?? 0}
      ) AS start_study_session
    `;

    const session = rows[0]?.start_study_session;
    return NextResponse.json(session, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof DurablePlannerError) return NextResponse.json({ error: error.detail.code, detail: error.detail }, { status: 409 });
    console.error("POST /api/sessions error:", error);
    // S5: map RPC ownership rejections to clean 4xx (cross-user quest/subject).
    const msg = error instanceof Error ? error.message : "";
    if (/unauthorized|not found/i.test(msg)) {
      return NextResponse.json(
        { error: "Quest or subject not found or unauthorized" },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/sessions
 * Heartbeat / final settlement. ALL session + quest + node + progression
 * mutations happen inside a single atomic PostgreSQL RPC
 * (settle_study_session_atomic): session duration (exact delta accounting),
 * quest completion (with early/GateKey/streak modifiers and HP heal),
 * syllabus node progress, XP/Sylph progression, ledgers, and system messages.
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    if (body?.expectedOwnerId !== undefined && body.expectedOwnerId !== session.userId)
      return NextResponse.json({ error: "ACCOUNT_CHANGED", message: "Sign in to the original account to sync this saved session." }, { status: 409 });
    if (body?.executionTransition) {
      const transition = StudySessionTransitionV2Schema.safeParse(body.executionTransition);
      if (!transition.success) return NextResponse.json({ error: "INVALID_OUTPUT", message: "Invalid versioned timer transition." }, { status: 400 });
      const result = await durablePlanner().sessions.transition(session.userId, transition.data);
      invalidateSessionViews(session.userId);
      return NextResponse.json({ ...result.settlement, execution: result.execution, durationSeconds: result.execution.acceptedFocusSeconds,
        breakSeconds: result.execution.acceptedBreakSeconds }, { status: 200 });
    }
    const validation = endSessionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validation.error.format() },
        { status: 400 }
      );
    }

    const { id, durationMinutes, durationSeconds, breakSeconds, questId, completeQuest, final, endedAt } = validation.data;
    const claimedSeconds = durationSeconds ?? durationMinutes * 60;

    // ─── S4: SETTLE-CYCLE FLOOD GUARD ──────────────────────────
    // The settle RPC grants a small wall-clock grace (+60s), so a rapid
    // start→settle→start→settle loop could farm XP. Cap final settlements to
    // 6 per rolling 60 seconds per user (real studying never trips this).
    if (final === true && !endedAt) {
      const recentSettles = await prisma.studySession.count({
        where: {
          userId: session.userId,
          endedAt: { gte: new Date(Date.now() - 60_000) },
          NOT: { id },
        },
      }).catch(() => 0);
      if (recentSettles >= 6) {
        return NextResponse.json(
          { error: "Too many session settlements. Please wait a moment." },
          { status: 429, headers: { "Retry-After": "30" } }
        );
      }
    }

    const rpcResult = await durablePlanner().sessions.settleLegacy(session.userId, {
      id, focus: claimedSeconds, breaks: breakSeconds ?? 0, questId,
      complete: completeQuest === true, final: final === true, ...(endedAt ? { endedAt } : {}),
    });
    invalidateSessionViews(session.userId);

    // Respond immediately with the RPC result — no trailing re-read.
    return NextResponse.json(
      {
        ...rpcResult,
        questCompletedNow: rpcResult.questCompleted,
        weeklyAwarded: rpcResult.weeklyAwarded,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof Error && /Too many session settlements/.test(error.message)) return NextResponse.json({ error: error.message }, { status: 429, headers: { "Retry-After": "30" } });
    if (error instanceof Error && /Session not found/.test(error.message)) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    if (error instanceof DurablePlannerError) return NextResponse.json({ error: error.detail.code, detail: error.detail }, { status: 409 });
    if (error instanceof Error && /PLANNER_(EXECUTION_PROTOCOL_REQUIRED|EXPLICIT_STOP_REQUIRED)/.test(error.message))
      return NextResponse.json({ error: "PLANNER_EXECUTION_PROTOCOL_REQUIRED", message: "Reload or update this client to continue this plan's timer." }, { status: 409 });
    console.error("PATCH /api/sessions error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
