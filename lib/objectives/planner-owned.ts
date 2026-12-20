import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

export const PLANNER_REVIEW_CODE = "PLANNER_REVIEW_REQUIRED";
// The board shows the same sentence client-side.
export const PLANNER_REVIEW_MESSAGE = "This belongs to a study plan. Change it in the Planner.";

/** 409 for any change the Planner has to review. Keeps the message only for the default code. */
export function plannerConflictResponse(code: string = PLANNER_REVIEW_CODE, status = 409) {
  return NextResponse.json(
    { error: code, ...(code === PLANNER_REVIEW_CODE ? { message: PLANNER_REVIEW_MESSAGE } : {}) },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

// "Planner-owned" has one definition: a quest is owned when it is linked to a plan or carries
// planned minutes; a goal when a plan targets it or any of its quests is owned.
export const plannerQuestSelect = { plannedMinutes: true, plannerLink: { select: { id: true } } } satisfies Prisma.QuestSelect;
export const plannerGoalSelect = { plannerPlans: { select: { id: true }, take: 1 } } satisfies Prisma.GoalSelect;

type QuestFields = { plannedMinutes: number | null; plannerLink?: unknown };

export const isPlannerQuest = (quest: QuestFields) => quest.plannerLink != null || quest.plannedMinutes != null;
export const isPlannerGoal = (goal: { plannerPlans?: unknown[]; quests: QuestFields[] }) =>
  (goal.plannerPlans?.length ?? 0) > 0 || goal.quests.some(isPlannerQuest);

export const plannerQuestWhere: Prisma.QuestWhereInput = { OR: [{ plannerLink: { isNot: null } }, { plannedMinutes: { not: null } }] };
export const plannerGoalWhere: Prisma.GoalWhereInput = { OR: [{ plannerPlans: { some: {} } }, { quests: { some: plannerQuestWhere } }] };
