// The dashboard. Four parts, each with its own job and its own reads: where you stand (with the greeting at its head), your World, what there is to do, and
// who is around. With room they sit two by two, set apart by air and one hairline, with no surface around any of them. A portrait tablet pairs progress with
// the island and runs the rest in one column, and a phone is one column with the next thing to do first. The way into a session is the hub: one button
// on the hairline at the middle, where the four parts meet. This file only arranges them and owns the actions
// that leave the page. Each part is memoised and reads its own data, so one read answering renders one part.
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { ContentReveal, Divider, SkeletonBox, SkeletonLine, SkeletonRow, Stack, useDeferredLoading, useNotice, useTheme } from "@sylf/design-system";
import type { CompleteQuestMutationPayload, GoalDetail, Quest } from "@sylf/backend";
import { useLiveBackend, describeFailureText, useHomeNavigation, useSessionState, useStudySession, useEnterFocus, RESOURCE_KEYS, useMutationSync } from "../../todayShell";
import { useHomeResult } from "../../data";
import type { Objective, TodayView } from "../../data/contracts";
import { greetingFor, pickNext, plannedMinutes } from "../../format";
import { FailedPage, HomePage, useHomeContentWidth } from "../../HomePage";
import { Header } from "./TodayHeader";
import { TodayHub } from "./TodayHub";
import { TodayObjectives } from "./TodayObjectives";
import { TodayProgress } from "./TodayProgress";
import { TodaySocial } from "./TodaySocial";
import { TodayWorld } from "./TodayWorld";
import { GRID_FLEX, islandBox, todayLayout, type TodayLayout } from "./todayLayout";
import { skyAt } from "./todaySky";
import { useDashboardLive } from "./useDashboardLive";

const NO_ENTRIES: never[] = [];

/** Shaped 2x2 / paired / stack dashboard skeleton mirroring TodayDestination's real layout. */
function TodaySkeleton({ layout, gap, columnGap, island, header }: { layout: TodayLayout; gap: number; columnGap: number; island: { width: number; height: number }; header: ReactNode }) {
  const { color, space } = useTheme();
  const { visible } = useDeferredLoading(true);
  if (!visible) return <View style={{ gap }}>{header}</View>;

  const column = { minWidth: 0 } as const;
  const progressSkeleton = (
    <Stack gap="lg">
      <SkeletonLine width="34%" variant="heading" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space.xxl, rowGap: space.lg }}>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: space.sm }}>
          <SkeletonLine width="32%" variant="caption" />
          <SkeletonBox width="44%" height={36} radius="sm" />
          <SkeletonBox width="100%" height={6} radius="xs" />
        </View>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: space.sm }}>
          <SkeletonLine width="46%" variant="caption" />
          <SkeletonBox width="48%" height={36} radius="sm" />
          <SkeletonBox width="90%" height={6} radius="xs" />
        </View>
      </View>
      <Divider />
      <View style={{ flexDirection: "row", gap: space.xl }}>
        <SkeletonBox width={68} height={32} radius="sm" />
        <SkeletonBox width={82} height={32} radius="sm" />
        <SkeletonBox width={64} height={32} radius="sm" />
      </View>
    </Stack>
  );
  const worldSkeleton = <SkeletonBox width="100%" height={island.height} radius="lg" />;
  const hubSkeleton = (
    <View style={{ justifyContent: "center", alignItems: "center" }}>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "50%" }}><Divider /></View>
      <View style={{ backgroundColor: color.ground, paddingHorizontal: space.md }}>
        <SkeletonBox width={140} height={36} radius="full" />
      </View>
    </View>
  );
  const objectivesSkeleton = (
    <Stack gap="md">
      <SkeletonLine width="32%" variant="heading" />
      <SkeletonRow lines={2} trailing />
      <SkeletonRow lines={2} trailing />
      <SkeletonRow lines={2} trailing />
    </Stack>
  );
  const socialSkeleton = (
    <Stack gap="md">
      <SkeletonLine width="28%" variant="heading" />
      <SkeletonRow avatar avatarSize={36} lines={2} />
      <SkeletonRow avatar avatarSize={36} lines={2} />
    </Stack>
  );

  return (
    <View testID="today-skeleton" aria-label="Loading" style={{ gap }}>
      {layout === "grid" ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: columnGap }}>
            <View style={[column, { flex: GRID_FLEX.left, gap: space.xl }]}>{header}{progressSkeleton}</View>
            <View style={[column, { flex: GRID_FLEX.right }]}>{worldSkeleton}</View>
          </View>
          {hubSkeleton}
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: columnGap }}>
            <View style={[column, { flex: GRID_FLEX.left }]}>{objectivesSkeleton}</View>
            <View style={[column, { flex: GRID_FLEX.right }]}>{socialSkeleton}</View>
          </View>
        </>
      ) : layout === "paired" ? (
        <>
          {header}
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: columnGap }}>
            <View style={[column, { flex: 1 }]}>{progressSkeleton}</View>
            <View style={{ width: island.width }}>{worldSkeleton}</View>
          </View>
          {hubSkeleton}
          <View style={column}>{objectivesSkeleton}</View>
          <Divider />
          <View style={column}>{socialSkeleton}</View>
        </>
      ) : (
        <>
          {header}
          {hubSkeleton}
          <View style={column}>{objectivesSkeleton}</View>
          <Divider />
          <View style={column}>{progressSkeleton}</View>
          <Divider />
          <View style={column}>{worldSkeleton}</View>
          <Divider />
          <View style={column}>{socialSkeleton}</View>
        </>
      )}
    </View>
  );
}

export function TodayDestination() {
  const { space } = useTheme();
  const navigation = useHomeNavigation();
  const session = useStudySession();
  const enter = useEnterFocus();
  const backend = useLiveBackend();
  const notice = useNotice();
  const result = useHomeResult("today");
  const now = useMemo(() => new Date(), []);
  const { active } = useSessionState();
  const live = useDashboardLive();
  const width = useHomeContentWidth(true);
  const sync = useMutationSync();
  const seenConflictId = useRef<string | null>(null);
  const today = result?.data;
  const hadTodayOnMount = useRef(Boolean(today));
  const greeting = greetingFor(now.getHours());
  const date = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

  useEffect(() => {
    const conflict = sync.recentConflict;
    if (!conflict || conflict.id === seenConflictId.current) return;
    seenConflictId.current = conflict.id;
    notice(conflict.message);
  }, [notice, sync.recentConflict]);

  const pendingQuestIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of sync.items) {
      if (item.kind !== "complete_quest") continue;
      const questId = (item.payload as CompleteQuestMutationPayload | null)?.id;
      if (typeof questId === "number") ids.add(questId);
    }
    return ids;
  }, [sync.items]);

  const rawObjectives = today?.objectives ?? NO_ENTRIES;
  // Annotate queued quest completions with a calm provisional cue (never fabricating XP locally).
  const objectives = useMemo(() => {
    if (pendingQuestIds.size === 0) return rawObjectives;
    const tag = sync.offline ? "Saved offline" : "Syncing";
    return rawObjectives.map((objective) => {
      if (objective.questId === undefined || !pendingQuestIds.has(objective.questId)) return objective;
      return { ...objective, detail: objective.detail ? `${objective.detail} · ${tag}` : tag };
    });
  }, [pendingQuestIds, rawObjectives, sync.offline]);
  const entries = today?.entries ?? NO_ENTRIES;
  const planned = plannedMinutes(entries);
  const next = pickNext(entries, objectives, now.getTime());
  const nextQuest = !active && next?.kind === "quest" ? next.objective : undefined;
  const nextIsEvent = !active && next?.kind === "event";
  const sky = skyAt(now.getHours());
  const kind = active ? "session" : next?.kind ?? "ready";

  const plan = useCallback((objective?: Objective) => {
    if (objective) session.setPlan({ title: objective.title, subject: objective.subject ?? null, subjectId: objective.subjectId ?? null, questId: objective.questId ?? null });
  }, [session]);
  // "Study this" on a quest only prepares: it shows Focus with that quest chosen, so the rhythm can still be picked.
  const prepare = useCallback((objective?: Objective) => { plan(objective); navigation.select("focus"); }, [navigation, plan]);
  const calendar = useCallback(() => { navigation.setView("plan", "calendar"); navigation.select("plan"); }, [navigation]);
  const targetSettings = useCallback(() => { navigation.setView("plan", "quests"); navigation.select("plan"); }, [navigation]);
  // A quest has a subject and a title, so beginning it fills in everything Focus would ask, then goes straight into the environment.
  const onBegin = useCallback(() => { if (nextIsEvent) calendar(); else { plan(nextQuest); enter(); } }, [calendar, enter, nextIsEvent, nextQuest, plan]);
  const tick = useCallback((objective: Objective) => {
    if (!backend || !objective.completion || objective.done) return;
    const questId = objective.completion.id;
    let previousToday: TodayView | null = null;
    let previousQuestStatus = "PENDING";

    // Optimistically mark quest done across cached views (<10 ms, zero network wait). Never compute/grant XP locally.
    backend.resources.patch<TodayView>(
      RESOURCE_KEYS.homeToday,
      (current) => {
        if (!current) return current;
        previousToday = current;
        const updated = current.objectives.map((item) =>
          item.questId === questId || item.id === objective.id ? { ...item, done: true } : item,
        );
        const reordered = [...updated.filter((item) => !item.done), ...updated.filter((item) => item.done)];
        return { ...current, objectives: reordered };
      },
      { tags: ["today", "sessions", "plan"] },
    );

    const patchQuestList = (list: Quest[] | null, nextStatus: string): Quest[] | null => {
      if (!list) return list;
      return list.map((quest) => {
        if (quest.id !== questId) return quest;
        if (nextStatus === "COMPLETED") previousQuestStatus = quest.status;
        return { ...quest, status: nextStatus };
      });
    };

    backend.resources.patch<{ quests: Quest[]; goals: GoalDetail[] }>(
      RESOURCE_KEYS.planQuests,
      (current) => {
        if (!current) return current;
        return {
          quests: patchQuestList(current.quests, "COMPLETED") ?? current.quests,
          goals: current.goals.map((goal) =>
            goal.quests
              ? { ...goal, quests: goal.quests.map((q) => (q.id === questId ? { ...q, status: "COMPLETED" } : q)) }
              : goal,
          ),
        };
      },
      { tags: ["plan", "today"] },
    );
    backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsAll, (current) => patchQuestList(current, "COMPLETED"), { tags: ["plan", "today"] });
    backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsToday, (current) => patchQuestList(current, "COMPLETED"), { tags: ["plan", "today"] });

    notice(backend.connectivity.state() === "offline" ? "Quest checked — will sync when online." : "Quest done.");

    const rollback = () => {
      if (previousToday) {
        const restored = previousToday;
        backend.resources.patch<TodayView>(RESOURCE_KEYS.homeToday, () => restored, { tags: ["today", "sessions", "plan"] });
      }
      backend.resources.patch<{ quests: Quest[]; goals: GoalDetail[] }>(
        RESOURCE_KEYS.planQuests,
        (current) => {
          if (!current) return current;
          return {
            quests: patchQuestList(current.quests, previousQuestStatus) ?? current.quests,
            goals: current.goals.map((goal) =>
              goal.quests
                ? { ...goal, quests: goal.quests.map((q) => (q.id === questId ? { ...q, status: previousQuestStatus } : q)) }
                : goal,
            ),
          };
        },
        { tags: ["plan", "today"] },
      );
      backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsAll, (current) => patchQuestList(current, previousQuestStatus), { tags: ["plan", "today"] });
      backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsToday, (current) => patchQuestList(current, previousQuestStatus), { tags: ["plan", "today"] });
    };

    void backend.mutations
      .enqueue(
        "complete_quest",
        {
          id: objective.completion.id,
          plannedMinutes: objective.completion.plannedMinutes,
          executionVersion: objective.completion.executionVersion,
          title: objective.title,
        },
        { onRollback: rollback },
      )
      .catch((error) => {
        rollback();
        notice(describeFailureText(error));
      });
  }, [backend, notice]);
  const onTick = useCallback((objective: Objective) => { tick(objective); }, [tick]);

  const layout = todayLayout(width);
  const gap = layout === "grid" ? space.xxl : space.xl;
  const columnGap = layout === "grid" ? space.air : space.xl;
  const island = islandBox(layout, width, columnGap);

  const header = <Header date={date} greeting={greeting} detail={today?.summary} compact={layout === "stack"} />;
  const progress = <TodayProgress target={today?.target} onTarget={targetSettings} />;
  const world = <TodayWorld sky={sky} playing={live} height={island.height} {...(layout === "stack" ? { maxWidth: 420 } : {})} />;
  const objectivesPart = (
    <TodayObjectives
      entries={entries} objectives={objectives} allDay={today?.allDay} planned={planned} sending={false} busy={Boolean(active)}
      onTick={onTick} onStudy={prepare} onPlan={calendar}
    />
  );
  const social = <TodaySocial />;
  // On a desktop the hub's middle is the gutter between the columns, which is where the four parts meet.
  const split = useMemo(() => ({ ...GRID_FLEX, gap: columnGap }), [columnGap]);
  const hub = <TodayHub kind={kind} width={width} onBegin={onBegin} {...(layout === "grid" ? { split } : {})} />;
  const column = { minWidth: 0 } as const;

  return (
    <HomePage destination="today" live={result?.live} ready={result !== null} wide reveal={false}>
      {!result ? <TodaySkeleton layout={layout} gap={gap} columnGap={columnGap} island={island} header={header} /> : !today ? <FailedPage title={greeting} icon="today" live={result.live} /> : (
        <ContentReveal immediate={hadTodayOnMount.current}>
          <View testID="today-dashboard" {...(Platform.OS === "web" ? { dataSet: { layout } } as object : {})} style={{ gap }}>
            {layout === "grid" ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: columnGap }}>
                  <View testID="today-part-progress" style={[column, { flex: GRID_FLEX.left, gap: space.xl }]}>{header}{progress}</View>
                  <View testID="today-part-world" style={[column, { flex: GRID_FLEX.right }]}>{world}</View>
                </View>
                {hub}
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: columnGap }}>
                  <View testID="today-part-objectives" style={[column, { flex: GRID_FLEX.left }]}>{objectivesPart}</View>
                  <View testID="today-part-social" style={[column, { flex: GRID_FLEX.right }]}>{social}</View>
                </View>
              </>
            ) : layout === "paired" ? (
              <>
                {header}
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: columnGap }}>
                  <View testID="today-part-progress" style={[column, { flex: 1 }]}>{progress}</View>
                  <View testID="today-part-world" style={{ width: island.width }}>{world}</View>
                </View>
                {hub}
                <View testID="today-part-objectives" style={column}>{objectivesPart}</View>
                <Divider />
                <View testID="today-part-social" style={column}>{social}</View>
              </>
            ) : (
              <>
                {header}
                {hub}
                <View testID="today-part-objectives" style={column}>{objectivesPart}</View>
                <Divider />
                <View testID="today-part-progress" style={column}>{progress}</View>
                <Divider />
                <View testID="today-part-world" style={column}>{world}</View>
                <Divider />
                <View testID="today-part-social" style={column}>{social}</View>
              </>
            )}
          </View>
        </ContentReveal>
      )}
    </HomePage>
  );
}
