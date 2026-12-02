// Startup and account-access surface: stays calm during fast restores (<150 ms), explains honest progress once waiting
// is visible, and surfaces a gentle slow-network hint plus optional Retry / Continue offline escape hatches past 1.5 s.
import { ScrollView } from "react-native";
import { Activity, Button, ContentReveal, EmptyState, Row, SafeArea, Stack, Text, useDeferredLoading, useTheme } from "@sylf/design-system";

export type AccountAccessPhase = "session" | "workspace";

export interface AccountAccessStatusProps {
  waiting: boolean;
  /** Optional stage hint for honest status copy. Defaults to "session". */
  phase?: AccountAccessPhase;
  /** Optional override for the primary status copy while waiting. */
  statusText?: string;
  /** Optional retry callback surfaced when slow or explicitly offered. */
  onRetry?: () => void;
  /** Optional offline continuation callback surfaced when slow or explicitly offered. */
  onContinueOffline?: () => void;
}

const PHASE_COPY: Record<AccountAccessPhase, string> = {
  session: "Restoring your session…",
  workspace: "Preparing your workspace…",
};

export function AccountAccessStatus({ waiting, phase = "session", statusText, onRetry, onContinueOffline }: AccountAccessStatusProps) {
  const { color, space } = useTheme();
  const { visible, slow } = useDeferredLoading(waiting);
  const status = statusText ?? PHASE_COPY[phase];
  const hasEscapeHatch = Boolean(onRetry || onContinueOffline);

  return (
    <SafeArea style={{ flex: 1, backgroundColor: color.ground }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={waiting ? "account-connecting" : "account-unconfigured"}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", padding: space.xl }}
      >
        <Stack gap="lg" align="center" style={{ width: "100%", maxWidth: 440 }}>
          <Text variant="display" role="heading" aria-level={1}>Sylf</Text>
          {waiting ? (
            visible ? (
              <ContentReveal>
                <Stack gap="md" align="center" style={{ maxWidth: 340 }}>
                  <Activity label={status} />
                  <Text variant="small" tone="soft" align="center" testID="account-status-copy">{status}</Text>
                  {slow ? (
                    <ContentReveal>
                      <Stack gap="md" align="center" testID="account-connecting-slow">
                        <Text variant="caption" tone="soft" align="center">
                          {hasEscapeHatch
                            ? "Taking longer than usual. Your connection may be slow or offline."
                            : "Taking longer than usual — checking your connection…"}
                        </Text>
                        {hasEscapeHatch ? (
                          <Row gap="sm" wrap justify="center">
                            {onRetry ? <Button title="Retry" size="small" variant="ghost" testID="account-status-retry" onPress={onRetry} /> : null}
                            {onContinueOffline ? <Button title="Continue offline" size="small" variant="ghost" testID="account-status-offline" onPress={onContinueOffline} /> : null}
                          </Row>
                        ) : null}
                      </Stack>
                    </ContentReveal>
                  ) : null}
                </Stack>
              </ContentReveal>
            ) : null
          ) : (
            <EmptyState
              icon="lock"
              title="Connect Sylf to sign in"
              message="This installation needs a Sylf server address. Open a configured build to access your account."
            />
          )}
        </Stack>
      </ScrollView>
    </SafeArea>
  );
}
