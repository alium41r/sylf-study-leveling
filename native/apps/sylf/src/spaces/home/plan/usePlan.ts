// Plan's reads. One resource per view, so each says loading, offline and failed once. A write invalidates by tag, so Today and Plan never disagree.
import { useMemo } from "react";
import type { Backend, CalendarMonth, GoalDetail, PlanEvent, PlansView, Quest, ResourceDefinition } from "@sylf/backend";
import { useLiveBackend, useOptionalResource } from "../../../shell/backend";
import {
  RESOURCE_KEYS,
  goalsResource,
  joinInFlightHomeBootstrap,
  questsAllResource,
  readFreshResourceData,
} from "../../../shell/live";
import { toLiveResult } from "../../../shell/live-result";
import { dateKey } from "./shared";

export interface MonthView { month: CalendarMonth; events: PlanEvent[]; today: string }
export interface QuestsView { quests: Quest[]; goals: GoalDetail[] }

const monthResource = (backend: Backend, year: number, month: number): ResourceDefinition<MonthView> => ({
  key: `plan-month-${year}-${month}`, tags: ["plan", "calendar", "today", "subjects"], ttlMs: 60_000,
  async load(signal) {
    // A week can run past the month's edge, so the events reach a week either side.
    const start = dateKey(new Date(year, month, -6));
    const end = dateKey(new Date(year, month + 1, 8));
    const [data, events] = await Promise.all([backend.reads.plan.month(year, month, signal), backend.reads.plan.events(start, end, signal)]);
    return { month: data, events: events.events, today: dateKey(new Date()) };
  },
});

const questsResource = (backend: Backend): ResourceDefinition<QuestsView> => ({
  key: RESOURCE_KEYS.planQuests, tags: ["plan", "today"], ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return { quests: boot.questsAll.quests, goals: boot.goals as GoalDetail[] };
    const cachedQuests = readFreshResourceData(backend, questsAllResource(backend), 60_000);
    const cachedGoals = readFreshResourceData(backend, goalsResource(backend), 60_000);
    const [quests, goals] = await Promise.all([
      cachedQuests ? Promise.resolve(cachedQuests) : backend.reads.plan.questPage(null, signal).then((page) => page.quests),
      cachedGoals ? Promise.resolve(cachedGoals as GoalDetail[]) : backend.reads.plan.goals(signal),
    ]);
    backend.resources.seedMany([
      { key: RESOURCE_KEYS.questsAll, data: quests, tags: ["plan", "today"] },
      { key: RESOURCE_KEYS.goals, data: goals, tags: ["plan"] },
    ]);
    return { quests, goals };
  },
});

const plansResource = (backend: Backend): ResourceDefinition<PlansView> => ({ key: "plan-plans", tags: ["plan"], ttlMs: 60_000, load: (signal) => backend.reads.plan.plans(signal) });

function useLive<T>(backend: Backend | null, definition: (backend: Backend) => ResourceDefinition<T>, key: string) {
  // `key` says when the definition changed.
  const resource = useMemo(() => (backend ? backend.resources.resource(definition(backend)) : null), [backend, key]);
  return toLiveResult(useOptionalResource(resource), resource);
}

export const useMonth = (year: number, month: number) => useLive(useLiveBackend(), (backend) => monthResource(backend, year, month), `${year}-${month}`);
export const useQuestsAndGoals = () => useLive(useLiveBackend(), questsResource, "quests");
export const usePlans = () => useLive(useLiveBackend(), plansResource, "plans");

/** Everything that shows planned work reads again after a change. */
export function refreshPlan(backend: Backend) {
  for (const tag of ["plan", "today", "progress", "traveller"]) backend.resources.invalidate(tag);
}
