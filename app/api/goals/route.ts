import { executionTransaction } from "@/lib/execution-coordination";
import { NextRequest, NextResponse } from "next/server";
import { assertNoPlannerGoals, deleteUnlinkedGoals, isPlannerConflict } from "@/lib/planner/server/mutation-guards";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import {
  GOAL_COLOR_TOKENS,
  isGoalColorToken,
  targetDateToUtc,
  targetDateToWeeks,
} from "@/lib/goal-theme";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const PLANNER_MESSAGE = "The Planner manages this plan. Review it in the Planner first.";

const createGoalSchema = z.object({
  title: z.string().trim().min(1, "Goal title is required").max(200),
  description: z.string().optional(),
  targetWeeks: z.number().int().min(1).max(52).optional(),
  effortLevel: z.enum(["RELAXED", "NORMAL", "INTENSE", "EXTREME"]).default("NORMAL"),
  targetDate: z.string().optional(),
  color: z.enum(GOAL_COLOR_TOKENS).optional(),
});

const deleteGoalsSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(100),
});

/**
 * GET /api/goals
 * List all goals for the authenticated user.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const goals = await prisma.goal.findMany({
      where: { userId: session.userId },
      include: {
        quests: {
          select: {
            id: true,
            title: true,
            status: true,
            xpReward: true,
            requiredMinutes: true,
            scheduledFor: true,
            plannedMinutes: true,
            plannerLink: { select: { id: true } },
          },
        },
        plannerPlans: { select: { id: true }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    });

    // The planner relations only answer "is this goal planned?"; they are not part of the response.
    const body = goals.map(({ plannerPlans, ...goal }) => ({
      ...goal,
      isPlanned: (plannerPlans?.length ?? 0) > 0 || goal.quests.some(quest => quest.plannerLink != null || quest.plannedMinutes != null),
      quests: goal.quests.map(({ plannerLink, plannedMinutes, ...quest }) => {
        void plannerLink;
        void plannedMinutes;
        return quest;
      }),
    }));

    return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * POST /api/goals
 * Create a new study goal. In the future, this will trigger the AI agent
 * to generate quests. For now, it creates the goal and returns it.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const body = await req.json();
    const validation = createGoalSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validation.error.format() },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { title, description, targetWeeks, effortLevel, targetDate, color } = validation.data;

    let effectiveTargetWeeks = targetWeeks;
    let effectiveTargetDate: Date | null = null;

    // Exact deadline support: store the representational UTC midnight of the
    // chosen YYYY-MM-DD and derive the legacy week count from it.
    if (targetDate) {
      try {
        effectiveTargetDate = targetDateToUtc(targetDate);
        effectiveTargetWeeks = targetDateToWeeks(effectiveTargetDate);
      } catch {
        return NextResponse.json(
          { error: "Invalid targetDate. Expected YYYY-MM-DD." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    const goal = await executionTransaction(session.userId, tx => tx.goal.create({
      data: {
        userId: session.userId,
        title,
        description: description || null,
        targetWeeks: effectiveTargetWeeks ?? 4,
        effortLevel,
        targetDate: effectiveTargetDate,
        color: isGoalColorToken(color) ? color : "EMERALD",
      },
    }));

    // Create a system message confirming the goal
    await prisma.systemMessage.create({
      data: {
        userId: session.userId,
        content: `**New Goal Detected**\n\nObjective: "${title}"\nTimeline: ${effectiveTargetWeeks ?? 4} weeks${effectiveTargetDate ? `\nDeadline: ${effectiveTargetDate.toISOString().slice(0, 10)}` : ""}\nEffort Level: ${effortLevel}\n\nSylvie has registered your objective. Talk to Sylvie in the chat to generate and schedule quests for this goal!`,
        type: "SYSTEM",
      },
    });

    return NextResponse.json(goal, { status: 201, headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * DELETE /api/goals
 * Bulk delete goals for the authenticated user.
 * Expects { ids: number[] } in the body.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const parsed = deleteGoalsSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid IDs provided" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const { ids } = parsed.data;

    const guarded = await deleteUnlinkedGoals(session.userId, ids);
    if (guarded) return NextResponse.json({ success: true, count: guarded.goals }, { headers: NO_STORE_HEADERS });
    await assertNoPlannerGoals(session.userId, ids);
    // Since onDelete: Cascade is NOT fully reliable across all database wrappers, 
    // it's a good practice to delete quests associated with the goals first (if needed).
    // Let's delete the quests first to be safe, then the goals.
    await executionTransaction(session.userId, tx => tx.quest.deleteMany({
      where: {
        userId: session.userId,
        goalId: { in: ids },
      },
    }));

    const result = await executionTransaction(session.userId, tx => tx.goal.deleteMany({
      where: {
        userId: session.userId,
        id: { in: ids },
      },
    }));

    return NextResponse.json({ success: true, count: result.count }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (isPlannerConflict(error)) return NextResponse.json({ error: "PLANNER_REVIEW_REQUIRED", message: PLANNER_MESSAGE }, { status: 409, headers: NO_STORE_HEADERS });
    console.error("Failed to bulk delete goals:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
