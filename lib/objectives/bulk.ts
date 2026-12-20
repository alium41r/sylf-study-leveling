import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { BulkRequest, BulkResponse } from "@/app/goals/board/types";

const PLANNER_MESSAGE = "The Planner manages this plan. Review it in the Planner first.";

export class BulkError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}
export const plannerReviewMessage = PLANNER_MESSAGE;

const ids = z.array(z.number().int().positive()).max(1000).transform(list => [...new Set(list)]);

export const bulkRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("delete"),
    goalIds: ids,
    questIds: ids,
    goalQuests: z.enum(["delete", "keep"]),
  }).refine(value => value.goalIds.length + value.questIds.length > 0, { message: "Select at least one goal or quest." }),
  z.strictObject({
    action: z.literal("move"),
    questIds: ids.refine(list => list.length > 0, { message: "Select at least one quest." }),
    goalId: z.number().int().positive().nullable(),
  }),
]);

// A quest is Planner-owned when it is linked to a plan or carries planned minutes.
const plannerQuest: Prisma.QuestWhereInput = { OR: [{ plannerLink: { isNot: null } }, { plannedMinutes: { not: null } }] };
const plannerGoal: Prisma.GoalWhereInput = {
  OR: [{ plannerPlans: { some: {} } }, { quests: { some: plannerQuest } }],
};

/** Runs inside the caller's executionTransaction; every read and write is scoped by userId. */
export async function applyBulk(tx: Prisma.TransactionClient, userId: number, request: BulkRequest): Promise<BulkResponse> {
  return request.action === "delete" ? bulkDelete(tx, userId, request) : bulkMove(tx, userId, request);
}

async function bulkDelete(tx: Prisma.TransactionClient, userId: number, request: Extract<BulkRequest, { action: "delete" }>): Promise<BulkResponse> {
  const skipped = { goalIds: [] as number[], questIds: [] as number[] };

  const protectedGoals = request.goalIds.length
    ? await tx.goal.findMany({ where: { userId, id: { in: request.goalIds }, ...plannerGoal }, select: { id: true } })
    : [];
  skipped.goalIds = protectedGoals.map(goal => goal.id);
  const ownedGoals = request.goalIds.length
    ? await tx.goal.findMany({ where: { userId, id: { in: request.goalIds }, NOT: { id: { in: skipped.goalIds } } }, select: { id: true } })
    : [];
  const goalIds = ownedGoals.map(goal => goal.id);

  const selected = request.questIds.length
    ? await tx.quest.findMany({ where: { userId, id: { in: request.questIds } }, select: { id: true, goalId: true } })
    : [];
  const protectedSelected = selected.length
    ? await tx.quest.findMany({ where: { userId, id: { in: selected.map(quest => quest.id) }, ...plannerQuest }, select: { id: true } })
    : [];
  skipped.questIds = protectedSelected.map(quest => quest.id);
  const protectedSet = new Set(skipped.questIds);

  const doomed = new Set(selected.filter(quest => !protectedSet.has(quest.id)).map(quest => quest.id));
  if (request.goalQuests === "delete" && goalIds.length) {
    const children = await tx.quest.findMany({ where: { userId, goalId: { in: goalIds } }, select: { id: true } });
    for (const child of children) doomed.add(child.id);
  } else if (goalIds.length) {
    await tx.quest.updateMany({ where: { userId, goalId: { in: goalIds }, id: { notIn: [...doomed] } }, data: { goalId: null } });
  }

  const quests = doomed.size ? await tx.quest.deleteMany({ where: { userId, id: { in: [...doomed] } } }) : { count: 0 };
  const goals = goalIds.length ? await tx.goal.deleteMany({ where: { userId, id: { in: goalIds } } }) : { count: 0 };
  return { goals: goals.count, quests: quests.count, skipped };
}

async function bulkMove(tx: Prisma.TransactionClient, userId: number, request: Extract<BulkRequest, { action: "move" }>): Promise<BulkResponse> {
  const target = request.goalId;
  if (target !== null) {
    const goal = await tx.goal.findFirst({ where: { id: target, userId }, select: { id: true } });
    if (!goal) throw new BulkError(404, "NOT_FOUND", "That goal no longer exists.");
    if (await tx.goal.findFirst({ where: { id: target, userId, ...plannerGoal }, select: { id: true } })) {
      throw new BulkError(409, "PLANNER_REVIEW_REQUIRED", PLANNER_MESSAGE);
    }
  }

  const owned = await tx.quest.findMany({ where: { userId, id: { in: request.questIds } }, select: { id: true, goalId: true } });
  const blocked = owned.length
    ? await tx.quest.findMany({ where: { userId, id: { in: owned.map(quest => quest.id) }, ...plannerQuest }, select: { id: true } })
    : [];
  const blockedSet = new Set(blocked.map(quest => quest.id));
  const movable = owned.filter(quest => !blockedSet.has(quest.id) && quest.goalId !== target).map(quest => quest.id);

  const moved = movable.length ? await tx.quest.updateMany({ where: { userId, id: { in: movable } }, data: { goalId: target } }) : { count: 0 };
  return { goals: 0, quests: moved.count, skipped: { goalIds: [], questIds: [...blockedSet] } };
}
