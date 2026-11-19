import { Divider, Segmented, Slider, Stack, Text } from "@sylf/design-system";
import { LabeledToggle } from "../LabeledToggle";
import { useFocusQuiet } from "../distraction/FocusQuietContext";
import { focusPreferencesStore, useFocusPreferences, type FocusThemeOverride } from "../preferences";

const THEME_MODES: { value: FocusThemeOverride; label: string }[] = [
  { value: "app", label: "Auto" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

export function VibeTab() {
  const { timer, distraction, vibe } = useFocusPreferences();
  const { quietMode, setQuietMode } = useFocusQuiet();

  return (
    <Stack gap="md">
      <Stack gap="sm">
        <Text variant="label">Zen mode & chrome</Text>
        <LabeledToggle
          label="Auto-hide controls when idle"
          hint="Keeps only the clock and scene visible while drawers are closed."
          value={timer.zenAutoHide}
          onChange={(zenAutoHide) => focusPreferencesStore.setTimer({ zenAutoHide })}
        />
        {timer.zenAutoHide ? (
          <Slider
            label="Hide after"
            min={3}
            max={30}
            step={1}
            value={timer.zenDelaySec}
            format={(v) => `${Math.round(v)}s`}
            onChange={(zenDelaySec) => focusPreferencesStore.setTimer({ zenDelaySec: Math.round(zenDelaySec) })}
          />
        ) : null}
        <LabeledToggle
          label="Show bottom-right tools dock"
          value={timer.showToolRail}
          onChange={(showToolRail) => focusPreferencesStore.setTimer({ showToolRail })}
        />
      </Stack>

      <Divider />

      <Stack gap="sm">
        <Text variant="label">Focus Space theme</Text>
        <Segmented<FocusThemeOverride>
          fit
          label="Focus Space theme override"
          value={vibe.themeOverride}
          options={THEME_MODES}
          onChange={(themeOverride) => focusPreferencesStore.setVibe({ themeOverride })}
        />
      </Stack>

      <Divider />

      <Stack gap="sm">
        <Text variant="label">Distraction & alerts</Text>
        <LabeledToggle
          label={quietMode ? "Quiet Mode (active now)" : "Quiet Mode"}
          hint="Defer level-up notices & hide non-critical banners until leaving Focus Space"
          value={quietMode}
          onChange={(next) => {
            setQuietMode(next);
            focusPreferencesStore.setDistraction({ quietModeDefault: next });
          }}
        />
        <LabeledToggle
          label="Phase transition chimes"
          value={distraction.breakChime}
          onChange={(breakChime) => focusPreferencesStore.setDistraction({ breakChime })}
        />
        <LabeledToggle
          label="Phase reminders when app is away"
          value={distraction.returnReminder}
          onChange={(returnReminder) => focusPreferencesStore.setDistraction({ returnReminder })}
        />
        <LabeledToggle
          label="Keep screen awake"
          value={distraction.keepAwake}
          onChange={(keepAwake) => focusPreferencesStore.setDistraction({ keepAwake })}
        />
        <Slider
          label="Away welcome-back threshold"
          min={5}
          max={60}
          step={5}
          value={distraction.awayThresholdSec}
          format={(v) => `${Math.round(v)}s`}
          onChange={(awayThresholdSec) => focusPreferencesStore.setDistraction({ awayThresholdSec: Math.round(awayThresholdSec) })}
        />
      </Stack>
    </Stack>
  );
}
