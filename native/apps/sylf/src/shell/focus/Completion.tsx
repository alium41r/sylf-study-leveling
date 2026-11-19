import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Activity, Badge, Button, Checkbox, Divider, Plane, Row, Stack, Text, useTheme } from "@sylf/design-system";
import { formatSessionClock, speakSessionClock, type EndedSession } from "@sylf/spaces";
import { useLiveBackend } from "../backend";
import { useSessionState, useSpacesStore, useStudySession } from "../context";

export function Completion({
  initial,
  onAnother,
  onDone,
}: {
  initial: EndedSession;
  onAnother: () => void;
  onDone: () => void;
}) {
  const { color, shape, space } = useTheme();
  const backend = useLiveBackend();
  const session = useStudySession();
  const state = useSessionState();
  const spaces = useSpacesStore();

  const record = state.ended.find((item) => item.clientKey === initial.clientKey) ?? initial;
  const unfinished = (record.objectives ?? []).filter((o) => !o.done);
  const [carryOver, setCarryOver] = useState(unfinished.length > 0);
  const [fallbackReceipt, setFallbackReceipt] = useState<{ xp: number } | null>(null);

  useEffect(() => {
    if (!backend || record.settlement || !record.serverId) return;
    const controller = new AbortController();
    void backend.reads.focus
      .receipt(record.serverId, controller.signal)
      .then((res) => setFallbackReceipt({ xp: res.xp }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [backend, record.serverId, record.settlement]);

  const applyCarryAndFinish = (nextAction: () => void) => {
    if (carryOver && unfinished.length > 0) {
      session.carryUnfinishedObjectives(record.clientKey);
    }
    nextAction();
  };

  const totalSec = record.focusSeconds + record.breakSeconds;
  const focusRatio = totalSec > 0 ? Math.round((record.focusSeconds / totalSec) * 100) : 100;
  const settlement = record.settlement;

  return (
    <View
      testID="focus-completion-card"
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: space.lg,
      }}
    >
      <Plane
        level="float"
        radius="xl"
        style={{
          width: "100%",
          maxWidth: 460,
          maxHeight: "90%",
          borderRadius: shape.radius.xl,
          borderWidth: 1,
          borderColor: color.lineStrong,
          overflow: "hidden",
        }}
      >
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space.xl, gap: space.lg }}>
          <Stack gap="xs" align="center">
            <Badge label={record.saved ? "Saved to study record" : backend ? "Saving session…" : "Saved on this device"} />
            <Text variant="title" align="center" style={{ marginTop: space.xs }}>
              {record.title}
            </Text>
            {record.subject ? (
              <Text variant="small" tone="soft" align="center">
                {record.subject}
              </Text>
            ) : null}
          </Stack>

          <Row justify="space-between" style={{ paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: shape.radius.md, backgroundColor: color.sunken }}>
            <Stack align="center" gap="hair" flex={1}>
              <Text variant="readout">{formatSessionClock(record.focusSeconds)}</Text>
              <Text variant="caption" tone="soft">Focused</Text>
            </Stack>
            <Stack align="center" gap="hair" flex={1}>
              <Text variant="readout">{formatSessionClock(record.breakSeconds)}</Text>
              <Text variant="caption" tone="soft">Break</Text>
            </Stack>
            <Stack align="center" gap="hair" flex={1}>
              <Text variant="readout">{focusRatio}%</Text>
              <Text variant="caption" tone="soft">Focus rate</Text>
            </Stack>
          </Row>

          {record.awayCount ? (
            <Text variant="caption" tone="soft" align="center">
              Returned from away {record.awayCount} {record.awayCount === 1 ? "time" : "times"} during this block.
            </Text>
          ) : null}

          {settlement ? (
            <Stack gap="sm" style={{ padding: space.md, borderRadius: shape.radius.md, backgroundColor: color.sunken }}>
              <Row justify="space-between" align="center">
                <Text variant="label">Session rewards</Text>
                <Text variant="caption" tone="accent">
                  Level {settlement.level} · Rank {settlement.hunterRank}
                </Text>
              </Row>
              <Row gap="lg" wrap>
                <Stack gap="hair">
                  <Text variant="value">+{settlement.xpGained} XP</Text>
                  <Text variant="caption" tone="soft">Experience</Text>
                </Stack>
                <Stack gap="hair">
                  <Text variant="value">+{settlement.totalSylphEarned} Sylph</Text>
                  <Text variant="caption" tone="soft">Currency</Text>
                </Stack>
                {settlement.hpHealed > 0 ? (
                  <Stack gap="hair">
                    <Text variant="value" tone="positive">+{settlement.hpHealed} HP</Text>
                    <Text variant="caption" tone="soft">Healed</Text>
                  </Stack>
                ) : null}
              </Row>
              {settlement.questCompleted ? (
                <Text variant="caption" tone="positive">
                  Quest completed (+{settlement.questXp} XP, +{settlement.questSylph} Sylph)
                </Text>
              ) : null}
              {settlement.didRankUp ? (
                <Text variant="caption" tone="accent">
                  Promoted to Rank {settlement.hunterRank}!
                </Text>
              ) : null}
              {settlement.levelsGained > 0 ? (
                <Text variant="caption" tone="accent">
                  +{settlement.levelsGained} {settlement.levelsGained === 1 ? "level" : "levels"} gained
                </Text>
              ) : null}
            </Stack>
          ) : fallbackReceipt ? (
            <Row justify="center" gap="sm">
              <Text variant="small" tone="soft">Earned +{fallbackReceipt.xp} XP · {speakSessionClock(record.focusSeconds)}</Text>
            </Row>
          ) : backend && !record.saved ? (
            <Row justify="center" gap="sm" align="center">
              <Activity label="Finalizing rewards" />
              <Text variant="caption" tone="soft">Calculating rewards…</Text>
            </Row>
          ) : null}

          {unfinished.length > 0 ? (
            <>
              <Divider />
              <Checkbox
                label={`Carry ${unfinished.length} unfinished ${unfinished.length === 1 ? "objective" : "objectives"} into next session`}
                value={carryOver}
                onChange={setCarryOver}
              />
            </>
          ) : null}

          <Stack gap="sm">
            <Button
              title="Start another session"
              variant="emphasis"
              icon="play"
              fill
              onPress={() => applyCarryAndFinish(onAnother)}
            />
            <Row gap="sm">
              <Button
                title="Open Notes"
                variant="ghost"
                icon="notes"
                style={{ flex: 1 }}
                onPress={() =>
                  applyCarryAndFinish(() => {
                    onDone();
                    spaces.select("workspace");
                  })
                }
              />
              <Button
                title="Back to Timer"
                variant="ghost"
                style={{ flex: 1 }}
                onPress={() => applyCarryAndFinish(onDone)}
              />
            </Row>
          </Stack>
        </ScrollView>
      </Plane>
    </View>
  );
}
