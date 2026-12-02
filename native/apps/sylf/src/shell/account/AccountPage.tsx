// Settings: categorized Aloft master-detail on tablet/desktop, crisp overview -> section detail on compact screens.
// Keeps Sign out immediately reachable on initial entry on both layouts and asks before ending a live session.
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from "react";
import { AccessibilityInfo, Platform, ScrollView, View, type LayoutChangeEvent } from "react-native";
import {
  Avatar,
  Button,
  Callout,
  Dialog,
  Divider,
  Icon,
  IconButton,
  Placeholder,
  Plane,
  Press,
  Stack,
  Text,
  ThemeStudio,
  TravellingMarker,
  themeName,
  useAppearance,
  useControlHeight,
  useDismiss,
  useTheme,
  useWindowClass,
  type ViewHandle,
} from "@sylf/design-system";
import { formatMinutes } from "../../spaces/home/format";
import { speakSessionClock } from "@sylf/spaces";
import { currentBridge, useBackend, useSessionSync } from "../backend";
import { useHomeNavigation, useShellMetrics, useStudySession } from "../context";
import { flushNotes } from "../notes/library";
import { AppearanceSection } from "./sections/AppearanceSection";
import { LeavingSection } from "./sections/LeavingSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { PrivacySection } from "./sections/PrivacySection";
import { SettingsGroup, SettingsRow } from "./sections/Section";
import { SecuritySection } from "./sections/SecuritySection";
import { StudySection } from "./sections/StudySection";
import { YouSection } from "./sections/YouSection";
import {
  DEFAULT_SECTION,
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  modeLabel,
  nextSettingsRailIndex,
  type SettingsSectionId,
} from "./settings-model";
import { useStatsResult } from "./useAccount";
import { useScheduleLine } from "./useSchedule";

/** How long a finished session gets to reach the server before signing out carries on without it. It stays safe in the journal either way. */
const FLUSH_MS = 3_000;

function StudioBack({ onBack }: { onBack: () => void }) {
  const { space } = useTheme();
  useDismiss(true, onBack);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.xl, paddingBottom: space.sm }}>
      <IconButton icon="chevronLeft" label="Back" testID="account-studio-back" onPress={onBack} />
      <Text variant="heading" role="heading" aria-level={1}>Theme studio</Text>
    </View>
  );
}

export default function AccountPage() {
  const { color, shape, space } = useTheme();
  const controlHeight = useControlHeight();
  const { size } = useWindowClass();
  const wide = size !== "compact";
  const { top, control } = useShellMetrics();
  const navigation = useHomeNavigation();
  const backend = useBackend();
  const session = useStudySession();
  const statsResult = useStatsResult();
  const stats = statsResult?.data ?? null;
  const sync = useSessionSync();
  const schedule = useScheduleLine();
  const { preference } = useAppearance();
  const auth = useSyncExternalStore(backend!.auth.subscribe, backend!.auth.getSnapshot);

  const [section, setSection] = useState<SettingsSectionId>(DEFAULT_SECTION);
  const [compactDetail, setCompactDetail] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [studio, setStudio] = useState(false);

  const paneScroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const railList = useRef<ViewHandle>(null);
  const [itemRects, setItemRects] = useState<Partial<Record<SettingsSectionId, { y: number; height: number }>>>({});

  const close = () => navigation.setAccountOpen(false);
  useDismiss(!studio && asking === null, () => {
    if (!wide && compactDetail) setCompactDetail(false);
    else close();
  });

  useEffect(() => {
    paneScroller.current?.scrollTo({ y: 0, animated: false });
  }, [section, compactDetail]);

  useEffect(() => {
    if (!wide || studio) setItemRects({});
  }, [wide, studio]);

  const name = stats?.name || stats?.username || auth.user?.name || auth.user?.username || "Your account";
  const handle = stats?.username ?? auth.user?.username ?? null;

  const selectSection = (next: SettingsSectionId) => {
    setSection(next);
    if (!wide) setCompactDetail(true);
    const meta = SETTINGS_SECTIONS.find((item) => item.id === next);
    if (meta) AccessibilityInfo.announceForAccessibility(meta.label);
  };

  const leave = async () => {
    setAsking(null);
    setLeaving(true);
    if (session.state().active) session.end();
    await currentBridge()?.flush(FLUSH_MS);
    await flushNotes();
    close();
    await backend!.auth.signOut();
    setLeaving(false);
  };

  const signOut = () => {
    if (session.state().active) setAsking(speakSessionClock(session.readout().focusSeconds));
    else void leave();
  };

  if (studio) {
    return (
      <View testID="account-studio" style={{ flex: 1, paddingTop: top + control + space.sm }}>
        <StudioBack onBack={() => setStudio(false)} />
        <ThemeStudio />
      </View>
    );
  }

  const summaryFor = (id: SettingsSectionId): string | undefined => {
    if (id === "profile") return handle ? `@${handle}` : undefined;
    if (id === "appearance") return `${modeLabel(preference.mode)} · ${themeName(preference)}`;
    if (id === "study") return schedule ? `${formatMinutes(schedule.dailyGoalMinutes)}/day` : undefined;
    return undefined;
  };

  const onRailKeyDown = (event: { key: string; preventDefault(): void }) => {
    const nodes = Array.from((railList.current as unknown as HTMLElement)?.querySelectorAll?.<HTMLElement>('[role="tab"]') ?? []);
    const next = nextSettingsRailIndex(event.key, nodes.indexOf(document.activeElement as HTMLElement), nodes.length);
    if (next !== null) {
      event.preventDefault();
      nodes[next]?.focus();
    }
  };

  const measureItem = (id: SettingsSectionId) => (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setItemRects((current) => (current[id]?.y === y && current[id]?.height === height ? current : { ...current, [id]: { y, height } }));
  };

  const activeSectionMeta = SETTINGS_SECTIONS.find((item) => item.id === section);

  const renderActiveSection = () => {
    switch (section) {
      case "appearance":
        return <AppearanceSection onOpen={() => setStudio(true)} />;
      case "study":
        return <StudySection onLeave={close} />;
      case "notifications":
        return <NotificationsSection />;
      case "privacy":
        return <PrivacySection />;
      case "leaving":
        return <LeavingSection stats={stats} onDeleted={close} />;
    }

    if (!stats) {
      if (statsResult) {
        const offline = statsResult.live.offline;
        return (
          <Stack gap="md" testID="account-stats-error">
            <Callout
              tone={offline ? "caution" : "critical"}
              title={offline ? "Offline" : "Could not load account"}
              message={offline ? "Connect to load your account details." : statsResult.live.failure ?? "Try again in a moment."}
            />
            <Button
              title="Retry"
              icon="reset"
              size="small"
              variant="quiet"
              onPress={() => statsResult.live.retry()}
              style={{ alignSelf: "flex-start" }}
            />
          </Stack>
        );
      }
      return (
        <Stack gap="lg" testID="account-loading">
          <Placeholder height={72} width="100%" />
          <Placeholder height={140} width="100%" />
        </Stack>
      );
    }

    switch (section) {
      case "profile":
        return <YouSection stats={stats} />;
      case "security":
        return <SecuritySection stats={stats} />;
    }
  };

  const identityBanner = (onPress?: () => void) => (
    <Plane level="plane" radius="lg" style={{ overflow: "hidden" }}>
      {onPress ? (
        <Press
          role="button"
          label={`Profile. ${name}`}
          onPress={onPress}
          height={52}
          radius={0}
          bodyStyle={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm }}
        >
          <Avatar name={name} size={38} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text variant="small" numberOfLines={1}>{name}</Text>
            {handle ? <Text variant="caption" tone="soft" numberOfLines={1}>{`@${handle}`}</Text> : null}
          </View>
          <Icon name="chevronRight" size={16} color={color.inkFaint} />
        </Press>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm + 2, paddingHorizontal: space.sm + 2, paddingVertical: space.sm + 2 }}>
          <Avatar name={name} size={34} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text variant="small" numberOfLines={1}>{name}</Text>
            {handle ? <Text variant="micro" tone="soft" numberOfLines={1}>{`@${handle}`}</Text> : null}
          </View>
        </View>
      )}
    </Plane>
  );

  const signOutButton = (
    <Button
      title={leaving ? "Signing out" : "Sign out"}
      icon="logOut"
      variant="quiet"
      fill
      disabled={leaving}
      testID="account-sign-out"
      onPress={signOut}
    />
  );

  const activeRect = itemRects[section];
  const rowHeight = Math.max(40, controlHeight - 4);
  const railWidth = size === "expanded" ? 232 : 196;

  return (
    <View testID="account-page" style={{ flex: 1, paddingTop: top + control + space.sm }}>
      {wide ? (
        <View style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: 1000, paddingHorizontal: space.xl, gap: space.lg }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <IconButton icon="chevronLeft" label="Back" testID="account-back" onPress={close} />
            <Text variant="display" role="heading" aria-level={1}>Settings</Text>
          </View>

          <View style={{ flex: 1, minHeight: 0, flexDirection: "row", gap: space.xxl }}>
            <View style={{ width: railWidth, gap: space.md, paddingBottom: space.xl }}>
              {identityBanner()}
              <ScrollView
                style={{ flex: 1 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: space.md }}
              >
                <View
                  ref={railList}
                  role="tablist"
                  aria-label="Settings sections"
                  aria-orientation="vertical"
                  {...(Platform.OS === "web" ? ({ onKeyDown: onRailKeyDown } as object) : {})}
                  style={{ gap: space.hair }}
                >
                  {SETTINGS_GROUPS.map((group, groupIdx) => {
                    const groupItems = SETTINGS_SECTIONS.filter((item) => item.group === group.id);
                    return (
                      <Fragment key={group.id}>
                        {groupIdx > 0 ? <View style={{ marginTop: space.sm, marginBottom: space.xs }}><Divider /></View> : null}
                        <Text
                          variant="micro"
                          tone="faint"
                          style={{ paddingHorizontal: space.md, paddingTop: groupIdx === 0 ? 0 : space.xs, paddingBottom: space.hair }}
                        >
                          {group.label}
                        </Text>
                        {groupItems.map((item) => {
                          const active = item.id === section;
                          const critical = item.tone === "critical";
                          const iconColor = critical
                            ? color.critical.ink
                            : active
                              ? color.ink
                              : color.inkSoft;
                          return (
                            <Press
                              key={item.id}
                              testID={`account-nav-${item.id}`}
                              role="tab"
                              selected={active}
                              label={item.label}
                              onLayout={measureItem(item.id)}
                              onPress={() => selectSection(item.id)}
                              height={rowHeight}
                              radius={shape.radius.md}
                              {...(Platform.OS === "web" ? { tabIndex: active ? 0 : -1 } : {})}
                              bodyStyle={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: space.sm + 2,
                                paddingLeft: space.lg,
                                paddingRight: space.sm,
                                backgroundColor: active ? color.selected : undefined,
                              }}
                            >
                              <Icon name={item.icon} size={18} active={active} color={iconColor} />
                              <Text
                                variant="small"
                                tone={critical ? "critical" : active ? "ink" : "soft"}
                                numberOfLines={1}
                                style={{ flex: 1 }}
                              >
                                {item.label}
                              </Text>
                            </Press>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                  {activeRect ? (
                    <TravellingMarker
                      axis="y"
                      x={activeRect.y + 8}
                      width={Math.max(8, activeRect.height - 16)}
                      baseline={space.xs}
                    />
                  ) : null}
                </View>
              </ScrollView>
              <Divider />
              <View style={{ paddingTop: space.hair }}>{signOutButton}</View>
            </View>

            <ScrollView
              ref={paneScroller}
              style={{ flex: 1, minWidth: 0 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: space.sky, maxWidth: 640 }}
            >
              <Stack gap="lg">
                {sync.pending ? (
                  <Callout
                    tone="caution"
                    title="Session still saving"
                    message="Signing out keeps unsaved progress on this device until you sign back in."
                  />
                ) : null}
                <View role="tabpanel" aria-label={activeSectionMeta?.label}>
                  {renderActiveSection()}
                </View>
              </Stack>
            </ScrollView>
          </View>
        </View>
      ) : compactDetail ? (
        <View style={{ flex: 1, paddingHorizontal: space.lg, gap: space.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
            <Press
              role="button"
              label="Back to settings"
              testID="account-section-back"
              onPress={() => setCompactDetail(false)}
              height={44}
              radius={shape.radius.md}
              bodyStyle={{ flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: space.xs }}
            >
              <Icon name="chevronLeft" size={20} color={color.ink} />
              <Text variant="small" tone="soft">Settings</Text>
            </Press>
            <IconButton icon="close" label="Close" testID="account-back" onPress={close} />
          </View>
          <ScrollView
            ref={paneScroller}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: space.sky }}
          >
            <View role="tabpanel" aria-label={activeSectionMeta?.label}>
              {renderActiveSection()}
            </View>
          </ScrollView>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.sky, gap: space.sm }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <IconButton icon="chevronLeft" label="Back" testID="account-back" onPress={close} />
            <Text variant="display" role="heading" aria-level={1}>Settings</Text>
          </View>

          {sync.pending ? (
            <Callout
              tone="caution"
              title="Session still saving"
              message="Signing out keeps unsaved progress on this device until you sign back in."
            />
          ) : null}

          {identityBanner(() => selectSection("profile"))}

          {SETTINGS_GROUPS.map((group) => {
            const items = SETTINGS_SECTIONS.filter((item) => item.group === group.id);
            return (
              <SettingsGroup key={group.id} label={group.label}>
                {items.map((item, idx) => (
                  <SettingsRow
                    key={item.id}
                    icon={item.icon}
                    iconTone={item.tone === "critical" ? "critical" : "soft"}
                    title={item.label}
                    titleTone={item.tone === "critical" ? "critical" : "ink"}
                    value={summaryFor(item.id)}
                    chevron
                    onPress={() => selectSection(item.id)}
                    divider={idx < items.length - 1}
                    testID={`account-nav-${item.id}`}
                  />
                ))}
              </SettingsGroup>
            );
          })}

          {signOutButton}
        </ScrollView>
      )}

      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title="End your session and sign out?"
        message={`${asking ?? ""} so far. It ends now and is saved to your study record.`}
        actions={[
          { label: "Keep studying", onPress: () => setAsking(null) },
          { label: "End and sign out", variant: "critical", onPress: () => void leave() },
        ]}
      />
    </View>
  );
}
