// Study doorways: target, rest days, focus rhythms, and subjects with live schedule values. Daily target and rest days belong to Plan;
// rhythms and Focus Space settings live with Timer, and the three Focus Space switches are here too.
import { Text } from "@sylf/design-system";
import { useLiveBackend } from "../../backend";
import { LabeledToggle } from "../../focus/LabeledToggle";
import { focusPreferencesStore, useFocusPreferences } from "../../focus/preferences";
import { formatMinutes } from "../../../spaces/home/format";
import { useHomeNavigation } from "../../context";
import { useScheduleLine } from "../useSchedule";
import { AccountSection, SettingsGroup, SettingsRow } from "./Section";

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatRestValue(restDays: number[]): string {
  const labels = [...restDays].sort((a, b) => a - b).map((day) => SHORT_DAYS[day]).filter(Boolean);
  return labels.length ? labels.join(", ") : "None";
}

export function StudySection({ onLeave }: { onLeave: () => void }) {
  const navigation = useHomeNavigation();
  const schedule = useScheduleLine();
  const backend = useLiveBackend();
  const focusPrefs = useFocusPreferences();
  const go = (action: () => void) => {
    action();
    onLeave();
  };

  return (
    <AccountSection title="Study" testID="account-section-study">
      <SettingsGroup label="Target & rest">
        <SettingsRow
          icon="today"
          title="Daily target"
          value={schedule ? `${formatMinutes(schedule.dailyGoalMinutes)} / day` : "Set in Plan"}
          testID="account-study-target"
          onPress={() => go(() => { navigation.select("plan"); navigation.setView("plan", "quests"); })}
          divider
        />
        <SettingsRow
          icon="calendar"
          title="Rest days"
          value={schedule ? formatRestValue(schedule.restDays) : "Set in Plan"}
          testID="account-study-rest"
          onPress={() => go(() => { navigation.select("plan"); navigation.setView("plan", "quests"); })}
        />
      </SettingsGroup>

      <SettingsGroup label="Workspace & subjects">
        <SettingsRow
          icon="timer"
          title="Rhythms & breaks"
          value={`${focusPrefs.timer.style} · Quiet Mode ${focusPrefs.distraction.quietModeDefault ? "on" : "off"}`}
          testID="account-study-rhythm"
          onPress={() => go(() => navigation.select("focus"))}
          divider
        />
        <SettingsRow
          icon="folder"
          title="Subjects"
          value="Manage in Plan"
          testID="account-study-subjects"
          onPress={() => go(() => { navigation.select("plan"); navigation.setView("plan", "quests"); })}
        />
      </SettingsGroup>

      <SettingsGroup label="Focus Space">
        <LabeledToggle label="Quiet Mode in Focus Space" value={focusPrefs.distraction.quietModeDefault} onChange={(quietModeDefault) => focusPreferencesStore.setDistraction({ quietModeDefault })} />
        <LabeledToggle label="Phase transition chimes" value={focusPrefs.distraction.breakChime} onChange={(breakChime) => focusPreferencesStore.setDistraction({ breakChime })} />
        <LabeledToggle label="Keep screen awake during Focus Space" value={focusPrefs.distraction.keepAwake} onChange={(keepAwake) => focusPreferencesStore.setDistraction({ keepAwake })} />
      </SettingsGroup>
      {backend ? null : <Text variant="caption" tone="soft">Sign in to keep these on every device.</Text>}
    </AccountSection>
  );
}
