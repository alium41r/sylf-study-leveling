// Privacy: audience controls grouped into Visibility, Study record, and Contact using Aloft Segmented controls.
import { useState } from "react";
import { View } from "react-native";
import { Button, Callout, Divider, Icon, Placeholder, Segmented, Stack, Text, useNotice, useTheme, useWindowClass, type IconName } from "@sylf/design-system";
import type { PrivacyLevel, PrivacySetting } from "@sylf/backend";
import { useLiveBackend } from "../../backend";
import { describeFailureText } from "../failure";
import { usePrivacy } from "../useAccount";
import { AccountSection, SettingsGroup } from "./Section";

const PRIVACY_LEVELS: readonly PrivacyLevel[] = ["PUBLIC", "FRIENDS", "PRIVATE"];
const LEVEL_OPTIONS: { value: PrivacyLevel; label: string }[] = [
  { value: "PUBLIC", label: "Everyone" },
  { value: "FRIENDS", label: "Friends" },
  { value: "PRIVATE", label: "Only me" },
];

interface PrivacyGroup {
  label: string;
  items: { id: PrivacySetting; title: string; icon: IconName }[];
}

const PRIVACY_GROUPS: PrivacyGroup[] = [
  {
    label: "Presence",
    items: [
      { id: "profileVisibility", title: "Profile", icon: "user" },
      { id: "showOnlineStatus", title: "Online status", icon: "eye" },
      { id: "showCurrentSession", title: "Current session", icon: "timer" },
    ],
  },
  {
    label: "Study record",
    items: [
      { id: "showStudyHours", title: "Study hours", icon: "progress" },
      { id: "showRank", title: "Level & rank", icon: "today" },
      { id: "showAchievements", title: "Honours", icon: "bookmark" },
    ],
  },
  {
    label: "Contact",
    items: [
      { id: "allowFriendRequests", title: "Friend requests", icon: "circle" },
      { id: "allowDirectMessages", title: "Messages", icon: "mail" },
    ],
  },
];

export function PrivacySection() {
  const { color, space } = useTheme();
  const { size } = useWindowClass();
  const stacked = size !== "expanded";
  const backend = useLiveBackend();
  const notice = useNotice();
  const result = usePrivacy();
  const data = result?.data;
  const [saving, setSaving] = useState<PrivacySetting | null>(null);

  const change = async (setting: PrivacySetting, level: PrivacyLevel) => {
    if (!backend || saving !== null) return;
    setSaving(setting);
    try {
      await backend.reads.account.savePrivacy({ [setting]: level });
    } catch (error) {
      notice(describeFailureText(error));
    } finally {
      setSaving((current) => (current === setting ? null : current));
      backend.resources.invalidate("account-privacy");
      backend.resources.invalidate("progress");
    }
  };

  return (
    <AccountSection title="Privacy" testID="account-section-privacy">
      {!result ? (
        <SettingsGroup label="Loading">
          <View style={{ padding: space.md, gap: space.md }}>
            <Placeholder height={16} width="55%" />
            <Placeholder height={16} width="75%" />
            <Placeholder height={16} width="65%" />
          </View>
        </SettingsGroup>
      ) : !data ? (
        <Stack gap="md">
          <Callout
            tone={result.live.offline ? "caution" : "critical"}
            title={result.live.offline ? "Offline" : "Privacy settings unavailable"}
            message={result.live.offline ? "Connect to manage privacy settings." : result.live.failure ?? "Try again in a moment."}
          />
          <View style={{ flexDirection: "row" }}>
            <Button title="Retry" icon="reset" size="small" variant="quiet" onPress={() => result.live.retry()} />
          </View>
        </Stack>
      ) : (
        <Stack gap="lg">
          {PRIVACY_GROUPS.map((group) => (
            <SettingsGroup key={group.label} label={group.label}>
              {group.items.map((item, idx) => {
                const raw = (data[item.id] ?? "PUBLIC") as PrivacyLevel;
                const value: PrivacyLevel = (PRIVACY_LEVELS as readonly string[]).includes(raw) ? raw : "FRIENDS";
                return (
                  <View
                    key={item.id}
                    testID={`account-privacy-${item.id}`}
                    style={saving === item.id ? { opacity: 0.65 } : undefined}
                  >
                    <View
                      style={{
                        flexDirection: stacked ? "column" : "row",
                        alignItems: stacked ? "stretch" : "center",
                        justifyContent: "space-between",
                        gap: stacked ? space.xs : space.md,
                        paddingHorizontal: space.md,
                        paddingVertical: space.sm + 2,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minWidth: 0, flex: stacked ? undefined : 1 }}>
                        <Icon name={item.icon} size={18} color={color.inkSoft} />
                        <Text variant="small" numberOfLines={2} style={{ flex: 1 }}>{item.title}</Text>
                      </View>
                      <Segmented<PrivacyLevel>
                        label={item.title}
                        fit={stacked}
                        value={value}
                        options={LEVEL_OPTIONS}
                        onChange={(next) => {
                          if (next !== value) void change(item.id, next);
                        }}
                      />
                    </View>
                    {idx < group.items.length - 1 ? (
                      <View style={{ paddingLeft: space.md + 18 + space.md }}>
                        <Divider />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </SettingsGroup>
          ))}
        </Stack>
      )}
    </AccountSection>
  );
}
