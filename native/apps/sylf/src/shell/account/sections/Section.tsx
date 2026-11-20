import type { ReactNode } from "react";
import { View } from "react-native";
import { Divider, Icon, Plane, Press, Stack, Text, useControlHeight, useTheme, type IconName } from "@sylf/design-system";

export function AccountSection({
  title,
  subtitle,
  action,
  testID,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  testID?: string;
  children: ReactNode;
}) {
  const { space } = useTheme();
  return (
    <Stack gap="lg" testID={testID}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 160, gap: space.hair }}>
          <Text variant="title" role="heading" aria-level={2}>{title}</Text>
          {subtitle ? <Text variant="small" tone="soft">{subtitle}</Text> : null}
        </View>
        {action}
      </View>
      <Stack gap="lg">{children}</Stack>
    </Stack>
  );
}

export function SettingsGroup({
  label,
  tone = "soft",
  action,
  dimmed,
  testID,
  children,
}: {
  label?: string;
  tone?: "soft" | "critical";
  action?: ReactNode;
  dimmed?: boolean;
  testID?: string;
  children: ReactNode;
}) {
  const { space } = useTheme();
  return (
    <Stack gap="xs" testID={testID} style={dimmed ? { opacity: 0.65 } : undefined}>
      {label || action ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, paddingHorizontal: space.xs }}>
          {label ? <Text variant="label" tone={tone}>{label}</Text> : <View />}
          {action}
        </View>
      ) : null}
      <Plane level="plane" radius="lg" style={{ overflow: "hidden" }}>
        {children}
      </Plane>
    </Stack>
  );
}

export function SettingsRow({
  icon,
  iconTone = "soft",
  title,
  titleTone = "ink",
  detail,
  value,
  badge,
  trailing,
  chevron,
  onPress,
  disabled,
  divider,
  testID,
}: {
  icon?: IconName;
  iconTone?: "ink" | "soft" | "accent" | "critical";
  title: string;
  titleTone?: "ink" | "critical";
  detail?: string;
  value?: string;
  badge?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  divider?: boolean;
  testID?: string;
}) {
  const { color, space } = useTheme();
  const controlHeight = useControlHeight();
  const minHeight = Math.max(44, controlHeight);

  const iconColor =
    iconTone === "critical"
      ? color.critical.ink
      : iconTone === "accent"
        ? color.accent.ink
        : iconTone === "ink"
          ? color.ink
          : color.inkSoft;

  const rowStyle = {
    minHeight,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  };

  const inner = (
    <>
      {icon ? <Icon name={icon} size={18} color={iconColor} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="small" tone={titleTone} numberOfLines={2}>{title}</Text>
        {detail ? <Text variant="caption" tone="soft" numberOfLines={2}>{detail}</Text> : null}
      </View>
      {badge}
      {value ? (
        <Text variant="small" tone="soft" numberOfLines={1} style={{ maxWidth: "48%", flexShrink: 1, textAlign: "right" }}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {chevron || (onPress && !trailing) ? <Icon name="chevronRight" size={16} color={color.inkFaint} /> : null}
    </>
  );

  return (
    <View>
      {onPress ? (
        <Press
          testID={testID}
          role="button"
          label={[title, detail, value].filter(Boolean).join(". ")}
          onPress={onPress}
          disabled={disabled}
          height={minHeight}
          radius={0}
          feedback="surface"
          bodyStyle={rowStyle}
        >
          {inner}
        </Press>
      ) : (
        <View testID={testID} style={rowStyle}>
          {inner}
        </View>
      )}
      {divider ? (
        <View style={{ paddingLeft: icon ? space.md + 18 + space.md : space.md }}>
          <Divider />
        </View>
      ) : null}
    </View>
  );
}
