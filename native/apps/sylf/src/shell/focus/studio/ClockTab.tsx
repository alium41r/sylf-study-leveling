import { Divider, Segmented, Slider, Stack, Text } from "@sylf/design-system";
import { View } from "react-native";
import { Chip, useTheme } from "@sylf/design-system";
import {
  focusPreferencesStore,
  useFocusPreferences,
  type TimerFontFamily,
  type TimerPosition,
  type TimerStyleId,
} from "../preferences";
import { LabeledToggle } from "../LabeledToggle";

const STYLES: { value: TimerStyleId; label: string }[] = [
  { value: "dial", label: "Dial" },
  { value: "digital", label: "Digital" },
  { value: "numerals", label: "Numerals" },
  { value: "compact", label: "Compact" },
];

const FONTS: { value: TimerFontFamily; label: string }[] = [
  { value: "instrument", label: "Instrument" },
  { value: "voice", label: "Voice" },
  { value: "system", label: "System" },
];

const POSITIONS: { value: TimerPosition; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "upper", label: "Upper" },
  { value: "center", label: "Center" },
  { value: "lower", label: "Lower" },
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
];

export function ClockTab() {
  const { space } = useTheme();
  const { timer } = useFocusPreferences();

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text variant="label">Timer design</Text>
        <Segmented<TimerStyleId>
          label="Timer design"
          value={timer.style}
          options={STYLES}
          onChange={(style) => focusPreferencesStore.setTimer({ style })}
        />
        <Text variant="caption" tone="soft">
          {timer.style === "digital"
            ? "Containerless readout floating directly over your scene."
            : timer.style === "dial"
            ? "Precision circular ring container with live progress arc."
            : timer.style === "numerals"
            ? "Framed editorial serif timer card."
            : "Compact status bar pill."}
        </Text>
      </Stack>

      <Stack gap="xs">
        <Text variant="label">Typography</Text>
        <Segmented<TimerFontFamily>
          fit
          label="Timer typography"
          value={timer.font}
          options={FONTS}
          onChange={(font) => focusPreferencesStore.setTimer({ font })}
        />
      </Stack>

      <Slider
        label="Clock size"
        min={0.75}
        max={1.4}
        step={0.05}
        value={timer.scale}
        format={(v) => `${Math.round(v * 100)}%`}
        onChange={(scale) => focusPreferencesStore.setTimer({ scale })}
      />

      <Stack gap="xs">
        <Text variant="label">Placement</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {POSITIONS.map((pos) => (
            <Chip
              key={pos.value}
              radio
              label={pos.label}
              selected={timer.position === pos.value}
              onPress={() => focusPreferencesStore.setTimer({ position: pos.value })}
            />
          ))}
        </View>
      </Stack>

      <Divider />

      <Stack gap="sm">
        <Text variant="label">Visible elements</Text>
        <LabeledToggle
          label="Hide time"
          hint="Replace ticking digits with a calm in-session state"
          value={timer.hideTime}
          onChange={(hideTime) => focusPreferencesStore.setTimer({ hideTime })}
        />
        <LabeledToggle
          label="Show seconds"
          value={timer.showSeconds}
          disabled={timer.hideTime}
          onChange={(showSeconds) => focusPreferencesStore.setTimer({ showSeconds })}
        />
        <LabeledToggle
          label="Show rhythm & phase bar"
          value={timer.showPhaseBar}
          onChange={(showPhaseBar) => focusPreferencesStore.setTimer({ showPhaseBar })}
        />
        <LabeledToggle
          label="Show subject & quest"
          value={timer.showSubjectContext}
          onChange={(showSubjectContext) => focusPreferencesStore.setTimer({ showSubjectContext })}
        />
        <LabeledToggle
          label="Show studied today"
          value={timer.showStudiedToday}
          onChange={(showStudiedToday) => focusPreferencesStore.setTimer({ showStudiedToday })}
        />
        <LabeledToggle
          label="Show checklist badge"
          value={timer.showChecklistProgress}
          onChange={(showChecklistProgress) => focusPreferencesStore.setTimer({ showChecklistProgress })}
        />
      </Stack>
    </Stack>
  );
}
