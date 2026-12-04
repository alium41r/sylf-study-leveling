import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { View, useWindowDimensions } from "react-native";
import { modes } from "@sylf/shared";
import {
  Activity,
  Badge,
  Button,
  Checkbox,
  Chip,
  Dialog,
  Divider,
  Marker,
  Plane,
  Press,
  Row,
  Segmented,
  Stack,
  Text,
  TextField,
  useTheme,
} from "@sylf/design-system";
import {
  MAX_CREDITED_FOCUS_SECONDS,
  endedSessionsFor,
  formatSessionClock,
  sessionCustomIntervals,
  sessionLengthLabel,
  speakSessionClock,
  type EndedSession,
} from "@sylf/spaces";
import { useAuth, useLiveBackend, useOptionalResource, useSessionSync } from "../../../shell/backend";
import { useHomeNavigation, useSessionReadout, useSessionState, useSpaces, useStudySession } from "../../../shell/context";
import { goalsResource, questsAllResource, subjectsTotalsResource, useStats, useStudySchedule } from "../../../shell/live";
import { applyFocusPresetWithRuntime } from "../../../shell/focus/applyPreset";
import { useEnterFocus } from "../../../shell/focus/enter";
import { ModeChooser } from "../../../shell/focus/ModeChooser";
import { PhaseLine } from "../../../shell/focus/PhaseLine";
import { focusPreferencesStore, useFocusPreferences } from "../../../shell/focus/preferences";
import { RoomStrip } from "../../../shell/party/RoomStrip";
import { SESSION_STATUS_LABELS, SessionActions, SessionClock, SessionNote, SessionProgress } from "../../../shell/session/SessionParts";
import { useHomeResult } from "../data";
import { localDay } from "../data/live";
import {
  buildFocusQuests,
  buildFocusSubjects,
  computeTodayTotal,
  filterQuests,
  remainingMinutes,
  type FocusQuestItem,
  type FocusSubjectItem,
  type QuestFilter,
} from "../focus/focusData";
import { formatMinutes } from "../format";
import { HomePage, PageTitle, Section, useHomeContentWidth } from "../HomePage";

function useFocusIsShowing() {
  const navigation = useHomeNavigation();
  const {
    state: { activeSpace },
  } = useSpaces();
  const destination = useSyncExternalStore(navigation.subscribe, navigation.destination, navigation.destination);
  return activeSpace === "home" && destination === "focus";
}

function ElsewhereNote() {
  const stats = useStats();
  const { active } = useSessionState();
  const { offline, pending } = useSessionSync();
  if (active || offline || pending || !stats?.activeSessionId) return null;
  return (
    <Text variant="caption" tone="soft" align="center" testID="focus-elsewhere">
      A session is already running on another device. End it there before starting here.
    </Text>
  );
}

function CreditNote() {
  const { lastSaved } = useSessionSync();
  if (!lastSaved || lastSaved.acceptedFocusSeconds === null || lastSaved.acceptedFocusSeconds + 60 >= lastSaved.focusSeconds) return null;
  const capped = lastSaved.acceptedFocusSeconds >= MAX_CREDITED_FOCUS_SECONDS;
  return (
    <Text variant="caption" tone="soft" testID="focus-credit-note">
      {`${speakSessionClock(lastSaved.acceptedFocusSeconds)} of your last ${speakSessionClock(lastSaved.focusSeconds)} counted. ${
        capped ? "One session counts for 12 hours at most." : "Sylf credits only the time it can verify."
      }`}
    </Text>
  );
}

function LocalRow({ item }: { item: EndedSession }) {
  const { space } = useTheme();
  const when = new Date(item.endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const durationText = item.focusSeconds < 60 ? `${item.focusSeconds} sec` : formatMinutes(Math.round(item.focusSeconds / 60));
  return (
    <View
      accessible
      aria-label={`${item.title}, ${speakSessionClock(item.focusSeconds)}, ended at ${when}. Not saved to your study record yet.`}
      style={{ flexDirection: "row", alignItems: "baseline", gap: space.md }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="small" numberOfLines={1}>{item.title}</Text>
        <Text variant="caption" tone="soft" numberOfLines={1}>{`Ended at ${when}`}</Text>
      </View>
      <Text variant="value" tone="soft">{durationText}</Text>
    </View>
  );
}

function formatSecondsHuman(totalSeconds: number): string {
  if (totalSeconds <= 0) return "0 min";
  if (totalSeconds < 60) return `${Math.round(totalSeconds)} sec`;
  return formatMinutes(Math.round(totalSeconds / 60));
}

const TodaySummary = memo(function TodaySummary({
  showing,
  todayCount,
}: {
  showing: boolean;
  todayCount: number;
}) {
  const { color, shape } = useTheme();
  const readout = useSessionReadout(showing);
  const { active } = useSessionState();
  const stats = useStats();
  const schedule = useStudySchedule();

  const totalSec = computeTodayTotal(stats, readout, active?.questId);
  const goalMinutes = schedule?.dailyGoalMinutes ?? 0;
  const goalProgress = goalMinutes > 0 ? Math.min(1, totalSec / (goalMinutes * 60)) : totalSec > 0 ? 1 : 0;

  return (
    <Stack gap="sm" style={{ flex: 1, minWidth: 0, justifyContent: "center" }} testID="focus-today-summary">
      <Row gap="xs" align="center">
        <Marker scale={0.95} color={color.accent.ink} />
        <Text variant="label" tone="soft">Focused today</Text>
      </Row>

      <Row gap="sm" align="baseline" wrap>
        <Text variant="display" style={{ fontVariant: ["tabular-nums"] }}>
          {readout.status !== "idle" ? formatSessionClock(totalSec) : formatSecondsHuman(totalSec)}
        </Text>
        {goalMinutes > 0 ? (
          <Text variant="caption" tone="soft">
            of {formatMinutes(goalMinutes)} goal
          </Text>
        ) : null}
      </Row>

      <View
        style={{
          height: 4,
          borderRadius: shape.radius.full,
          backgroundColor: color.lineStrong,
          overflow: "hidden",
          maxWidth: 340,
        }}
      >
        <View
          style={{
            height: "100%",
            width: `${Math.round(goalProgress * 100)}%`,
            backgroundColor: color.accent.ink,
          }}
        />
      </View>

      {todayCount > 0 ? (
        <Text variant="caption" tone="soft">
          {todayCount === 1 ? "1 session recorded today" : `${todayCount} sessions recorded today`}
        </Text>
      ) : null}
    </Stack>
  );
});

const SubjectTimeReadout = memo(function SubjectTimeReadout({
  todaySeconds,
  totalSeconds,
  isActive,
  showing,
}: {
  todaySeconds: number;
  totalSeconds: number;
  isActive: boolean;
  showing: boolean;
}) {
  const readout = useSessionReadout(showing && isActive);
  const liveAdd = isActive ? readout.focusSeconds : 0;
  const today = todaySeconds + liveAdd;
  const total = totalSeconds + liveAdd;
  return (
    <Stack align="flex-end" gap="hair">
      <Text variant="caption" tone="soft">
        {today > 0 ? `${formatSecondsHuman(today)} today` : "Ready"}
      </Text>
      {total > 0 ? (
        <Text variant="micro" tone="soft">
          {formatSecondsHuman(total)} total
        </Text>
      ) : null}
    </Stack>
  );
});

const QuestMetaReadout = memo(function QuestMetaReadout({
  quest,
  isActive,
  showing,
}: {
  quest: FocusQuestItem;
  isActive: boolean;
  showing: boolean;
}) {
  const readout = useSessionReadout(showing && isActive);
  const rem =
    isActive && quest.plannedMinutes != null
      ? remainingMinutes(quest.plannedMinutes, quest.elapsedSeconds + readout.focusSeconds)
      : quest.remainingMinutes;
  const metaParts = [
    quest.subjectName,
    quest.goalTitle,
    rem != null ? `${rem} min left` : null,
  ].filter(Boolean);
  if (!metaParts.length) return null;
  return (
    <Text variant="caption" tone="soft" numberOfLines={1}>
      {metaParts.join(" · ")}
    </Text>
  );
});

const SessionLaunchCard = memo(function SessionLaunchCard({ showing }: { showing: boolean }) {
  const { color, shape, space } = useTheme();
  const session = useStudySession();
  const state = useSessionState();
  const enter = useEnterFocus();
  const prefs = useFocusPreferences();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [objDraft, setObjDraft] = useState("");

  const { active, plan, length, mode = "countdown", pendingObjectives = [] } = state;
  const status = session.status();
  const presets = focusPreferencesStore.allPresets();

  const rhythmBadge =
    mode === "countdown"
      ? sessionLengthLabel(length)
      : mode === "custom"
      ? `Custom ${sessionCustomIntervals(state).focusMinutes}m`
      : modes.studyMode(mode).name;

  const addObjective = () => {
    const trimmed = objDraft.trim();
    if (!trimmed) return;
    if (session.addObjective(trimmed)) setObjDraft("");
  };

  return (
    <Plane
      level="raised"
      radius="xl"
      style={{
        flex: 1,
        minWidth: 0,
        padding: space.xl,
        gap: space.md,
        borderWidth: 1,
        borderColor: color.line,
      }}
      testID="focus-launch-card"
    >
      {active ? (
        <Stack gap="sm">
          <Row justify="space-between" align="center">
            <Row gap="xs" align="center">
              <Marker scale={0.85} color={color.accent.ink} />
              <Text variant="caption" tone="soft">{SESSION_STATUS_LABELS[status]}</Text>
            </Row>
            <PhaseLine />
          </Row>

          <Stack gap="hair">
            <Text variant="title" numberOfLines={2}>{active.title}</Text>
            {active.subject ? (
              <Text variant="small" tone="soft" numberOfLines={1}>{active.subject}</Text>
            ) : null}
          </Stack>

          <SessionClock live={showing} variant="readoutXL" testID="focus-clock" />
          <SessionProgress live={showing} />
          <RoomStrip watching={showing} />

          <Button
            title="Return to Focus Space"
            variant="emphasis"
            icon="focus"
            fill
            testID="focus-enter"
            onPress={() => enter()}
          />
          <SessionActions surface="focus" />
          <SessionNote />
        </Stack>
      ) : (
        <Stack gap="md">
          <Row justify="space-between" align="center">
            <Text variant="caption" tone="soft">Next session</Text>
            <Text variant="caption" tone="soft">{rhythmBadge}</Text>
          </Row>

          <Row justify="space-between" align="center" gap="sm">
            <Stack gap="hair" flex={1} style={{ minWidth: 0 }}>
              <Text variant="title" numberOfLines={2}>
                {plan?.title ?? plan?.subject ?? "Study session"}
              </Text>
              {plan?.title && plan?.subject ? (
                <Text variant="small" tone="soft" numberOfLines={1}>
                  {plan.subject}
                </Text>
              ) : null}
            </Stack>
            {plan ? (
              <Button
                title="Clear"
                size="small"
                variant="ghost"
                onPress={() => session.setPlan(null)}
              />
            ) : null}
          </Row>

          <Button
            title={customizeOpen ? "Hide rhythm & setup" : "Customize rhythm, presets & objectives"}
            size="small"
            icon={customizeOpen ? "chevronUp" : "sliders"}
            variant="ghost"
            onPress={() => setCustomizeOpen((v) => !v)}
          />

          {customizeOpen ? (
            <Stack
              gap="md"
              style={{
                padding: space.md,
                borderRadius: shape.radius.md,
                backgroundColor: color.sunken,
                borderWidth: 1,
                borderColor: color.line,
              }}
            >
              <ModeChooser compact />

              <Divider />

              <Stack gap="xs">
                <Text variant="label">Quick Focus presets</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
                  {presets.map((preset) => (
                    <Chip
                      key={preset.id}
                      label={preset.name}
                      selected={prefs.activePresetId === preset.id}
                      onPress={() => applyFocusPresetWithRuntime(preset.id, session)}
                    />
                  ))}
                </View>
              </Stack>

              <Divider />

              <Stack gap="xs">
                <Text variant="label">Pre-session objectives</Text>
                <Row gap="xs" align="flex-end">
                  <Stack flex={1}>
                    <TextField
                      label="Add objective"
                      hideLabel
                      placeholder="Add an objective…"
                      value={objDraft}
                      onChangeText={setObjDraft}
                      onSubmitEditing={addObjective}
                    />
                  </Stack>
                  <Button title="Add" size="small" variant="ghost" disabled={!objDraft.trim()} onPress={addObjective} />
                </Row>
                {pendingObjectives.map((obj) => (
                  <Checkbox
                    key={obj.id}
                    label={obj.text}
                    value={obj.done}
                    onChange={() => session.toggleObjective(obj.id)}
                  />
                ))}
              </Stack>
            </Stack>
          ) : null}

          <Stack gap="sm">
            <ElsewhereNote />
            <Button
              title="Enter Focus Space"
              variant="emphasis"
              icon="focus"
              fill
              testID="focus-enter"
              onPress={() => enter()}
            />
            <SessionNote />
          </Stack>
        </Stack>
      )}
    </Plane>
  );
});

/** How many subjects or quests the picker shows before "Show all", so the history beside or below it stays in reach. */
const PICKER_PREVIEW = 6;

/** The first `limit` items, plus the selected one if it sits further down, so the current choice never hides. */
function previewOf<T>(items: readonly T[], expanded: boolean, isSelected: (item: T) => boolean, limit = PICKER_PREVIEW): readonly T[] {
  if (expanded || items.length <= limit) return items;
  const head = items.slice(0, limit);
  const picked = items.slice(limit).find(isSelected);
  return picked ? [...head, picked] : head;
}

function ShowAll({ total, shown, expanded, noun, onToggle }: { total: number; shown: number; expanded: boolean; noun: string; onToggle: () => void }) {
  if (total <= PICKER_PREVIEW) return null;
  return (
    <View style={{ alignSelf: "flex-start" }}>
      <Button
        title={expanded ? "Show fewer" : `Show all ${total} ${noun}`}
        size="small"
        variant="ghost"
        icon={expanded ? "chevronUp" : "chevronDown"}
        testID={`focus-show-all-${noun}`}
        aria-label={expanded ? `Show fewer ${noun}` : `Show all ${total} ${noun}, ${total - shown} more`}
        onPress={onToggle}
      />
    </View>
  );
}

export function FocusDestination() {
  const { color, shape, space, surface } = useTheme();
  const { width } = useWindowDimensions();
  const showing = useFocusIsShowing();
  const backend = useLiveBackend();
  const session = useStudySession();
  const state = useSessionState();
  const { userId } = useAuth();
  const result = useHomeResult("focus");

  const [questFilter, setQuestFilter] = useState<QuestFilter>("open");
  const [allSubjectsShown, setAllSubjectsShown] = useState(false);
  const [allQuestsShown, setAllQuestsShown] = useState(false);
  const contentWidth = useHomeContentWidth(true);
  const [pendingSwitch, setPendingSwitch] = useState<
    | { kind: "subject"; item: FocusSubjectItem }
    | { kind: "quest"; item: FocusQuestItem }
    | null
  >(null);

  const subjectsResource = useMemo(
    () => (backend ? backend.resources.resource(subjectsTotalsResource(backend)) : null),
    [backend]
  );
  const subjectsState = useOptionalResource(subjectsResource);

  const questsResource = useMemo(
    () => (backend ? backend.resources.resource(questsAllResource(backend)) : null),
    [backend]
  );
  const questsState = useOptionalResource(questsResource);

  const goalsResourceHandle = useMemo(
    () => (backend ? backend.resources.resource(goalsResource(backend)) : null),
    [backend]
  );
  const goalsState = useOptionalResource(goalsResourceHandle);

  const subjects = useMemo(
    () => buildFocusSubjects(subjectsState?.data ?? [], state.active?.subjectId, 0),
    [subjectsState?.data, state.active?.subjectId]
  );
  const todayKey = localDay(new Date());
  const allQuests = useMemo(
    () =>
      buildFocusQuests(
        questsState?.data ?? [],
        goalsState?.data ?? [],
        todayKey,
        state.active?.questId,
        0
      ),
    [questsState?.data, goalsState?.data, todayKey, state.active?.questId]
  );
  const visibleQuests = useMemo(() => filterQuests(allQuests, questFilter), [allQuests, questFilter]);

  const ended = endedSessionsFor(state, userId).filter((item) => !item.saved && item.focusSeconds > 0);
  const focusView = result?.data ?? null;
  const twoCol = width >= 820;
  // Wide pages put the subject and quest pickers side by side with the history in a third column; narrower two-column
  // pages stack the pickers beside the history. Either way Recent sessions sits at the top, never under the lists.
  const threeCol = twoCol && contentWidth >= 1000;
  const subjectSelected = (subject: FocusSubjectItem) =>
    state.active ? state.active.subjectId === subject.id && !state.active.questId : state.plan?.subjectId === subject.id && !state.plan?.questId;
  const questSelected = (quest: FocusQuestItem) => (state.active ? state.active.questId === quest.id : state.plan?.questId === quest.id);
  const shownSubjects = previewOf(subjects, allSubjectsShown, subjectSelected);
  const shownQuests = previewOf(visibleQuests, allQuestsShown, questSelected);

  const stageSubject = (subject: FocusSubjectItem) => {
    if (state.active) {
      setPendingSwitch({ kind: "subject", item: subject });
      return;
    }
    const already = state.plan?.subjectId === subject.id && state.plan?.questId === null;
    session.setPlan(
      already
        ? null
        : {
            title: null,
            subject: subject.name,
            subjectId: subject.id,
            questId: null,
            subjectColor: subject.color,
          }
    );
  };

  const stageQuest = (quest: FocusQuestItem) => {
    if (state.active) {
      setPendingSwitch({ kind: "quest", item: quest });
      return;
    }
    const already = state.plan?.questId === quest.id;
    session.setPlan(
      already
        ? null
        : {
            title: quest.title,
            subject: quest.subjectName,
            subjectId: quest.subjectId,
            questId: quest.id,
            goalId: quest.goalId,
            goalTitle: quest.goalTitle,
            subjectColor: quest.subjectColor,
            isStandaloneQuest: quest.isStandalone,
          }
    );
  };

  const confirmSwitch = () => {
    if (!pendingSwitch) return;
    const choice = pendingSwitch;
    setPendingSwitch(null);
    session.end();
    if (choice.kind === "subject") {
      session.setPlan({
        title: null,
        subject: choice.item.name,
        subjectId: choice.item.id,
        questId: null,
        subjectColor: choice.item.color,
      });
    } else {
      session.setPlan({
        title: choice.item.title,
        subject: choice.item.subjectName,
        subjectId: choice.item.subjectId,
        questId: choice.item.id,
        goalId: choice.item.goalId,
        goalTitle: choice.item.goalTitle,
        subjectColor: choice.item.subjectColor,
        isStandaloneQuest: choice.item.isStandalone,
      });
    }
    session.start();
  };

  return (
    <HomePage destination="focus" eyebrow="Study sessions" live={result?.live} ready={result !== null} wide>
      <Stack gap="xl">
        <PageTitle title="Timer" />

        <View style={{ flexDirection: twoCol ? "row" : "column", alignItems: twoCol ? "stretch" : "stretch", gap: space.xl }}>
          <TodaySummary showing={showing} todayCount={focusView?.todayCount ?? 0} />
          <SessionLaunchCard showing={showing} />
        </View>

        <Divider />

        <View style={{ flexDirection: twoCol ? "row" : "column", alignItems: "flex-start", gap: space.xl }}>
          <View testID="focus-picker" style={{ flex: threeCol ? 2 : twoCol ? 1.35 : undefined, minWidth: 0, width: twoCol ? undefined : "100%", flexDirection: threeCol ? "row" : "column", alignItems: "flex-start", gap: space.xl }}>
            <Stack flex={threeCol ? 1 : undefined} gap="md" style={{ minWidth: 0, width: "100%" }}>
              <Text variant="subheading" role="heading" aria-level={2}>
                Subjects
              </Text>
              {subjectsState?.error && !subjects.length ? (
                <Stack gap="sm">
                  <Text variant="small" tone="soft">
                    {subjectsState.error.message}
                  </Text>
                  <Button
                    title="Retry subjects"
                    size="small"
                    variant="ghost"
                    onPress={() => subjectsResource?.refresh()}
                  />
                </Stack>
              ) : subjectsState?.status === "loading" && !subjects.length ? (
                <Activity label="Loading subjects" />
              ) : subjects.length === 0 ? (
                <Text variant="small" tone="soft">
                  {backend ? "No active subjects yet." : "Sign in to load your subjects."}
                </Text>
              ) : (
                <Stack gap="xs" testID="focus-subject-list">
                  {shownSubjects.map((subject) => {
                    const isActiveSubject = state.active?.subjectId === subject.id;
                    const selected = subjectSelected(subject);
                    return (
                      <Press
                        key={subject.id}
                        label={`${subject.name}, ${formatSecondsHuman(subject.todaySeconds)} today`}
                        selected={selected}
                        radius={shape.radius.md}
                        onPress={() => stageSubject(subject)}
                        bodyStyle={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: space.sm,
                          paddingHorizontal: space.md,
                          paddingVertical: space.sm,
                          borderRadius: shape.radius.md,
                          borderWidth: 1,
                          borderColor: selected ? color.accent.ink : color.line,
                          backgroundColor: selected ? color.selected : surface("raised").backgroundColor,
                        }}
                      >
                        <Row gap="sm" align="center" flex={1} style={{ minWidth: 0 }}>
                          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: subject.color }} />
                          <Text variant="small" numberOfLines={1} style={{ flex: 1 }}>
                            {subject.name}
                          </Text>
                        </Row>
                        <SubjectTimeReadout
                          todaySeconds={subject.todaySeconds}
                          totalSeconds={subject.totalSeconds}
                          isActive={isActiveSubject}
                          showing={showing}
                        />
                      </Press>
                    );
                  })}
                  <ShowAll total={subjects.length} shown={shownSubjects.length} expanded={allSubjectsShown} noun="subjects" onToggle={() => setAllSubjectsShown((v) => !v)} />
                </Stack>
              )}
            </Stack>

            <Stack flex={threeCol ? 1 : undefined} gap="md" style={{ minWidth: 0, width: "100%" }}>
              <Row justify="space-between" align="center" wrap gap="sm">
                <Text variant="subheading" role="heading" aria-level={2}>
                  Quests
                </Text>
                {backend ? (
                  <Segmented<QuestFilter>
                    label="Quest filter"
                    value={questFilter}
                    options={[
                      { value: "open", label: "Open" },
                      { value: "today", label: "Today" },
                      { value: "standalone", label: "Standalone" },
                    ]}
                    onChange={setQuestFilter}
                  />
                ) : null}
              </Row>

              {questsState?.error && !allQuests.length ? (
                <Stack gap="sm">
                  <Text variant="small" tone="soft">
                    {questsState.error.message}
                  </Text>
                  <Button
                    title="Retry quests"
                    size="small"
                    variant="ghost"
                    onPress={() => questsResource?.refresh()}
                  />
                </Stack>
              ) : questsState?.status === "loading" && !allQuests.length ? (
                <Activity label="Loading quests" />
              ) : visibleQuests.length === 0 ? (
                <Text variant="small" tone="soft">
                  {backend ? "No matching open quests." : "Sign in to pick quests for your session."}
                </Text>
              ) : (
                <Stack gap="xs" testID="focus-quest-list">
                  {shownQuests.map((quest) => {
                    const isActiveQuest = state.active?.questId === quest.id;
                    const selected = questSelected(quest);
                    return (
                      <Press
                        key={quest.id}
                        label={quest.title}
                        selected={selected}
                        radius={shape.radius.md}
                        onPress={() => stageQuest(quest)}
                        bodyStyle={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: space.sm,
                          paddingHorizontal: space.md,
                          paddingVertical: space.sm,
                          borderRadius: shape.radius.md,
                          borderWidth: 1,
                          borderColor: selected ? color.accent.ink : color.line,
                          backgroundColor: selected ? color.selected : surface("raised").backgroundColor,
                        }}
                      >
                        <Row gap="sm" align="center" flex={1} style={{ minWidth: 0 }}>
                          <View
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: 5,
                              backgroundColor: quest.subjectColor ?? color.accent.ink,
                            }}
                          />
                          <Stack flex={1} gap="hair" style={{ minWidth: 0 }}>
                            <Text variant="small" numberOfLines={1}>{quest.title}</Text>
                            <QuestMetaReadout quest={quest} isActive={isActiveQuest} showing={showing} />
                          </Stack>
                        </Row>
                      </Press>
                    );
                  })}
                  <ShowAll total={visibleQuests.length} shown={shownQuests.length} expanded={allQuestsShown} noun="quests" onToggle={() => setAllQuestsShown((v) => !v)} />
                </Stack>
              )}
            </Stack>
          </View>

          <Stack testID="focus-history" gap="xl" style={{ flex: twoCol ? 1 : undefined, minWidth: 0, width: twoCol ? undefined : "100%" }}>
            {ended.length ? (
              <Section title="On this device">
                <View style={{ alignSelf: "flex-start" }}>
                  <Badge label="Not saved yet" />
                </View>
                <Stack gap="md">
                  {ended.slice(0, 5).map((item) => (
                    <LocalRow key={item.clientKey} item={item} />
                  ))}
                </Stack>
              </Section>
            ) : null}

            <Section title="Recent sessions">
              <CreditNote />
              {!focusView && result?.live?.failure ? (
                <View testID="home-failed">
                  <Text variant="small" tone="soft">{`Recent sessions didn't load. ${result.live.failure}`}</Text>
                </View>
              ) : !focusView || !focusView.recent.length ? (
                <Text variant="small" tone="soft" testID="focus-no-history">
                  Sessions you finish appear here, with their time.
                </Text>
              ) : (
                <Stack gap="md">
                  {focusView.recent.map((item) => (
                    <View
                      key={item.id}
                      accessible
                      testID="focus-recent-row"
                      style={{ flexDirection: "row", alignItems: "baseline", gap: space.md }}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text variant="small" numberOfLines={1}>{item.title}</Text>
                        <Text variant="caption" tone="soft" numberOfLines={1}>{item.detail}</Text>
                      </View>
                      <Text variant="value" tone="soft">
                        {item.seconds < 60 ? `${item.seconds} sec` : formatMinutes(item.minutes)}
                      </Text>
                    </View>
                  ))}
                </Stack>
              )}
            </Section>
          </Stack>
        </View>
      </Stack>

      <Dialog
        open={pendingSwitch !== null}
        onClose={() => setPendingSwitch(null)}
        title="Switch study session?"
        message={
          pendingSwitch
            ? `Your current session is still open. Ending it saves your progress so far and starts "${
                pendingSwitch.kind === "subject" ? pendingSwitch.item.name : pendingSwitch.item.title
              }".`
            : ""
        }
        actions={[
          { label: "Keep current", onPress: () => setPendingSwitch(null) },
          { label: "End & switch", variant: "emphasis", onPress: confirmSwitch },
        ]}
      />
    </HomePage>
  );
}
