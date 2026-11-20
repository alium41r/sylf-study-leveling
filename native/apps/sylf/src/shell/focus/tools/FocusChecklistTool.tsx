import { useState } from "react";
import { ScrollView } from "react-native";
import { Button, Checkbox, IconButton, Progress, Row, Stack, Text, TextField, useTheme } from "@sylf/design-system";
import { useSessionState, useStudySession } from "../../context";

export function FocusChecklistTool() {
  const { space } = useTheme();
  const session = useStudySession();
  const state = useSessionState();
  const [draft, setDraft] = useState("");

  const items = state.active ? state.active.objectives ?? [] : state.pendingObjectives ?? [];
  const doneCount = items.filter((item) => item.done).length;
  const fraction = items.length ? doneCount / items.length : 0;

  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (session.addObjective(trimmed)) setDraft("");
  };

  return (
    <ScrollView
      testID="focus-checklist-tool"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}
    >
      <Stack gap="xs">
        <Row justify="space-between" align="center">
          <Text variant="label">Session objectives</Text>
          <Text variant="caption" tone="soft">
            {items.length ? `${doneCount} of ${items.length} done` : "Add up to 20 items"}
          </Text>
        </Row>
        {items.length ? <Progress value={fraction} label="Objectives completed" /> : null}
      </Stack>

      <Row gap="xs" align="flex-end">
        <Stack flex={1}>
          <TextField
            label="New objective"
            hideLabel
            placeholder="Add an objective for this block…"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={submit}
          />
        </Stack>
        <Button title="Add" size="small" variant="emphasis" disabled={!draft.trim() || items.length >= 20} onPress={submit} />
      </Row>

      {items.length === 0 ? (
        <Text variant="caption" tone="soft">
          Keep a lightweight checklist here — unfinished items can carry over to your next session when you finish.
        </Text>
      ) : (
        <Stack gap="xs">
          {items.map((item) => (
            <Row key={item.id} gap="xs" align="center" justify="space-between">
              <Stack flex={1} style={{ minWidth: 0 }}>
                <Checkbox
                  label={item.text}
                  value={item.done}
                  onChange={() => session.toggleObjective(item.id)}
                />
              </Stack>
              <IconButton
                icon="close"
                size="small"
                bare
                label={`Remove ${item.text}`}
                onPress={() => session.removeObjective(item.id)}
              />
            </Row>
          ))}
        </Stack>
      )}

      {doneCount > 0 ? (
        <Row justify="space-between" align="center">
          <Button title="Clear completed" size="small" variant="ghost" onPress={() => session.clearObjectives("done")} />
          <Button title="Clear all" size="small" variant="ghost" onPress={() => session.clearObjectives("all")} />
        </Row>
      ) : items.length > 0 ? (
        <Button title="Clear all" size="small" variant="ghost" onPress={() => session.clearObjectives("all")} />
      ) : null}
    </ScrollView>
  );
}
