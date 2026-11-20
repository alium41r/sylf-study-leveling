import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { Activity, Dialog, Divider, ListRow, Progress, Row, Stack, Text, useTheme } from "@sylf/design-system";
import { useLiveBackend, useOptionalResource } from "../../backend";
import { useSessionState, useStudySession } from "../../context";
import { subjectColour } from "../../subjectColour";
import { formatMinutes } from "../../../spaces/home/format";

export function FocusQuestInfoTool() {
  const { color, shape, space } = useTheme();
  const backend = useLiveBackend();
  const session = useStudySession();
  const { active, plan } = useSessionState();

  const currentQuestId = active?.questId ?? plan?.questId ?? null;
  const currentSubjectId = active?.subjectId ?? plan?.subjectId ?? null;
  const [pendingSwitchId, setPendingSwitchId] = useState<number | null>(null);

  const questRes = useMemo(
    () =>
      backend && currentQuestId
        ? backend.resources.resource({
            key: `focus-quest-detail-${currentQuestId}`,
            tags: ["plan", "today"],
            ttlMs: 30_000,
            load: (signal) => backend.reads.plan.quest(currentQuestId, signal),
          })
        : null,
    [backend, currentQuestId]
  );
  const questDetail = useOptionalResource(questRes)?.data ?? null;

  const dayQuestsRes = useMemo(
    () =>
      backend
        ? backend.resources.resource({
            key: "focus-tool-quests-today",
            tags: ["plan", "today"],
            ttlMs: 60_000,
            load: (signal) => backend.reads.questsToday(signal),
          })
        : null,
    [backend]
  );
  const openQuests = (useOptionalResource(dayQuestsRes)?.data ?? []).filter((q) => q.status !== "COMPLETED");

  const goalsRes = useMemo(
    () =>
      backend
        ? backend.resources.resource({
            key: "focus-tool-goals",
            tags: ["plan"],
            ttlMs: 60_000,
            load: (signal) => backend.reads.goals(signal),
          })
        : null,
    [backend]
  );
  const goals = useOptionalResource(goalsRes)?.data ?? [];

  const linkedGoal = goals.find((g) => g.id === (questDetail?.goalId ?? questDetail?.goal?.id ?? active?.goalId ?? plan?.goalId));
  const goalTotal = linkedGoal?.quests?.length ?? 0;
  const goalCompleted = linkedGoal?.quests?.filter((q) => q.status === "COMPLETED").length ?? 0;

  const plannedMin = questDetail?.plannedMinutes ?? questDetail?.requiredMinutes ?? questDetail?.targetMinutes ?? null;
  const elapsedMin = Math.round((questDetail?.elapsedSeconds ?? 0) / 60);
  const targetQuest = openQuests.find((q) => q.id === pendingSwitchId) ?? null;

  const switchToQuest = (questId: number) => {
    const q = openQuests.find((item) => item.id === questId);
    if (!q) return;
    if (session.state().active) {
      setPendingSwitchId(questId);
      return;
    }
    session.setPlan({
      title: q.title,
      subject: q.subject?.name ?? null,
      subjectId: q.subjectId,
      questId: q.id,
      goalId: q.goalId ?? q.goal?.id ?? null,
      goalTitle: q.goal?.title ?? null,
      subjectColor: q.subject ? subjectColour({ id: q.subject.id, color: q.subject.color }) : null,
      isStandaloneQuest: !(q.goalId ?? q.goal?.id),
    });
  };

  const confirmEndAndSwitch = () => {
    if (!targetQuest) return;
    setPendingSwitchId(null);
    session.end();
    session.setPlan({
      title: targetQuest.title,
      subject: targetQuest.subject?.name ?? null,
      subjectId: targetQuest.subjectId,
      questId: targetQuest.id,
      goalId: targetQuest.goalId ?? targetQuest.goal?.id ?? null,
      goalTitle: targetQuest.goal?.title ?? null,
      subjectColor: targetQuest.subject ? subjectColour({ id: targetQuest.subject.id, color: targetQuest.subject.color }) : null,
      isStandaloneQuest: !(targetQuest.goalId ?? targetQuest.goal?.id),
    });
    session.start();
  };

  return (
    <ScrollView
      testID="focus-quest-info-tool"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}
    >
      {currentQuestId ? (
        <Stack gap="sm">
          <Row justify="space-between" align="center">
            <Text variant="subheading" style={{ flex: 1 }}>{questDetail?.title ?? active?.title ?? plan?.title ?? "Selected quest"}</Text>
            {questDetail?.difficulty ? (
              <View style={{ paddingHorizontal: space.xs + 2, paddingVertical: 2, borderRadius: shape.radius.xs, backgroundColor: color.sunken }}>
                <Text variant="micro" tone="soft">{questDetail.difficulty}</Text>
              </View>
            ) : null}
          </Row>

          {questDetail?.subject?.name || active?.subject || plan?.subject ? (
            <Row gap="xs" align="center">
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: currentSubjectId ? subjectColour({ id: currentSubjectId, color: questDetail?.subject?.color ?? active?.subjectColor }) : color.accent.ink,
                }}
              />
              <Text variant="small" tone="soft">
                {questDetail?.subject?.name ?? active?.subject ?? plan?.subject}
              </Text>
            </Row>
          ) : null}

          {questDetail?.description ? (
            <Text variant="small" tone="soft">{questDetail.description}</Text>
          ) : !questDetail && backend ? (
            <Activity label="Loading quest details" />
          ) : null}

          {plannedMin ? (
            <Stack gap="xs">
              <Row justify="space-between">
                <Text variant="caption" tone="soft">Quest time</Text>
                <Text variant="caption" tone="soft">
                  {formatMinutes(elapsedMin)} / {formatMinutes(plannedMin)}
                </Text>
              </Row>
              <Progress value={Math.min(1, elapsedMin / Math.max(1, plannedMin))} label="Quest progress" />
            </Stack>
          ) : null}

          {questDetail?.subjectNode ? (
            <Stack gap="xs" style={{ padding: space.sm, borderRadius: shape.radius.md, backgroundColor: color.sunken }}>
              <Text variant="caption" tone="soft">Topic node</Text>
              <Text variant="small">{questDetail.subjectNode.title}</Text>
            </Stack>
          ) : null}

          {linkedGoal ? (
            <Stack gap="xs" style={{ padding: space.sm, borderRadius: shape.radius.md, backgroundColor: color.sunken }}>
              <Row justify="space-between">
                <Text variant="caption" tone="soft">Goal</Text>
                <Text variant="caption" tone="soft">{goalCompleted}/{goalTotal} quests</Text>
              </Row>
              <Text variant="small">{linkedGoal.title}</Text>
              {goalTotal > 0 ? <Progress value={goalCompleted / goalTotal} label="Goal completion" /> : null}
            </Stack>
          ) : null}
        </Stack>
      ) : (
        <Stack gap="xs">
          <Text variant="small">No quest attached to this block</Text>
          <Text variant="caption" tone="soft">
            {active?.subject ?? plan?.subject
              ? `Studying ${active?.subject ?? plan?.subject} as an open session.`
              : "Pick an open quest below or stay on an open study session."}
          </Text>
        </Stack>
      )}

      {openQuests.length > 0 ? (
        <>
          <Divider />
          <Stack gap="xs">
            <Text variant="label">Today&apos;s open quests</Text>
            {openQuests.map((q) => (
              <ListRow
                key={q.id}
                title={q.title}
                detail={q.subject?.name ?? "Standalone quest"}
                selected={q.id === currentQuestId}
                onPress={() => switchToQuest(q.id)}
              />
            ))}
          </Stack>
        </>
      ) : null}

      <Dialog
        open={targetQuest !== null}
        onClose={() => setPendingSwitchId(null)}
        title="Switch quest?"
        message={
          targetQuest
            ? `Ending the current block saves your elapsed time and starts "${targetQuest.title}".`
            : ""
        }
        actions={[
          { label: "Keep studying", onPress: () => setPendingSwitchId(null) },
          { label: "End & switch", variant: "emphasis", onPress: confirmEndAndSwitch },
        ]}
      />
    </ScrollView>
  );
}
