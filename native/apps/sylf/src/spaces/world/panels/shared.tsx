// What the lobby's panels share: section headings, loading/failure states, and the row for something that arrives with the game.
import type { ReactNode } from "react";
import { Badge, Button, EmptyState, ListRow, SkeletonCard, SkeletonRow, Stack, Text, useDeferredLoading, useTheme, type IconName } from "@sylf/design-system";
import type { LiveStatus } from "../../../shell/live-result";

export function SectionHeading({ children }: { children: ReactNode }) {
  return <Text variant="label" tone="soft" role="heading" aria-level={3}>{children}</Text>;
}

/** Honest about what is not here yet: it says when it arrives, and it cannot be pressed. */
export function ReservedRow({ title, detail, icon }: { title: string; detail: string; icon?: IconName }) {
  return <ListRow title={title} detail={detail} icon={icon} trailing={<Badge label="Later" />} />;
}

export function PanelLoading() {
  const { space } = useTheme();
  const { visible } = useDeferredLoading(true);
  if (!visible) return null;
  return (
    <Stack gap="md" aria-label="Loading" style={{ paddingVertical: space.sm }}>
      <SkeletonRow avatar avatarSize={44} lines={2} />
      <SkeletonCard lines={3} />
    </Stack>
  );
}

export function PanelEmpty({ title, message, icon }: { title: string; message: string; icon: IconName }) {
  return <EmptyState title={title} message={message} icon={icon} />;
}

/** A World panel read that failed or is offline with nothing cached to fall back on. */
export function PanelFailed({ title, icon, live, fallbackMessage }: { title?: string; icon: IconName; live: LiveStatus; fallbackMessage?: string }) {
  return (
    <EmptyState
      icon={icon}
      title={title ?? (live.offline ? "You're offline" : "This didn't load")}
      message={live.failure ?? fallbackMessage ?? "Try again in a moment."}
      action={<Button title="Try again" size="small" testID="world-panel-retry" onPress={live.retry} />}
    />
  );
}
