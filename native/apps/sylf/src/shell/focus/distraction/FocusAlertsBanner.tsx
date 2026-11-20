import { useEffect } from "react";
import { View } from "react-native";
import { Icon, IconButton, Plane, Row, Stack, Text, useTheme } from "@sylf/design-system";
import { useFocusQuiet } from "./FocusQuietContext";

export interface FocusBannerAlert {
  id: string;
  tone: "soft" | "warn";
  title: string;
  detail?: string;
}

export function FocusAlertsBanner({
  offline,
  syncError,
  welcomeBackCount,
  onDismissWelcomeBack,
}: {
  offline: boolean;
  syncError: string | null;
  welcomeBackCount: number | null;
  onDismissWelcomeBack: () => void;
}) {
  const { color, space } = useTheme();
  const { quietMode } = useFocusQuiet();

  useEffect(() => {
    if (welcomeBackCount === null) return;
    const timer = setTimeout(onDismissWelcomeBack, 5500);
    return () => clearTimeout(timer);
  }, [onDismissWelcomeBack, welcomeBackCount]);

  const showWelcome = welcomeBackCount !== null && !quietMode;
  const showSyncIssue = Boolean(syncError) && !quietMode;
  const showOffline = offline && !quietMode;

  if (!showWelcome && !showSyncIssue && !showOffline) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: 64,
        left: 0,
        right: 0,
        alignItems: "center",
        paddingHorizontal: space.lg,
        zIndex: 18,
      }}
    >
      <Stack gap="xs" style={{ maxWidth: 460, width: "100%" }}>
        {showWelcome ? (
          <Plane level="float" radius="md" style={{ paddingHorizontal: space.md, paddingVertical: space.sm, borderWidth: 1, borderColor: color.line }}>
            <Row gap="sm" align="center" justify="space-between">
              <Row gap="sm" align="center" flex={1}>
                <Icon name="focus" size={16} color={color.accent.ink} />
                <Stack gap="hair" flex={1}>
                  <Text variant="small">Welcome back to your session</Text>
                  <Text variant="caption" tone="soft">
                    {welcomeBackCount === 1 ? "Returned from away — timer stayed honest." : `Stepped away ${welcomeBackCount} times this session.`}
                  </Text>
                </Stack>
              </Row>
              <IconButton icon="close" size="small" bare label="Dismiss welcome back notice" onPress={onDismissWelcomeBack} />
            </Row>
          </Plane>
        ) : null}

        {showSyncIssue ? (
          <Plane level="float" radius="md" style={{ paddingHorizontal: space.md, paddingVertical: space.xs, borderWidth: 1, borderColor: color.critical.ink }}>
            <Row gap="sm" align="center">
              <Icon name="warning" size={14} color={color.critical.ink} />
              <Text variant="caption" style={{ flex: 1 }} numberOfLines={2}>
                {syncError}
              </Text>
            </Row>
          </Plane>
        ) : showOffline ? (
          <Plane level="float" radius="md" style={{ paddingHorizontal: space.md, paddingVertical: space.xs, borderWidth: 1, borderColor: color.line }}>
            <Row gap="sm" align="center" justify="center">
              <Icon name="warning" size={14} color={color.inkSoft} />
              <Text variant="caption" tone="soft">
                Offline — progress stays on this device and syncs when connected.
              </Text>
            </Row>
          </Plane>
        ) : null}
      </Stack>
    </View>
  );
}
