// Notifications: device alert permission + account notification switches arranged cleanly in SettingsRows.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Badge, Button, Callout, Placeholder, Stack, Toggle, useNotice, useTheme, type IconName } from "@sylf/design-system";
import type { NotificationKey } from "@sylf/backend";
import { useLiveBackend } from "../../backend";
import { alertPermission, requestAlertPermission, type AlertPermission } from "../../focus/alerts";
import { describeFailureText } from "../failure";
import { useNotificationPreferences } from "../useAccount";
import { AccountSection, SettingsGroup, SettingsRow } from "./Section";

const GROUPS: { title: string; items: { key: NotificationKey; label: string; icon: IconName }[] }[] = [
  {
    title: "Progress",
    items: [
      { key: "levelRankPromotions", label: "Level & rank changes", icon: "progress" },
      { key: "streakMilestones", label: "Streak milestones", icon: "today" },
      { key: "unlockedAchievements", label: "Honours to claim", icon: "bookmark" },
    ],
  },
  {
    title: "Study",
    items: [
      { key: "aiStudyPlans", label: "Study plans", icon: "planner" },
      { key: "questAssignments", label: "New quests", icon: "checkList" },
      { key: "scheduledFocusReminders", label: "Focus reminders", icon: "timer" },
    ],
  },
  {
    title: "Friends",
    items: [
      { key: "incomingFriendRequests", label: "Friend requests", icon: "circle" },
      { key: "directMessages", label: "Messages", icon: "mail" },
      { key: "groupActivity", label: "Study party activity", icon: "world" },
    ],
  },
];

const PERMISSION_BADGE: Record<AlertPermission, { label: string; tone: "positive" | "caution" | "neutral" }> = {
  granted: { label: "Allowed", tone: "positive" },
  undetermined: { label: "Not set", tone: "neutral" },
  denied: { label: "Blocked in system", tone: "caution" },
  unsupported: { label: "Unavailable", tone: "neutral" },
};

export function NotificationsSection() {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const result = useNotificationPreferences();
  const data = result?.data;
  const [permission, setPermission] = useState<AlertPermission | null>(null);
  const [savingKey, setSavingKey] = useState<NotificationKey | null>(null);

  useEffect(() => {
    let active = true;
    void alertPermission().then((next) => {
      if (active) setPermission(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const set = async (key: NotificationKey, value: boolean) => {
    if (!backend || savingKey !== null) return;
    setSavingKey(key);
    try {
      await backend.reads.account.saveNotificationPreferences({ [key]: value });
    } catch (error) {
      notice(describeFailureText(error));
    } finally {
      setSavingKey((current) => (current === key ? null : current));
      backend.resources.invalidate("account-notifications");
    }
  };

  const master = data?.masterEnabled !== false;

  return (
    <AccountSection title="Notifications" testID="account-section-notifications">
      {permission ? (
        <SettingsGroup label="This device">
          <SettingsRow
            icon="device"
            title="Study phase alerts"
            detail={permission === "denied" ? "Allow notifications in system settings" : undefined}
            badge={permission === "undetermined" ? undefined : <Badge tone={PERMISSION_BADGE[permission].tone} label={PERMISSION_BADGE[permission].label} />}
            trailing={
              permission === "undetermined" ? (
                <Button
                  title="Enable"
                  size="small"
                  variant="quiet"
                  testID="account-allow-alerts"
                  onPress={() => void requestAlertPermission().then(setPermission)}
                />
              ) : undefined
            }
            testID="account-alert-permission"
          />
        </SettingsGroup>
      ) : null}

      {!result ? (
        <SettingsGroup label="Account alerts">
          <View style={{ padding: space.md, gap: space.md }}>
            <Placeholder height={16} width="60%" />
            <Placeholder height={16} width="70%" />
          </View>
        </SettingsGroup>
      ) : !data ? (
        <Stack gap="md">
          <Callout
            tone={result.live.offline ? "caution" : "critical"}
            title={result.live.offline ? "Offline" : "Notification settings unavailable"}
            message={result.live.offline ? "Connect to manage notification preferences." : result.live.failure ?? "Try again in a moment."}
          />
          <View style={{ flexDirection: "row" }}>
            <Button title="Retry" icon="reset" size="small" variant="quiet" onPress={() => result.live.retry()} />
          </View>
        </Stack>
      ) : (
        <Stack gap="lg">
          <SettingsGroup>
            <SettingsRow
              icon="bell"
              iconTone="accent"
              title="All notifications"
              badge={!master ? <Badge tone="neutral" label="Paused" /> : undefined}
              trailing={
                <Toggle
                  label="All notifications"
                  value={master}
                  disabled={savingKey === "masterEnabled"}
                  onChange={(value) => void set("masterEnabled", value)}
                />
              }
              testID="account-notify-master"
            />
          </SettingsGroup>

          {GROUPS.map((group) => (
            <SettingsGroup key={group.title} label={group.title} dimmed={!master}>
              {group.items.map((item, idx) => (
                <SettingsRow
                  key={item.key}
                  icon={item.icon}
                  title={item.label}
                  trailing={
                    <Toggle
                      label={item.label}
                      value={data[item.key] !== false}
                      disabled={!master || savingKey === item.key}
                      onChange={(value) => void set(item.key, value)}
                    />
                  }
                  divider={idx < group.items.length - 1}
                  testID={`account-notify-${item.key}`}
                />
              ))}
            </SettingsGroup>
          ))}
        </Stack>
      )}
    </AccountSection>
  );
}
