// Security: password change, active devices, sign-out everywhere, and linked OAuth accounts.
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Badge, Button, Callout, Dialog, Placeholder, Sheet, Stack, Text, TextField, useNotice, useTheme } from "@sylf/design-system";
import type { DeviceSession, UserStats } from "@sylf/backend";
import { useBackend, useLiveBackend } from "../../backend";
import { describeFailureText } from "../failure";
import { validatePasswordFields } from "../settings-model";
import { useConnections, useDevices } from "../useAccount";
import { AccountSection, SettingsGroup, SettingsRow } from "./Section";

const PROVIDER_NAMES: Record<string, string> = {
  GOOGLE: "Google",
  GITHUB: "GitHub",
  DISCORD: "Discord",
  INSTAGRAM: "Instagram",
  APPLE: "Apple",
};

function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setCurrent("");
      setNext("");
      setAgain("");
      setFailure(null);
    }
  }, [open]);

  const close = () => {
    setCurrent("");
    setNext("");
    setAgain("");
    setFailure(null);
    onClose();
  };

  const fieldErrors = validatePasswordFields({ current, next, confirm: again });
  const canSubmit = !busy && !fieldErrors.next && !fieldErrors.confirm && Boolean(current && next && again);

  const save = async () => {
    if (!backend || !canSubmit) return;
    setBusy(true);
    setFailure(null);
    try {
      await backend.reads.account.changePassword(current, next);
      notice("Password updated. Other devices signed out.");
      backend.resources.invalidate("account-devices");
      close();
    } catch (error) {
      setFailure(
        error instanceof Error && "detail" in error && (error as { detail?: { code?: string } }).detail?.code === "password_incorrect"
          ? "Incorrect current password."
          : describeFailureText(error),
      );
    }
    setBusy(false);
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Change password"
      footer={
        <Button
          title={busy ? "Saving" : "Update password"}
          variant="emphasis"
          fill
          disabled={!canSubmit}
          testID="account-password-save"
          onPress={() => void save()}
        />
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
        <View style={{ padding: space.lg }}>
          <Stack gap="md">
            <TextField
              label="Current password"
              value={current}
              onChangeText={setCurrent}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              testID="account-current-password"
            />
            <TextField
              label="New password"
              helper="At least 6 characters."
              error={fieldErrors.next ?? undefined}
              value={next}
              onChangeText={setNext}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              testID="account-new-password"
            />
            <TextField
              label="Confirm password"
              value={again}
              onChangeText={setAgain}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              error={fieldErrors.confirm ?? undefined}
              testID="account-confirm-password"
            />
            {failure ? (
              <View role="alert" testID="account-password-error">
                <Text variant="small" tone="critical">{failure}</Text>
              </View>
            ) : null}
          </Stack>
        </View>
      </ScrollView>
    </Sheet>
  );
}

function DevicesGroup({ stats }: { stats: UserStats }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const authBackend = useBackend();
  const notice = useNotice();
  const result = useDevices();
  const [ending, setEnding] = useState<DeviceSession | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busyAll, setBusyAll] = useState(false);
  const [errorAll, setErrorAll] = useState<string | null>(null);

  const endDevice = async () => {
    if (!backend || !ending) return;
    const target = ending;
    setEnding(null);
    try {
      await backend.reads.account.endDevice(target.id);
      notice(`${target.device} signed out.`);
    } catch (error) {
      notice(describeFailureText(error));
    }
    backend.resources.invalidate("account-devices");
  };

  const closeAll = () => {
    setAllOpen(false);
    setPassword("");
    setErrorAll(null);
  };

  const signOutAll = async () => {
    if (!authBackend || busyAll) return;
    setBusyAll(true);
    setErrorAll(null);
    try {
      await authBackend.reads.account.signOutEverywhere(stats.hasPassword ? password : undefined);
      closeAll();
      notice("Signed out everywhere.");
      await authBackend.auth.signOut();
    } catch (error) {
      setErrorAll(describeFailureText(error));
    }
    setBusyAll(false);
  };

  const headerAction = (
    <Button
      title="Sign out all"
      size="small"
      variant="ghost"
      testID="account-sign-out-all"
      onPress={() => setAllOpen(true)}
    />
  );

  return (
    <>
      <SettingsGroup label="Active devices" action={headerAction} testID="account-devices">
        {!result ? (
          <View style={{ padding: space.md, gap: space.sm }}>
            <Placeholder height={16} width="50%" />
            <Placeholder height={14} width="35%" />
          </View>
        ) : !result.data ? (
          <View style={{ padding: space.md, gap: space.sm }}>
            <Callout
              tone={result.live.offline ? "caution" : "critical"}
              title={result.live.offline ? "Offline" : "Devices unavailable"}
              message={result.live.offline ? "Connect to view active devices." : result.live.failure ?? "Try again in a moment."}
            />
            <View style={{ flexDirection: "row" }}>
              <Button title="Retry" icon="reset" size="small" variant="quiet" onPress={() => result.live.retry()} />
            </View>
          </View>
        ) : result.data.length === 0 ? (
          <View style={{ padding: space.md }}>
            <Text variant="small" tone="soft">No active sessions.</Text>
          </View>
        ) : (
          result.data.map((device, idx) => (
            <SettingsRow
              key={device.id}
              icon="device"
              iconTone={device.isCurrent ? "accent" : "soft"}
              title={device.device}
              detail={[device.platform, device.lastActive].filter(Boolean).join(" · ") || undefined}
              badge={device.isCurrent ? <Badge label="This device" tone="accent" /> : undefined}
              trailing={
                device.isCurrent ? undefined : (
                  <Button
                    title="Sign out"
                    size="small"
                    variant="ghost"
                    testID={`account-end-${device.id}`}
                    onPress={() => setEnding(device)}
                  />
                )
              }
              divider={idx < result.data!.length - 1}
              testID={`account-device-${device.id}`}
            />
          ))
        )}
      </SettingsGroup>

      <Dialog
        open={ending !== null}
        onClose={() => setEnding(null)}
        title={`Sign out ${ending?.device ?? "this device"}?`}
        message="It disconnects immediately. Unsaved local changes remain on that device."
        actions={[
          { label: "Cancel", onPress: () => setEnding(null) },
          { label: "Sign out", variant: "critical", onPress: () => void endDevice() },
        ]}
      />

      <Sheet
        open={allOpen}
        onClose={closeAll}
        title="Sign out everywhere"
        footer={
          <Button
            title={busyAll ? "Working" : "Sign out all devices"}
            variant="critical"
            fill
            disabled={busyAll || (stats.hasPassword === true && !password)}
            testID="account-signout-all-confirm"
            onPress={() => void signOutAll()}
          />
        }
      >
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 400 }}>
          <View style={{ padding: space.lg }}>
            <Stack gap="md">
              <Text variant="small" tone="soft">Signs out every active session, including this device.</Text>
              {stats.hasPassword ? (
                <TextField
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  testID="account-signout-all-password"
                />
              ) : null}
              {errorAll ? (
                <View role="alert" testID="account-signout-all-error">
                  <Text variant="small" tone="critical">{errorAll}</Text>
                </View>
              ) : null}
            </Stack>
          </View>
        </ScrollView>
      </Sheet>
    </>
  );
}

function ConnectionsGroup({ stats }: { stats: UserStats }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const result = useConnections();
  const [asking, setAsking] = useState<string | null>(null);

  const linked = (result?.data ?? []).filter((connection) => connection.isLinked);
  const onlyWay = !stats.hasPassword && linked.length === 1;

  const unlink = async () => {
    if (!backend || !asking) return;
    const provider = asking;
    setAsking(null);
    try {
      await backend.reads.account.unlink(provider);
      notice(`${PROVIDER_NAMES[provider] ?? provider} unlinked.`);
    } catch (error) {
      notice(describeFailureText(error));
    }
    backend.resources.invalidate("account-connections");
  };

  return (
    <>
      <SettingsGroup label="Connected accounts" testID="account-connections">
        {!result ? (
          <View style={{ padding: space.md, gap: space.sm }}>
            <Placeholder height={16} width="45%" />
          </View>
        ) : !result.data ? (
          <View style={{ padding: space.md, gap: space.sm }}>
            <Callout
              tone={result.live.offline ? "caution" : "critical"}
              title={result.live.offline ? "Offline" : "Connections unavailable"}
              message={result.live.offline ? "Connect to view connected accounts." : result.live.failure ?? "Try again in a moment."}
            />
            <View style={{ flexDirection: "row" }}>
              <Button title="Retry" icon="reset" size="small" variant="quiet" onPress={() => result.live.retry()} />
            </View>
          </View>
        ) : linked.length === 0 ? (
          <View style={{ padding: space.md }}>
            <Text variant="small" tone="soft">No linked providers.</Text>
          </View>
        ) : (
          linked.map((connection, idx) => (
            <SettingsRow
              key={connection.provider}
              icon="link"
              title={PROVIDER_NAMES[connection.provider] ?? connection.provider}
              detail={
                onlyWay
                  ? [connection.email ?? connection.username, "Primary sign-in method"].filter(Boolean).join(" · ")
                  : connection.email ?? connection.username ?? "Linked"
              }
              trailing={
                <Button
                  title="Unlink"
                  size="small"
                  variant="ghost"
                  disabled={onlyWay}
                  testID={`account-unlink-${connection.provider}`}
                  onPress={() => setAsking(connection.provider)}
                />
              }
              divider={idx < linked.length - 1}
              testID={`account-connection-${connection.provider}`}
            />
          ))
        )}
      </SettingsGroup>

      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`Unlink ${PROVIDER_NAMES[asking ?? ""] ?? "account"}?`}
        message="You won't be able to sign in with it anymore."
        actions={[
          { label: "Cancel", onPress: () => setAsking(null) },
          { label: "Unlink", variant: "critical", onPress: () => void unlink() },
        ]}
      />
    </>
  );
}

export function SecuritySection({ stats }: { stats: UserStats }) {
  const [changing, setChanging] = useState(false);

  return (
    <AccountSection title="Security" testID="account-section-security">
      <SettingsGroup label="Sign-in">
        {stats.hasPassword ? (
          <SettingsRow
            icon="lock"
            title="Password"
            value="Change"
            testID="account-change-password"
            onPress={() => setChanging(true)}
          />
        ) : (
          <SettingsRow
            icon="lock"
            title="Password"
            detail="Managed via linked sign-in provider"
            badge={<Badge tone="neutral" label="Provider login" />}
            testID="account-no-password"
          />
        )}
      </SettingsGroup>

      <DevicesGroup stats={stats} />
      <ConnectionsGroup stats={stats} />

      <PasswordSheet open={changing} onClose={() => setChanging(false)} />
    </AccountSection>
  );
}
