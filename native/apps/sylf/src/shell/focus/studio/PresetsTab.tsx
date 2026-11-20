import { useState } from "react";
import { Button, Divider, IconButton, ListRow, Row, Stack, Text, TextField, useNotice } from "@sylf/design-system";
import { sessionCustomIntervals } from "@sylf/spaces";
import { useAudio } from "../../audio/engine";
import { useSessionState, useStudySession } from "../../context";
import { applyFocusPresetWithRuntime } from "../applyPreset";
import { BUILTIN_FOCUS_PRESETS, focusPreferencesStore, useFocusPreferences } from "../preferences";

export function PresetsTab() {
  const notice = useNotice();
  const session = useStudySession();
  const sessionState = useSessionState();
  const prefs = useFocusPreferences();
  const audio = useAudio();
  const [name, setName] = useState("");

  const saveCurrent = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const saved = focusPreferencesStore.saveCustomPreset({
      name: trimmed,
      mode: sessionState.mode ?? "countdown",
      lengthMinutes: sessionState.length,
      customIntervals: sessionCustomIntervals(sessionState),
      audioMix: {
        masterVolume: audio.masterVolume,
        muted: audio.muted,
        layers: audio.layers.map((layer) => ({ id: layer.id, volume: layer.volume })),
      },
    });
    if (saved) {
      setName("");
      notice(`Saved preset "${saved.name}".`);
    }
  };

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text variant="label">Save current setup</Text>
        <TextField
          label="Preset name"
          placeholder="Name this setup"
          value={name}
          onChangeText={setName}
        />
        <Button
          title="Save preset"
          icon="bookmark"
          variant="ghost"
          disabled={!name.trim()}
          onPress={saveCurrent}
        />
      </Stack>

      {prefs.customPresets.length ? (
        <Stack gap="xs">
          <Text variant="label">Your presets</Text>
          {prefs.customPresets.map((preset) => (
            <Row key={preset.id} align="center" gap="xs">
              <Stack flex={1}>
                <ListRow
                  title={preset.name}
                  detail={`Clock: ${preset.timer.style}`}
                  selected={prefs.activePresetId === preset.id}
                  onPress={() => applyFocusPresetWithRuntime(preset.id, session)}
                />
              </Stack>
              <IconButton
                icon="trash"
                size="small"
                bare
                label={`Delete ${preset.name}`}
                onPress={() => focusPreferencesStore.deleteCustomPreset(preset.id)}
              />
            </Row>
          ))}
        </Stack>
      ) : null}

      <Divider />

      <Stack gap="xs">
        <Text variant="label">Curated setups</Text>
        {BUILTIN_FOCUS_PRESETS.map((preset) => (
          <ListRow
            key={preset.id}
            title={preset.name}
            detail={preset.description}
            selected={prefs.activePresetId === preset.id}
            onPress={() => applyFocusPresetWithRuntime(preset.id, session)}
          />
        ))}
      </Stack>

      <Divider />

      <Button
        title="Restore default appearance"
        icon="reset"
        variant="ghost"
        onPress={() => {
          focusPreferencesStore.restoreDefaults();
          notice("Restored Alpine Dawn Dial appearance.");
        }}
      />
    </Stack>
  );
}
