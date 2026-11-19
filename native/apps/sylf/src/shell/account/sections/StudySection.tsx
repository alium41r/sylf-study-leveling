// Study in the account is a doorway, not a second copy. Daily target and rest days belong to Plan, rhythms & Focus Space settings live with Timer.
import { View } from "react-native";
import { ListRow, Stack, Text } from "@sylf/design-system";
import { useLiveBackend } from "../../backend";
import { useHomeNavigation } from "../../context";
import { LabeledToggle } from "../../focus/LabeledToggle";
import { focusPreferencesStore, useFocusPreferences } from "../../focus/preferences";
import { formatMinutes } from "../../../spaces/home/format";
import { useScheduleLine } from "../useSchedule";
import { AccountSection } from "./Section";

export function StudySection({ onPlace, onLeave }: { onPlace: (id: string, y: number) => void; onLeave: () => void }) {
  const backend = useLiveBackend();
  const navigation = useHomeNavigation();
  const schedule = useScheduleLine();
  const focusPrefs = useFocusPreferences();
  const go = (open: () => void) => { onLeave(); open(); };
  return (
    <AccountSection id="study" title="Study" onPlace={onPlace}>
      <Stack gap="xs">
        <View testID="account-study-target">
          <ListRow
            title="Daily target and rest days"
            detail={schedule ? `${formatMinutes(schedule.dailyGoalMinutes)} a day. ${schedule.restLine}` : "Set in Plan"}
            onPress={() => go(() => { navigation.select("plan"); navigation.setView("plan", "quests"); })}
          />
        </View>
        <View testID="account-study-rhythm">
          <ListRow
            title="Rhythms, custom intervals & Focus Space"
            detail={`Timer: ${focusPrefs.timer.style} · ${focusPrefs.distraction.quietModeDefault ? "Quiet Mode on" : "Quiet Mode off"}`}
            onPress={() => go(() => navigation.select("focus"))}
          />
        </View>
        <View testID="account-study-subjects">
          <ListRow
            title="Subjects"
            detail="Add, rename and archive them in Plan"
            onPress={() => go(() => { navigation.select("plan"); navigation.setView("plan", "quests"); })}
          />
        </View>
      </Stack>
      <Stack gap="sm">
        <LabeledToggle
          label="Quiet Mode in Focus Space"
          value={focusPrefs.distraction.quietModeDefault}
          onChange={(quietModeDefault) => focusPreferencesStore.setDistraction({ quietModeDefault })}
        />
        <LabeledToggle
          label="Phase transition chimes"
          value={focusPrefs.distraction.breakChime}
          onChange={(breakChime) => focusPreferencesStore.setDistraction({ breakChime })}
        />
        <LabeledToggle
          label="Keep screen awake during Focus Space"
          value={focusPrefs.distraction.keepAwake}
          onChange={(keepAwake) => focusPreferencesStore.setDistraction({ keepAwake })}
        />
      </Stack>
      {backend ? null : <Text variant="caption" tone="soft">Sign in to keep these on every device.</Text>}
    </AccountSection>
  );
}
