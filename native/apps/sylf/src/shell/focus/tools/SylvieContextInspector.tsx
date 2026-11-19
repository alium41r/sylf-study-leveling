import { View } from "react-native";
import { Divider, Select, Stack, Text, useTheme } from "@sylf/design-system";
import type { Quest, StudyReference } from "@sylf/backend";
import { LabeledToggle } from "../LabeledToggle";
import { focusPreferencesStore, useFocusPreferences } from "../preferences";

export function SylvieContextInspector({
  quests,
  selectedQuestId,
  onSelectQuestId,
  reference,
  loadingRef,
  scratchpadPresent,
}: {
  quests: Quest[];
  selectedQuestId: number | null;
  onSelectQuestId: (id: number | null) => void;
  reference: StudyReference | null;
  loadingRef: boolean;
  scratchpadPresent: boolean;
}) {
  const { color, shape, space } = useTheme();
  const { sylvieSharing } = useFocusPreferences();

  const options = [
    { value: "none", label: "Current session context" },
    ...quests.map((q) => ({ value: String(q.id), label: q.title })),
  ];

  return (
    <Stack
      gap="sm"
      style={{
        padding: space.sm,
        borderRadius: shape.radius.md,
        backgroundColor: color.sunken,
        borderWidth: 1,
        borderColor: color.line,
      }}
      testID="sylvie-context-inspector"
    >
      <Text variant="caption" tone="soft">
        Choose exactly what Sylvie can read during this study block:
      </Text>

      {quests.length > 0 ? (
        <Select
          label="Quest scope"
          value={selectedQuestId ? String(selectedQuestId) : "none"}
          options={options}
          onChange={(val) => onSelectQuestId(val === "none" ? null : Number(val))}
        />
      ) : null}

      <Stack gap="xs">
        <LabeledToggle
          label="Share active quest & topic"
          value={sylvieSharing.includeQuest}
          onChange={(includeQuest) => focusPreferencesStore.setSylvieSharing({ includeQuest })}
        />
        <LabeledToggle
          label="Share linked goal progress"
          value={sylvieSharing.includeGoal}
          onChange={(includeGoal) => focusPreferencesStore.setSylvieSharing({ includeGoal })}
        />
        <LabeledToggle
          label="Share timer phase & elapsed time"
          value={sylvieSharing.includeTimer}
          onChange={(includeTimer) => focusPreferencesStore.setSylvieSharing({ includeTimer })}
        />
        <LabeledToggle
          label="Share checklist objectives"
          value={sylvieSharing.includeObjectives}
          onChange={(includeObjectives) => focusPreferencesStore.setSylvieSharing({ includeObjectives })}
        />
        <LabeledToggle
          label="Share scratchpad excerpt"
          hint={scratchpadPresent ? "Opt-in per block (max 4,000 chars)" : "Scratchpad is currently empty"}
          value={sylvieSharing.includeScratchpad}
          onChange={(includeScratchpad) => focusPreferencesStore.setSylvieSharing({ includeScratchpad })}
        />
      </Stack>

      {(sylvieSharing.includeQuest || sylvieSharing.includeGoal) && (reference || loadingRef) ? (
        <>
          <Divider />
          <View style={{ gap: 4 }}>
            <Text variant="micro" tone="soft">
              {loadingRef ? "Verifying owned record…" : "Server-verified context Sylvie sees:"}
            </Text>
            {reference?.subject ? (
              <Text variant="caption">Subject: {reference.subject}</Text>
            ) : null}
            {reference?.quest?.title ? (
              <Text variant="caption" numberOfLines={2}>
                Quest: {reference.quest.title} ({reference.quest.status})
              </Text>
            ) : null}
            {reference?.goal?.title ? (
              <Text variant="caption" numberOfLines={1}>
                Goal: {reference.goal.title} ({reference.goal.completedQuests}/{reference.goal.totalQuests})
              </Text>
            ) : null}
          </View>
        </>
      ) : null}
    </Stack>
  );
}
