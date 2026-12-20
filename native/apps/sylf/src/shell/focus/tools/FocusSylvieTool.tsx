import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import type { SylvieFocusContext } from "@sylf/backend";
import { formatSessionClock } from "@sylf/spaces";
import { Activity, Button, Chip, IconButton, Plane, Row, Stack, Text, TextField, useTheme } from "@sylf/design-system";
import { useAuth, useLiveBackend, useOptionalResource } from "../../backend";
import { usePlatformAdapters, useSessionState, useStudySession } from "../../context";
import { RichText } from "../../rich-text/RichText";
import { SylvieChoicesButton, SylvieChosen } from "../../sylvie/SylvieChoices";
import { sylvieSkills, sylvieThinking } from "../../sylvie/choices";
import { useSylvieTurn } from "../../sylvie/useSylvieTurn";
import { useFocusPreferences } from "../preferences";
import { useStudyReference } from "../study";
import { getCurrentScratchpadExcerpt, scratchpadStorageKey } from "./FocusScratchpadTool";
import { SylvieContextInspector } from "./SylvieContextInspector";

const QUICK_PROMPTS = [
  "Quiz me on this topic",
  "Break down my next step",
  "Summarize my progress so far",
];

/** The key her include choices are kept under here, as a Workspace window uses its id. */
const CHOICES_KEY = "focus-sylvie";

export function FocusSylvieTool() {
  const { color, shape, space } = useTheme();
  const backend = useLiveBackend();
  const { userId } = useAuth();
  const adapters = usePlatformAdapters();
  const session = useStudySession();
  const sessionState = useSessionState();
  const prefs = useFocusPreferences();
  const sylvie = useSylvieTurn(backend);

  const defaultQuestId = sessionState.active?.questId ?? sessionState.plan?.questId ?? null;
  const [overrideQuestId, setOverrideQuestId] = useState<number | null>(defaultQuestId);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [draft, setDraft] = useState("");

  const questsRes = useMemo(
    () =>
      backend
        ? backend.resources.resource({
            key: "focus-sylvie-quests",
            tags: ["plan", "today"],
            ttlMs: 60_000,
            load: (signal) => backend.reads.questsToday(signal),
          })
        : null,
    [backend]
  );
  const quests = useOptionalResource(questsRes)?.data ?? [];

  const activeQuestId = overrideQuestId ?? defaultQuestId;
  const activeSubjectId = sessionState.active?.subjectId ?? sessionState.plan?.subjectId ?? null;
  const activeGoalId = sessionState.active?.goalId ?? sessionState.plan?.goalId ?? null;

  const { reference, loading: loadingRef } = useStudyReference(
    { questId: activeQuestId, subjectId: activeSubjectId, goalId: activeGoalId },
    Boolean(backend && (prefs.sylvieSharing.includeQuest || prefs.sylvieSharing.includeGoal))
  );

  const scratchpadKey = scratchpadStorageKey(
    userId,
    sessionState.active?.clientKey ?? null,
    activeQuestId,
    activeSubjectId
  );
  const scratchpadExcerpt = getCurrentScratchpadExcerpt(adapters?.preferences, scratchpadKey);

  const buildFocusContext = (): SylvieFocusContext => {
    const sharing = prefs.sylvieSharing;
    const readout = session.readout();
    const objectives = sessionState.active?.objectives ?? sessionState.pendingObjectives ?? [];
    return {
      ...(sharing.includeQuest && activeQuestId ? { questId: activeQuestId } : {}),
      ...(activeSubjectId ? { subjectId: activeSubjectId } : {}),
      ...(sharing.includeGoal && activeGoalId ? { goalId: activeGoalId } : {}),
      includeQuest: sharing.includeQuest,
      includeGoal: sharing.includeGoal,
      includeTimer: sharing.includeTimer,
      includeObjectives: sharing.includeObjectives,
      includeScratchpad: sharing.includeScratchpad,
      ...(sharing.includeTimer
        ? {
            sessionMode: sessionState.active?.phase?.mode ?? sessionState.mode ?? "countdown",
            phase: readout.phase,
            elapsedSeconds: readout.focusSeconds,
            targetSeconds: sessionState.active?.length ? sessionState.active.length * 60 : null,
          }
        : {}),
      ...(sharing.includeObjectives && objectives.length
        ? { objectives: objectives.map((o) => ({ title: o.text, completed: o.done })) }
        : {}),
      ...(sharing.includeScratchpad && scratchpadExcerpt ? { scratchpadExcerpt } : {}),
    };
  };

  const ask = (promptText?: string) => {
    const message = (promptText ?? draft).trim();
    if (!message || !backend) return;
    if (!promptText) setDraft("");
    void sylvie.send(message, [], {
      thinking: sylvieThinking.level(),
      skills: sylvieSkills.get(CHOICES_KEY),
      focusContext: buildFocusContext(),
      focus: {
        ...(prefs.sylvieSharing.includeQuest && activeQuestId ? { questId: activeQuestId } : {}),
        ...(activeSubjectId ? { subjectId: activeSubjectId } : {}),
        ...(prefs.sylvieSharing.includeGoal && activeGoalId ? { goalId: activeGoalId } : {}),
      },
    });
  };

  if (!backend) {
    return (
      <Stack gap="sm" testID="focus-sylvie-tool">
        <Text variant="small">Sign in to study with Sylvie</Text>
        <Text variant="caption" tone="soft">
          Sylvie runs only on your signed-in account and respects the exact privacy checkboxes you allow per block.
        </Text>
      </Stack>
    );
  }

  return (
    <Stack gap="sm" flex={1} testID="focus-sylvie-tool">
      <Row justify="space-between" align="center">
        <Text variant="caption" tone="soft">
          {prefs.sylvieSharing.includeTimer ? `Timer: ${formatSessionClock(session.readout().focusSeconds)}` : "Scoped study help"}
        </Text>
        <Row gap="xs">
          <Button
            title={inspectOpen ? "Hide context" : "Context settings"}
            size="small"
            variant="ghost"
            onPress={() => setInspectOpen((v) => !v)}
          />
          {sylvie.asked ? (
            <IconButton icon="reset" size="small" bare label="New Sylvie conversation" onPress={() => { sylvieSkills.clear(CHOICES_KEY); sylvie.reset(); }} />
          ) : null}
        </Row>
      </Row>

      {inspectOpen ? (
        <SylvieContextInspector
          quests={quests}
          selectedQuestId={activeQuestId}
          onSelectQuestId={setOverrideQuestId}
          reference={reference}
          loadingRef={loadingRef}
          scratchpadPresent={scratchpadExcerpt.length > 0}
        />
      ) : null}

      <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ gap: space.sm }}>
        {!sylvie.asked ? (
          <Stack gap="xs" style={{ paddingVertical: space.xs }}>
            <Text variant="caption" tone="soft">Quick starters:</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
              {QUICK_PROMPTS.map((q) => (
                <Chip key={q} label={q} selected={false} onPress={() => ask(q)} />
              ))}
            </View>
          </Stack>
        ) : (
          <Stack gap="sm">
            <View
              style={{
                padding: space.sm,
                backgroundColor: color.sunken,
                borderRadius: shape.radius.md,
                borderWidth: 1,
                borderColor: color.line,
              }}
            >
              <Text variant="small">{sylvie.asked}</Text>
            </View>

            {sylvie.status && sylvie.working ? (
              <Row gap="xs" align="center">
                <Activity label={sylvie.status} />
                <Text variant="caption" tone="soft">{sylvie.status}</Text>
              </Row>
            ) : null}

            {sylvie.text ? <RichText text={sylvie.text} /> : null}

            {sylvie.failure ? (
              <Text variant="caption" tone="critical">{sylvie.failure}</Text>
            ) : null}

            {sylvie.proposal ? (
              <Plane level="float" radius="md" style={{ padding: space.sm, borderWidth: 1, borderColor: color.accent.ink, gap: space.xs }}>
                <Text variant="small">{sylvie.proposal.summary}</Text>
                <Row gap="xs">
                  <Button title="Confirm" size="small" variant="emphasis" onPress={() => void sylvie.confirm()} />
                  <Button title="Dismiss" size="small" variant="ghost" onPress={sylvie.dismiss} />
                </Row>
              </Plane>
            ) : null}
          </Stack>
        )}
      </ScrollView>

      <SylvieChosen windowId={CHOICES_KEY} />
      <Row gap="xs" align="flex-end" style={{ borderTopWidth: 1, borderTopColor: color.line, paddingTop: space.sm }}>
        <Stack flex={1}>
          <TextField
            label="Ask Sylvie"
            hideLabel
            placeholder="Ask Sylvie about this block…"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => ask()}
          />
        </Stack>
        <SylvieChoicesButton windowId={CHOICES_KEY} disabled={sylvie.working} />
        <Button
          title="Ask"
          size="small"
          variant="emphasis"
          icon="sylvie"
          disabled={sylvie.working || !draft.trim()}
          onPress={() => ask()}
        />
      </Row>
    </Stack>
  );
}
