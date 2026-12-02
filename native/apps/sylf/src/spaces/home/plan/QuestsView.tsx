// Quests and goals. Each goal is a thread with its own progress, and what belongs to none sits on its own. Subjects and the shape of a study week live
// here too, because they are what a plan is made of. A goal with a plan behind it says so: the server guards those, and its refusal is shown as given.
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Badge, Button, Callout, Chip, DateField, ListRow, Plane, Press, Progress, Sheet, Stack, Text, TextField, useNotice, useTheme, useWindowClass } from "@sylf/design-system";
import type { CompleteQuestMutationPayload, GoalDetail, Quest, StudySchedule, Subject } from "@sylf/backend";
import { useLiveBackend, useOptionalResource } from "../../../shell/backend";
import { describeFailureText } from "../../../shell/account/failure";
import { useSaveSchedule } from "../../../shell/account/useSchedule";
import { RESOURCE_KEYS, studyScheduleResource, useMutationSync, useSubjects, useSubjectColour } from "../../../shell/live";
import { useHomeNavigation, useSessionState, useStudySession } from "../../../shell/context";
import type { TodayView } from "../data/contracts";
import { formatMinutes } from "../format";
import { QuestSheet, type QuestTarget } from "./QuestSheet";
import { dateKey, dayTitle, questDone, questFailed, questMinutes, shortDay, subjectCode, validDay } from "./shared";
import { refreshPlan, useQuestsAndGoals } from "./usePlan";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PALETTE = ["#8B5CF6", "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#EC4899"];

function QuestLine({ quest, today, colour, pendingTag, onTick, onOpen, onStudy, sending }: { quest: Quest; today: string; colour: string | null; pendingTag?: string | null; onTick: () => void; onOpen: () => void; onStudy: (() => void) | null; sending: boolean }) {
  const { color, shape, space } = useTheme();
  const minutes = questMinutes(quest);
  const day = quest.scheduledFor;
  const open = !questDone(quest) && !questFailed(quest);
  const late = open && Boolean(day) && day! < today;
  const when = !day ? null : day === today ? "Today" : late ? `Was ${shortDay(day)}` : shortDay(day);
  const detail = [when, quest.subject?.name, minutes ? formatMinutes(minutes) : null, quest.xpReward ? `+${quest.xpReward} XP` : null, questFailed(quest) ? "Not finished" : null, pendingTag ?? null].filter(Boolean).join("  ·  ");
  const tickable = open && Boolean(day) && day! <= today;
  return (
    <View testID={`plan-list-quest-${quest.id}`} style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm, paddingRight: space.xs, borderRadius: shape.radius.md }}>
      <View aria-hidden style={{ width: 3, alignSelf: "stretch", minHeight: 32, borderRadius: 2, backgroundColor: colour ?? color.line, opacity: open ? 1 : 0.4 }} />
      {tickable ? <Press role="checkbox" checked={false} label={`Finish ${quest.title}`} disabled={sending} onPress={onTick} radius={11}><View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: color.ink, opacity: 0.55 }} /></Press> : null}
      <Press role="button" label={`${quest.title}. ${detail}`} onPress={onOpen} style={{ flex: 1, minWidth: 0 }} bodyStyle={{ gap: 2 }}>
        <Text variant="small" numberOfLines={1} tone={open ? "ink" : "soft"} style={questDone(quest) ? { textDecorationLine: "line-through" } : undefined}>{quest.title}</Text>
        <Text variant="caption" tone={late ? "caution" : "soft"} numberOfLines={1}>{detail}</Text>
      </Press>
      {onStudy && open ? <Button title="Study" size="small" variant="ghost" icon="play" testID={`plan-study-${quest.id}`} onPress={onStudy} /> : null}
    </View>
  );
}

function GoalSheet({ goal, open, onClose }: { goal: GoalDetail | null; open: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [due, setDue] = useState(goal?.targetDate?.slice(0, 10) ?? "");
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(goal);
  if (seen !== goal) { setSeen(goal); setTitle(goal?.title ?? ""); setDue(goal?.targetDate?.slice(0, 10) ?? ""); }
  const invalid = !title.trim() || (due !== "" && !validDay(due));
  const act = async (work: () => Promise<unknown>, done?: string) => {
    if (!backend || busy) return;
    setBusy(true);
    try { await work(); refreshPlan(backend); onClose(); if (done) notice(done); } catch (error) { notice(describeFailureText(error)); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title={goal ? "Goal" : "New goal"}>
      <View style={{ padding: space.lg }}>
        <Stack gap="md">
          <TextField label="What are you working towards?" value={title} onChangeText={setTitle} testID="goal-title" />
          <DateField label="By when" helper="Optional" optional value={due} onChange={setDue} testID="goal-due" />
          <Button title={busy ? "Saving" : goal ? "Save" : "Add goal"} variant="emphasis" disabled={invalid || busy} testID="goal-save" onPress={() => backend && void act(() => (goal ? backend.reads.plan.updateGoal(goal.id, { title: title.trim(), ...(due ? { targetDate: due } : goal.targetDate ? { targetDate: null } : {}) }) : backend.reads.plan.createGoal({ title: title.trim(), ...(due ? { targetDate: due } : {}) })))} />
          {goal && goal.status !== "COMPLETED" ? <Button title="Mark as finished" testID="goal-finish" disabled={busy} onPress={() => backend && void act(() => backend.reads.plan.updateGoal(goal.id, { status: "COMPLETED" }), "Goal finished.")} /> : null}
          {goal ? <Button title="Delete goal" variant="critical" testID="goal-delete" disabled={busy} onPress={() => backend && void act(() => backend.reads.plan.deleteGoal(goal.id), "Goal deleted.")} /> : null}
        </Stack>
      </View>
    </Sheet>
  );
}

function SubjectsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const subjects: Subject[] = useSubjects();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>) => {
    if (!backend || busy) return;
    setBusy(true);
    try { await work(); backend.resources.invalidate("subjects"); setName(""); } catch (error) { notice(describeFailureText(error)); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Subjects">
      <View style={{ padding: space.lg }}>
        <Stack gap="md">
          {subjects.map((subject) => (
            <View key={subject.id} testID={`subject-${subject.id}`} style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: subject.color ?? PALETTE[0] }} />
              <Text style={{ flex: 1 }} numberOfLines={1}>{subject.name}</Text>
              <Button title="Remove" size="small" variant="ghost" disabled={busy} testID={`subject-remove-${subject.id}`} onPress={() => backend && void act(() => backend.reads.plan.archiveSubject(subject.id))} />
            </View>
          ))}
          {subjects.length ? <Text variant="caption" tone="soft">Removing a subject keeps its history.</Text> : null}
          <TextField label="New subject" value={name} onChangeText={setName} testID="subject-name" returnKeyType="done" />
          <Button title="Add subject" disabled={!name.trim() || busy} testID="subject-add" onPress={() => backend && void act(() => backend.reads.plan.createSubject({ name: name.trim(), code: subjectCode(name, subjects.map((item) => item.code)), color: PALETTE[subjects.length % PALETTE.length] }))} />
        </Stack>
      </View>
    </Sheet>
  );
}

function WeekSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const saveSchedule = useSaveSchedule();
  const resource = useMemo(() => (backend ? backend.resources.resource(studyScheduleResource(backend)) : null), [backend]);
  const schedule: StudySchedule | null = useOptionalResource(resource)?.data ?? null;
  const [goal, setGoal] = useState<string | null>(null);
  const [rest, setRest] = useState<number[] | null>(null);
  const shownGoal = goal ?? String(schedule?.dailyGoalMinutes ?? "");
  const shownRest = rest ?? schedule?.restDays ?? [];
  const minutes = Number(shownGoal);
  const invalid = !Number.isInteger(minutes) || minutes < 10 || minutes > 1440 || shownRest.length > 6;
  const save = () => {
    if (!backend || invalid) return;
    const offline = backend.connectivity.state() === "offline";
    void saveSchedule(
      { dailyGoalMinutes: minutes, restDays: shownRest },
      { onRollback: (error) => notice(describeFailureText(error)) },
    ).catch((error) => notice(describeFailureText(error)));
    setGoal(null);
    setRest(null);
    onClose();
    if (offline) notice("Schedule saved — will sync when online.");
  };
  return (
    <Sheet open={open} onClose={onClose} title="Your study week">
      <View style={{ padding: space.lg }}>
        <Stack gap="md">
          <TextField label="Daily target, in minutes" value={shownGoal} onChangeText={setGoal} keyboardType="number-pad" testID="week-goal" error={shownGoal && invalid ? "Between 10 and 1,440 minutes." : undefined} />
          <Stack gap="xs">
            <Text variant="caption" tone="soft">Rest days</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
              {DAY_NAMES.map((name, day) => <Chip key={name} label={name} selected={shownRest.includes(day)} onPress={() => setRest(shownRest.includes(day) ? shownRest.filter((item) => item !== day) : [...shownRest, day])} />)}
            </View>
            <Text variant="caption" tone="soft">Quests can't land on a rest day.</Text>
          </Stack>
          <Button title="Save" variant="emphasis" disabled={invalid || !schedule} testID="week-save" onPress={save} />
        </Stack>
      </View>
    </Sheet>
  );
}

export function QuestsView() {
  const { space } = useTheme();
  const { size } = useWindowClass();
  const backend = useLiveBackend();
  const notice = useNotice();
  const colourOf = useSubjectColour();
  const session = useStudySession();
  const navigation = useHomeNavigation();
  const { active: running } = useSessionState();
  const result = useQuestsAndGoals();
  const sync = useMutationSync();
  const [questTarget, setQuestTarget] = useState<QuestTarget | null>(null);
  const [goalSheet, setGoalSheet] = useState<{ goal: GoalDetail | null } | null>(null);
  const [subjectsOpen, setSubjectsOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const today = useMemo(() => dateKey(new Date()), []);
  const data = result?.data;
  const goals = useMemo(() => (data?.goals ?? []).filter((goal) => goal.status !== "COMPLETED"), [data]);
  const quests = useMemo(() => [...(data?.quests ?? [])].sort((a, b) => (a.scheduledFor ?? "").localeCompare(b.scheduledFor ?? "")), [data]);
  const pendingQuestIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of sync.items) {
      if (item.kind !== "complete_quest") continue;
      const questId = (item.payload as CompleteQuestMutationPayload | null)?.id;
      if (typeof questId === "number") ids.add(questId);
    }
    return ids;
  }, [sync.items]);
  const open = (quest: Quest) => setQuestTarget({ quest: { ...quest, plannedMinutes: quest.plannedMinutes ?? null, requiredMinutes: quest.requiredMinutes ?? null }, day: quest.scheduledFor ?? today, goalId: quest.goal?.id, goals });
  const tick = (quest: Quest) => {
    if (!backend || questDone(quest)) return;
    const previousStatus = quest.status;
    let previousToday: TodayView | null = null;

    const patchQuests = (list: Quest[] | null, nextStatus: string): Quest[] | null =>
      list ? list.map((item) => (item.id === quest.id ? { ...item, status: nextStatus } : item)) : list;

    // Optimistically mark quest done (<10 ms, works offline). XP/stats stay server-authoritative.
    backend.resources.patch<{ quests: Quest[]; goals: GoalDetail[] }>(
      RESOURCE_KEYS.planQuests,
      (current) =>
        current
          ? {
              quests: patchQuests(current.quests, "COMPLETED") ?? current.quests,
              goals: current.goals.map((goal) =>
                goal.quests
                  ? { ...goal, quests: goal.quests.map((q) => (q.id === quest.id ? { ...q, status: "COMPLETED" } : q)) }
                  : goal,
              ),
            }
          : current,
      { tags: ["plan", "today"] },
    );
    backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsAll, (current) => patchQuests(current, "COMPLETED"), { tags: ["plan", "today"] });
    backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsToday, (current) => patchQuests(current, "COMPLETED"), { tags: ["plan", "today"] });
    backend.resources.patch<TodayView>(
      RESOURCE_KEYS.homeToday,
      (current) => {
        if (!current) return current;
        previousToday = current;
        const updated = current.objectives.map((item) => (item.questId === quest.id ? { ...item, done: true } : item));
        return { ...current, objectives: [...updated.filter((item) => !item.done), ...updated.filter((item) => item.done)] };
      },
      { tags: ["today", "sessions", "plan"] },
    );

    notice(backend.connectivity.state() === "offline" ? "Quest checked — will sync when online." : "Quest done.");

    const rollback = (error: unknown) => {
      backend.resources.patch<{ quests: Quest[]; goals: GoalDetail[] }>(
        RESOURCE_KEYS.planQuests,
        (current) =>
          current
            ? {
                quests: patchQuests(current.quests, previousStatus) ?? current.quests,
                goals: current.goals.map((goal) =>
                  goal.quests
                    ? { ...goal, quests: goal.quests.map((q) => (q.id === quest.id ? { ...q, status: previousStatus } : q)) }
                    : goal,
                ),
              }
            : current,
        { tags: ["plan", "today"] },
      );
      backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsAll, (current) => patchQuests(current, previousStatus), { tags: ["plan", "today"] });
      backend.resources.patch<Quest[]>(RESOURCE_KEYS.questsToday, (current) => patchQuests(current, previousStatus), { tags: ["plan", "today"] });
      if (previousToday) {
        const restored = previousToday;
        backend.resources.patch<TodayView>(RESOURCE_KEYS.homeToday, () => restored, { tags: ["today", "sessions", "plan"] });
      }
      notice(describeFailureText(error));
    };

    void backend.mutations
      .enqueue(
        "complete_quest",
        { id: quest.id, plannedMinutes: quest.plannedMinutes, executionVersion: quest.executionVersion, title: quest.title },
        { onRollback: rollback },
      )
      .catch(rollback);
  };
  const study = (quest: Quest) => {
    session.setPlan({ title: quest.title, subject: quest.subject?.name ?? null, subjectId: quest.subject?.id ?? null, questId: quest.id });
    navigation.select("focus");
  };
  const line = (quest: Quest) => (
    <QuestLine
      key={quest.id}
      quest={quest}
      today={today}
      colour={colourOf(quest.subject?.id)}
      pendingTag={pendingQuestIds.has(quest.id) ? (sync.offline ? "Saved offline" : "Syncing") : null}
      sending={false}
      onTick={() => tick(quest)}
      onOpen={() => open(quest)}
      onStudy={running ? null : () => study(quest)}
    />
  );
  const active = quests.filter((quest) => !questDone(quest) && !questFailed(quest));
  const loose = active.filter((quest) => !quest.goal);
  const actions = (
    <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
      <Button title="New quest" variant="emphasis" icon="plus" testID="plan-new-quest" onPress={() => setQuestTarget({ quest: null, day: today, goals })} />
      <Button title="New goal" icon="plus" testID="plan-new-goal" onPress={() => setGoalSheet({ goal: null })} />
      <Button title="Subjects" variant="ghost" testID="plan-subjects" onPress={() => setSubjectsOpen(true)} />
      <Button title="Your study week" variant="ghost" testID="plan-week-settings" onPress={() => setWeekOpen(true)} />
    </View>
  );
  return (
    <Stack gap="xl">
      {actions}
      {result?.live?.failure && !data ? <Callout tone="caution" title="This didn't load" message={result.live.failure} /> : null}
      <View style={size === "expanded" ? { flexDirection: "row", gap: space.air, alignItems: "flex-start" } : { gap: space.xl }}>
        <Stack gap="xl" flex={size === "expanded" ? 1 : undefined}>
          <Text variant="subheading" role="heading" aria-level={2}>Goals</Text>
          {goals.length ? goals.map((goal) => {
            const owned = active.filter((quest) => quest.goal?.id === goal.id);
            const total = goal.quests?.length ?? 0;
            const finished = goal.quests?.filter((quest) => quest.status === "COMPLETED").length ?? 0;
            const left = goal.targetDate ? Math.ceil((Date.parse(`${goal.targetDate.slice(0, 10)}T12:00:00`) - Date.now()) / 86_400_000) : null;
            return (
              <Plane key={goal.id} level="raised" radius="lg" testID={`plan-goal-${goal.id}`} style={{ padding: space.lg, gap: space.sm }}>
                <ListRow title={goal.title} detail={[goal.targetDate ? `By ${dayTitle(goal.targetDate.slice(0, 10))}` : null, total ? `${finished} of ${total} quests done` : "No quests yet"].filter(Boolean).join(". ")} onPress={() => setGoalSheet({ goal })} />
                {left !== null && left >= 0 ? <Badge label={left === 0 ? "Due today" : left === 1 ? "1 day left" : `${left} days left`} tone={left <= 7 ? "caution" : "neutral"} /> : null}
                {total ? <Progress value={finished / total} label={`${goal.title} progress`} /> : null}
                {owned.map(line)}
              </Plane>
            );
          }) : <Text tone="soft">A goal is something bigger than one sitting, like an exam or a project.</Text>}
        </Stack>
        <Stack gap="md" flex={size === "expanded" ? 1 : undefined}>
          <Text variant="subheading" role="heading" aria-level={2}>On their own</Text>
          {loose.length ? loose.map(line) : <Text tone="soft">{data ? "No open quests outside a goal." : ""}</Text>}
        </Stack>
      </View>
      <QuestSheet target={questTarget} onClose={() => setQuestTarget(null)} />
      <GoalSheet goal={goalSheet?.goal ?? null} open={goalSheet !== null} onClose={() => setGoalSheet(null)} />
      <SubjectsSheet open={subjectsOpen} onClose={() => setSubjectsOpen(false)} />
      <WeekSheet open={weekOpen} onClose={() => setWeekOpen(false)} />
    </Stack>
  );
}
