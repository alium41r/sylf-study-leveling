import { View } from "react-native";
import { modes } from "@sylf/shared";
import { Chip, Divider, Row, Slider, Stack, Text, useTheme } from "@sylf/design-system";
import {
  SESSION_LENGTHS,
  SESSION_MODES,
  sessionCustomIntervals,
  sessionModeSettings,
  type SessionLength,
  type SessionMode,
} from "@sylf/spaces";
import { useSessionState, useStudySession } from "../context";
import { LabeledToggle } from "./LabeledToggle";

const CUSTOM_STEP = 1;

export function ModeChooser({ compact = false }: { compact?: boolean }) {
  const { space } = useTheme();
  const session = useStudySession();
  const state = useSessionState();
  const locked = state.active !== null;
  const activeMode: SessionMode = state.mode ?? "countdown";
  const custom = sessionCustomIntervals(state);

  const lengthChips = (
    <View role="radiogroup" aria-label="Session length" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
      {SESSION_LENGTHS.map((val: SessionLength) => (
        <Chip
          key={String(val)}
          radio
          disabled={locked}
          label={val === null ? "Stopwatch" : `${val} min`}
          selected={state.length === val}
          onPress={() => session.setLength(val)}
        />
      ))}
    </View>
  );

  const modeOption = (mode: SessionMode): { id: SessionMode; name: string; summary: string } => {
    if (mode === "countdown") return { id: "countdown", name: "Countdown", summary: "Single focused block or stopwatch" };
    if (mode === "custom") {
      return {
        id: "custom",
        name: "Custom",
        summary: `${custom.focusMinutes}/${custom.shortBreakMinutes} min × ${custom.cyclesBeforeLongBreak}`,
      };
    }
    const def = modes.studyMode(mode);
    return { id: mode, name: def?.name ?? mode, summary: def?.description ?? "" };
  };

  return (
    <Stack gap={compact ? "sm" : "md"} testID="focus-mode-chooser">
      <Stack gap="xs">
        <Row justify="space-between" align="center">
          <Text variant="label">Rhythm</Text>
          {locked ? <Text variant="caption" tone="soft">Locked during active session</Text> : null}
        </Row>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {SESSION_MODES.map((m) => {
            const meta = modeOption(m);
            return (
              <Chip
                key={m}
                radio
                disabled={locked}
                label={meta.name}
                selected={activeMode === m}
                onPress={() => session.setMode(m)}
              />
            );
          })}
        </View>
        <Text variant="caption" tone="soft">
          {modeOption(activeMode).summary}
        </Text>
      </Stack>

      {activeMode === "countdown" ? (
        <Stack gap="xs">
          <Text variant="caption" tone="soft">Block length</Text>
          {lengthChips}
        </Stack>
      ) : null}

      {activeMode === "custom" ? (
        <Stack gap="sm">
          <Divider />
          <Slider
            label="Focus block"
            min={5}
            max={120}
            step={CUSTOM_STEP}
            disabled={locked}
            value={custom.focusMinutes}
            format={(v) => `${Math.round(v)} min`}
            onChange={(focusMinutes) => session.setCustomIntervals({ focusMinutes: Math.round(focusMinutes) })}
          />
          <Slider
            label="Short break"
            min={1}
            max={45}
            step={CUSTOM_STEP}
            disabled={locked}
            value={custom.shortBreakMinutes}
            format={(v) => `${Math.round(v)} min`}
            onChange={(shortBreakMinutes) => session.setCustomIntervals({ shortBreakMinutes: Math.round(shortBreakMinutes) })}
          />
          <Slider
            label="Long break"
            min={5}
            max={60}
            step={CUSTOM_STEP}
            disabled={locked}
            value={custom.longBreakMinutes}
            format={(v) => `${Math.round(v)} min`}
            onChange={(longBreakMinutes) => session.setCustomIntervals({ longBreakMinutes: Math.round(longBreakMinutes) })}
          />
          <Slider
            label="Rounds before long break"
            min={1}
            max={8}
            step={CUSTOM_STEP}
            disabled={locked}
            value={custom.cyclesBeforeLongBreak}
            format={(v) => `${Math.round(v)}×`}
            onChange={(cyclesBeforeLongBreak) => session.setCustomIntervals({ cyclesBeforeLongBreak: Math.round(cyclesBeforeLongBreak) })}
          />
          <LabeledToggle
            label="Auto-start breaks"
            value={custom.autoStartBreak}
            disabled={locked}
            onChange={(autoStartBreak) => session.setCustomIntervals({ autoStartBreak })}
          />
          <LabeledToggle
            label="Auto-start next focus"
            value={custom.autoStartFocus}
            disabled={locked}
            onChange={(autoStartFocus) => session.setCustomIntervals({ autoStartFocus })}
          />
        </Stack>
      ) : null}

      {activeMode !== "countdown" && activeMode !== "custom" ? (() => {
        const def = modes.studyMode(activeMode);
        if (!def.settings.length) return null;
        const current = sessionModeSettings(state, activeMode);
        return (
          <Stack gap="sm">
            <Divider />
            {def.settings.map((setting) => {
              const value = current[setting.key] ?? setting.value;
              if (typeof setting.value === "boolean") {
                return (
                  <LabeledToggle
                    key={setting.key}
                    label={setting.label}
                    value={Boolean(value)}
                    disabled={locked}
                    onChange={(next) => session.setModeSetting(activeMode, setting.key, next)}
                  />
                );
              }
              if (typeof setting.value === "number") {
                return (
                  <Slider
                    key={setting.key}
                    label={setting.label}
                    min={setting.min ?? 1}
                    max={setting.max ?? 120}
                    step={CUSTOM_STEP}
                    disabled={locked}
                    value={Number(value)}
                    format={(v) => `${Math.round(v)}${setting.unit ?? ""}`}
                    onChange={(next) => session.setModeSetting(activeMode, setting.key, Math.round(next))}
                  />
                );
              }
              return null;
            })}
          </Stack>
        );
      })() : null}
    </Stack>
  );
}
