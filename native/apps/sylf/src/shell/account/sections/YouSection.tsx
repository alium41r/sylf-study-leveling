// Profile & account details: live look preview, identity, email verification, bio & links, and owned cosmetics.
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Avatar, Badge, Button, Callout, Chip, Plane, Sheet, Stack, Text, TextField, useNotice, useTheme } from "@sylf/design-system";
import type { UserStats } from "@sylf/backend";
import { useLiveBackend } from "../../backend";
import { lookOf } from "../../profile/look";
import { describeFailureText } from "../failure";
import { ProofSheet } from "../ProofSheet";
import { deviceTimezone, summarizeCosmetics, summarizeSocialLinks, timezoneDiffers, validateEmailChange } from "../settings-model";
import { refreshIdentity, useOwnedCosmetics } from "../useAccount";
import { AccountSection, SettingsGroup, SettingsRow } from "./Section";

const LINKS = ["github", "linkedin", "discord", "twitter", "website"] as const;
const LINK_LABELS: Record<(typeof LINKS)[number], string> = {
  github: "GitHub",
  linkedin: "LinkedIn",
  discord: "Discord",
  twitter: "Twitter / X",
  website: "Website",
};

function PreviewCard({ stats, onCustomize }: { stats: UserStats; onCustomize: () => void }) {
  const { shape, space } = useTheme();
  const backend = useLiveBackend();
  const look = lookOf(stats);
  const resolvedTitle =
    stats.activeTitle && stats.activeTitle !== "Novice"
      ? backend?.reads.cosmetic("TITLE", stats.activeTitle).name ?? look.title ?? stats.activeTitle
      : null;
  const displayName = stats.name || stats.username || "You";

  return (
    <Plane level="raised" radius="lg" pad="lg" testID="account-preview" style={{ gap: space.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <View
          style={
            look.frameColour
              ? { padding: 2, borderRadius: shape.radius.md + 3, borderWidth: 2, borderColor: look.frameColour }
              : undefined
          }
        >
          <Avatar name={displayName} size={52} presence="online" />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: space.hair }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, flexWrap: "wrap" }}>
            <Text
              variant="heading"
              numberOfLines={1}
              style={[{ flexShrink: 1 }, look.nameColour ? { color: look.nameColour } : undefined]}
            >
              {displayName}
            </Text>
            {resolvedTitle ? <Badge tone="accent" label={resolvedTitle} /> : null}
          </View>
          <Text variant="caption" tone="soft" numberOfLines={1}>
            {[stats.username ? `@${stats.username}` : null, `Level ${stats.level}`].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Button
          title="Look"
          icon="palette"
          size="small"
          variant="quiet"
          testID="account-customize-profile"
          onPress={onCustomize}
        />
      </View>
      {stats.bio ? (
        <Text variant="small" tone="soft" numberOfLines={2}>
          {stats.bio}
        </Text>
      ) : null}
    </Plane>
  );
}

function isValidTimeZone(zone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function IdentitySheet({ stats, open, onClose }: { stats: UserStats; open: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const [name, setName] = useState(stats.name ?? "");
  const [username, setUsername] = useState(stats.username ?? "");
  const [zone, setZone] = useState(stats.timezone ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const device = deviceTimezone();

  useEffect(() => {
    if (!open) return;
    setName(stats.name ?? "");
    setUsername(stats.username ?? "");
    setZone(stats.timezone ?? "");
    setFailure(null);
  }, [open, stats.name, stats.username, stats.timezone]);

  const trimmedZone = zone.trim();
  const nameError = stats.name && name.trim().length === 0 ? "Name cannot be empty." : null;
  const usernameError = stats.username && username.trim().length === 0 ? "Username cannot be empty." : null;
  const zoneError =
    trimmedZone.length > 0 && trimmedZone !== (stats.timezone ?? "") && !isValidTimeZone(trimmedZone)
      ? "Enter a valid IANA time zone (e.g. Europe/London)."
      : null;

  const changed = {
    ...(name.trim() !== (stats.name ?? "") ? { name: name.trim() } : {}),
    ...(username.trim() !== (stats.username ?? "") ? { username: username.trim() } : {}),
    ...(trimmedZone && trimmedZone !== stats.timezone ? { timezone: trimmedZone } : {}),
  };

  const canSave = !busy && Object.keys(changed).length > 0 && !nameError && !usernameError && !zoneError;

  const save = async () => {
    if (!backend || !canSave) return;
    setBusy(true);
    setFailure(null);
    try {
      await backend.reads.saveAccount(changed);
      refreshIdentity(backend);
      notice("Saved.");
      onClose();
    } catch (error) {
      setFailure(describeFailureText(error));
    }
    setBusy(false);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Account details"
      footer={
        <Button
          title={busy ? "Saving" : "Save"}
          variant="emphasis"
          fill
          disabled={!canSave}
          testID="account-identity-save"
          onPress={() => void save()}
        />
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
        <View style={{ padding: space.lg }}>
          <Stack gap="md">
            <TextField label="Name" value={name} onChangeText={setName} error={nameError ?? undefined} autoComplete="name" testID="account-name-field" />
            <TextField
              label="Username"
              helper="Unique @handle for friends."
              error={usernameError ?? undefined}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              testID="account-username-field"
            />
            <TextField
              label="Time zone"
              helper="Sets when your study day resets."
              error={zoneError ?? undefined}
              value={zone}
              onChangeText={setZone}
              autoCapitalize="none"
              autoCorrect={false}
              testID="account-timezone-field"
            />
            {device && device !== zone ? (
              <View style={{ flexDirection: "row" }}>
                <Button
                  title={`Use ${device}`}
                  icon="globe"
                  size="small"
                  variant="quiet"
                  testID="account-use-device-zone"
                  onPress={() => setZone(device)}
                />
              </View>
            ) : null}
            {failure ? (
              <View role="alert" testID="account-identity-error">
                <Text variant="small" tone="critical">{failure}</Text>
              </View>
            ) : null}
          </Stack>
        </View>
      </ScrollView>
    </Sheet>
  );
}

function BioAndLinksSheet({ stats, open, onClose }: { stats: UserStats; open: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const [bio, setBio] = useState(stats.bio ?? "");
  const [links, setLinks] = useState<Record<string, string>>(() =>
    Object.fromEntries(LINKS.map((key) => [key, stats.socialLinks?.[key] ?? ""])),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBio(stats.bio ?? "");
    setLinks(Object.fromEntries(LINKS.map((key) => [key, stats.socialLinks?.[key] ?? ""])));
    setFailure(null);
  }, [open, stats.bio, stats.socialLinks]);

  const normalizedLinks = Object.fromEntries(LINKS.map((key) => [key, links[key]?.trim() || null]));
  const bioChanged = bio.trim() !== (stats.bio ?? "").trim();
  const linksChanged = LINKS.some((key) => (links[key]?.trim() || "") !== (stats.socialLinks?.[key]?.trim() ?? ""));
  const dirty = bioChanged || linksChanged;

  const save = async () => {
    if (!backend || busy || !dirty) return;
    setBusy(true);
    setFailure(null);
    try {
      await backend.reads.account.saveProfile({
        ...(bioChanged ? { bio: bio.trim() || null } : {}),
        ...(linksChanged ? { socialLinks: normalizedLinks } : {}),
      });
      refreshIdentity(backend);
      notice("Profile updated.");
      onClose();
    } catch (error) {
      setFailure(describeFailureText(error));
    }
    setBusy(false);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Bio & links"
      footer={
        <Button
          title={busy ? "Saving" : "Save"}
          variant="emphasis"
          fill
          disabled={busy || !dirty}
          testID="account-bio-save"
          onPress={() => void save()}
        />
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 500 }}>
        <View style={{ padding: space.lg }} testID="account-profile-editor">
          <Stack gap="lg">
            <TextField
              label="Bio"
              helper={`${bio.length}/500`}
              value={bio}
              onChangeText={setBio}
              multiline
              maxLength={500}
              testID="account-bio"
            />
            <Stack gap="sm">
              <Text variant="label" tone="soft">Links</Text>
              {LINKS.map((key) => (
                <TextField
                  key={key}
                  label={LINK_LABELS[key]}
                  value={links[key]}
                  onChangeText={(value) => setLinks({ ...links, [key]: value })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID={`account-link-${key}`}
                />
              ))}
            </Stack>
            {failure ? (
              <View role="alert" testID="account-profile-error">
                <Text variant="small" tone="critical">{failure}</Text>
              </View>
            ) : null}
          </Stack>
        </View>
      </ScrollView>
    </Sheet>
  );
}

function CosmeticsSheet({ stats, open, onClose }: { stats: UserStats; open: boolean; onClose: () => void }) {
  const { shape, space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const owned = useOwnedCosmetics();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (open) setFailure(null);
  }, [open]);

  const look = lookOf(stats);
  const displayName = stats.name || stats.username || "You";
  const resolvedTitle =
    stats.activeTitle && stats.activeTitle !== "Novice"
      ? backend?.reads.cosmetic("TITLE", stats.activeTitle).name ?? look.title ?? stats.activeTitle
      : null;

  const keysOf = (category: string) =>
    (owned?.data?.cosmetics ?? []).filter((item) => item.category === category).map((item) => item.itemKey);
  const nameOf = (category: string, key: string) => backend?.reads.cosmetic(category, key).name ?? key;

  const save = async (change: Parameters<NonNullable<typeof backend>["reads"]["account"]["saveProfile"]>[0]) => {
    if (!backend || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await backend.reads.account.saveProfile(change);
      refreshIdentity(backend);
      notice("Updated.");
    } catch (error) {
      setFailure(describeFailureText(error));
    }
    setBusy(false);
  };

  const renderGroup = (
    field: "activeFrame" | "activeTitle" | "activeNameColor",
    category: string,
    label: string,
    current: string | null | undefined,
    free: string,
  ) => {
    const keys = [...new Set([free, ...(current ? [current] : []), ...keysOf(category)])];
    return (
      <Stack gap="xs">
        <Text variant="label" tone="soft">{label}</Text>
        <View role="radiogroup" aria-label={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {keys.map((key) => (
            <Chip
              key={key}
              radio
              label={key === free ? "Default" : nameOf(category, key)}
              selected={(current ?? free) === key}
              disabled={busy}
              onPress={() => void save({ [field]: key })}
            />
          ))}
        </View>
      </Stack>
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title="Profile look">
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 500 }}>
        <View style={{ padding: space.lg }}>
          <Stack gap="lg">
            <Plane level="raised" radius="md" pad="md" style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              <View
                style={
                  look.frameColour
                    ? { padding: 2, borderRadius: shape.radius.md + 3, borderWidth: 2, borderColor: look.frameColour }
                    : undefined
                }
              >
                <Avatar name={displayName} size={40} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text
                  variant="subheading"
                  numberOfLines={1}
                  style={look.nameColour ? { color: look.nameColour } : undefined}
                >
                  {displayName}
                </Text>
                {resolvedTitle ? (
                  <View style={{ alignSelf: "flex-start" }}>
                    <Badge tone="accent" label={resolvedTitle} />
                  </View>
                ) : (
                  <Text variant="caption" tone="soft">No title equipped</Text>
                )}
              </View>
            </Plane>
            {!owned ? (
              <Text variant="caption" tone="soft">Loading unlocked looks…</Text>
            ) : !owned.data ? (
              <Stack gap="sm">
                <Callout
                  tone={owned.live.offline ? "caution" : "critical"}
                  title={owned.live.offline ? "Offline" : "Unlocked looks unavailable"}
                  message={owned.live.offline ? "Connect to view all unlocked items." : owned.live.failure ?? "Try again in a moment."}
                />
                <Button title="Retry" icon="reset" size="small" variant="quiet" onPress={() => owned.live.retry()} style={{ alignSelf: "flex-start" }} />
              </Stack>
            ) : null}
            {renderGroup("activeFrame", "FRAME", "Frame", stats.activeFrame, "none")}
            {renderGroup("activeTitle", "TITLE", "Title", stats.activeTitle, "Novice")}
            {renderGroup("activeNameColor", "NAME_COLOR", "Name colour", stats.activeNameColor, "default")}
            <Text variant="caption" tone="faint">Unlock more in World.</Text>
            {failure ? (
              <View role="alert" testID="account-cosmetics-error">
                <Text variant="small" tone="critical">{failure}</Text>
              </View>
            ) : null}
          </Stack>
        </View>
      </ScrollView>
    </Sheet>
  );
}

export function YouSection({ stats }: { stats: UserStats }) {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const [editing, setEditing] = useState(false);
  const [editingBio, setEditingBio] = useState(false);
  const [editingLook, setEditingLook] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [email, setEmail] = useState("");
  const [asking, setAsking] = useState(false);
  const [syncingZone, setSyncingZone] = useState(false);

  const detectedZone = deviceTimezone();
  const zoneMismatch = timezoneDiffers(stats.timezone, detectedZone);
  const by = stats.hasPassword ? "password" : "code";
  const emailError = validateEmailChange(email, stats.email);

  const changeEmail = async (proof: { code: string } | { password: string }) => {
    if (!backend) return;
    await backend.reads.saveAccount({
      email: email.trim(),
      ...("code" in proof ? { code: proof.code } : { currentPassword: proof.password }),
    });
    refreshIdentity(backend);
    setEmail("");
    notice("Email updated.");
  };

  const syncDeviceZone = async () => {
    if (!backend || !detectedZone || syncingZone) return;
    setSyncingZone(true);
    try {
      await backend.reads.saveAccount({ timezone: detectedZone });
      refreshIdentity(backend);
      notice(`Timezone set to ${detectedZone}.`);
    } catch (error) {
      notice(describeFailureText(error));
    }
    setSyncingZone(false);
  };

  return (
    <AccountSection title="Profile" testID="account-section-profile">
      <PreviewCard stats={stats} onCustomize={() => setEditingLook(true)} />

      <SettingsGroup label="Account details">
        <SettingsRow
          icon="user"
          title="Name & username"
          value={stats.username ? `@${stats.username}` : stats.name ?? "Set up"}
          testID="account-edit"
          onPress={() => setEditing(true)}
          divider
        />
        <SettingsRow
          icon="mail"
          title="Email"
          value={stats.email ?? "None"}
          testID="account-change-email"
          onPress={() => setEmailing(true)}
          divider
        />
        <SettingsRow
          icon="globe"
          title="Timezone"
          value={stats.timezone ?? "Not set"}
          detail={zoneMismatch && detectedZone ? `Device timezone is ${detectedZone}` : undefined}
          chevron
          divider={Boolean(zoneMismatch && detectedZone)}
          testID="account-timezone-row"
          onPress={() => setEditing(true)}
        />
        {zoneMismatch && detectedZone ? (
          <SettingsRow
            icon="globe"
            iconTone="accent"
            title={syncingZone ? "Updating timezone" : `Use ${detectedZone.split("/").pop()?.replace(/_/g, " ") ?? detectedZone}`}
            badge={<Badge tone="caution" label="Differs from device" />}
            disabled={syncingZone}
            testID="account-use-device-zone-quick"
            onPress={() => void syncDeviceZone()}
          />
        ) : null}
      </SettingsGroup>

      <SettingsGroup label="Public profile">
        <SettingsRow
          icon="link"
          title="Bio & links"
          value={summarizeSocialLinks(stats.socialLinks)}
          detail={stats.bio?.trim() || undefined}
          testID="account-open-bio-links"
          onPress={() => setEditingBio(true)}
          divider
        />
        <SettingsRow
          icon="palette"
          title="Title, frame & colour"
          value={summarizeCosmetics(stats)}
          testID="account-open-cosmetics"
          onPress={() => setEditingLook(true)}
        />
      </SettingsGroup>

      <IdentitySheet stats={stats} open={editing} onClose={() => setEditing(false)} />
      <BioAndLinksSheet stats={stats} open={editingBio} onClose={() => setEditingBio(false)} />
      <CosmeticsSheet stats={stats} open={editingLook} onClose={() => setEditingLook(false)} />

      <Sheet
        open={emailing}
        onClose={() => {
          setEmailing(false);
          setEmail("");
        }}
        title="Change email"
        footer={
          <Button
            title="Continue"
            variant="emphasis"
            fill
            disabled={emailError !== null}
            testID="account-email-continue"
            onPress={() => {
              setEmailing(false);
              setAsking(true);
            }}
          />
        }
      >
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 400 }}>
          <View style={{ padding: space.lg }}>
            <Stack gap="md">
              <Text variant="small" tone="soft">Your current address is notified on change.</Text>
              <TextField
                label="New email"
                value={email}
                onChangeText={setEmail}
                error={email.trim().length > 0 ? emailError ?? undefined : undefined}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                testID="account-new-email"
              />
            </Stack>
          </View>
        </ScrollView>
      </Sheet>

      <ProofSheet
        open={asking}
        onClose={() => {
          setAsking(false);
          setEmail("");
        }}
        action="CHANGE_EMAIL"
        title="Confirm email change"
        consequence={
          by === "password"
            ? `Enter your password to switch to ${email.trim()}.`
            : stats.email
              ? `Enter the verification code sent to ${stats.email}.`
              : "Enter the verification code sent to your email."
        }
        confirmLabel="Change email"
        by={by}
        onConfirm={changeEmail}
      />
    </AccountSection>
  );
}
