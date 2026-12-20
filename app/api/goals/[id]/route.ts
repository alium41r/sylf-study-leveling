import { executionTransaction } from "@/lib/execution-coordination";
import { NextRequest, NextResponse } from "next/server";
import { assertNoPlannerGoals, isPlannerConflict, manualPlannerGoal } from "@/lib/planner/server/mutation-guards";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import {
  GOAL_COLOR_TOKENS,
  isGoalColorToken,
  targetDateToUtc,
  targetDateToWeeks,
} from "@/lib/goal-theme";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";

const updateGoalSchema = z.object({
  title: z.string().trim().min(1, "Goal title is required").max(200).optional(),
  description: z.string().optional(),
  targetWeeks: z.number().int().min(1).max(52).optional(),
  effortLevel: z.enum(["RELAXED", "NORMAL", "INTENSE", "EXTREME"]).optional(),
  status: z.enum(["ACTIVE", "COMPLETED", "FAILED"]).optional(),
  targetDate: z.string().nullable().optional(),
  color: z.enum(GOAL_COLOR_TOKENS).optional(),
});

type RouteParams = { params: Promise<{ id: string }> };

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const PLANNER_MESSAGE = "The Planner manages this plan. Review it in the Planner first.";

/**
 * GET /api/goals/[id]
 * Get a single goal with all its quests.
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }
    const goalId = parseStrictPositiveInt(id);
    if (goalId === null) {
      return NextResponse.json({ error: "Invalid goal ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const goal = await prisma.goal.findFirst({
      where: {
        id: goalId,
        userId: session.userId,
      },
      include: {
        quests: {
          orderBy: { scheduledFor: "asc" },
        },
      },
    });

    if (!goal) {
      return NextResponse.json({ error: "Goal not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json(goal, { status: 200, headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * PATCH /api/goals/[id]
 * Update a goal's fields (title, effort, status, etc.)
 */
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }
    const goalId = parseStrictPositiveInt(id);
    if (goalId === null) {
      return NextResponse.json({ error: "Invalid goal ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const parsedBody = await readJsonBody(req, { headers: NO_STORE_HEADERS });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const validation = updateGoalSchema.safeParse(parsedBody.data);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validation.error.format() },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // Verify ownership
    const existing = await prisma.goal.findFirst({
      where: { id: goalId, userId: session.userId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Goal not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const dataToUpdate: Record<string, unknown> = { ...validation.data };
    delete dataToUpdate.targetDate;

    // Exact deadline editing: store representational UTC midnight of the
    // chosen date and keep the legacy week count in sync.
    if (validation.data.targetDate !== undefined) {
      if (validation.data.targetDate === null) {
        dataToUpdate.targetDate = null;
      } else {
        try {
          const parsed = targetDateToUtc(validation.data.targetDate);
          dataToUpdate.targetDate = parsed;
          dataToUpdate.targetWeeks = validation.data.targetWeeks ?? targetDateToWeeks(parsed);
        } catch {
          return NextResponse.json(
            { error: "Invalid targetDate. Expected YYYY-MM-DD." },
            { status: 400, headers: NO_STORE_HEADERS }
          );
        }
      }
    }

    if (dataToUpdate.color !== undefined && !isGoalColorToken(dataToUpdate.color)) {
      return NextResponse.json({ error: "Invalid color token." }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const updated = await manualPlannerGoal(session.userId, goalId, dataToUpdate) ?? await executionTransaction(session.userId, tx => tx.goal.update({
      where: { id: goalId },
      data: dataToUpdate,
    }));

    return NextResponse.json(updated, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (isPlannerConflict(error)) return NextResponse.json({ error: "PLANNER_REVIEW_REQUIRED", message: PLANNER_MESSAGE }, { status: 409, headers: NO_STORE_HEADERS });
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * DELETE /api/goals/[id]
 * Delete a goal. Its quests are kept and become standalone (the Goal relation
 * is ON DELETE SET NULL); use POST /api/objectives/bulk to delete them as well.
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }
    const goalId = parseStrictPositiveInt(id);
    if (goalId === null) {
      return NextResponse.json({ error: "Invalid goal ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Verify ownership
    const existing = await prisma.goal.findFirst({
      where: { id: goalId, userId: session.userId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Goal not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    await assertNoPlannerGoals(session.userId, [goalId]);
    await executionTransaction(session.userId, tx => tx.goal.delete({ where: { id: goalId } }));

    return NextResponse.json({ message: "Goal abandoned" }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (isPlannerConflict(error)) return NextResponse.json({ error: "PLANNER_REVIEW_REQUIRED", message: PLANNER_MESSAGE }, { status: 409, headers: NO_STORE_HEADERS });
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
