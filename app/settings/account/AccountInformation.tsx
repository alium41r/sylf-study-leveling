"use client";

import React, { useState, useEffect } from "react";
import { MailCheck, LocateFixed } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { Button, IconButton, TextField } from "@/app/components/aloft/ui";
import { TimezoneService } from "@/lib/timezone-service";
import { getAccountCapability } from "./services/account-capability";
import { NoticeLine } from "./AccountBits";
import type { Notice } from "./account-model";
import styles from "./account.module.css";

/** Profile sheet: username, name, email (with proof), timezone, verification. */
export default function AccountInformation({
  notice: initialNotice = null,
  onBusyChange,
}: {
  notice?: Notice | null;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { user, isLoading, mutateUser, refreshStats, login } = useAuth();

  const [formData, setFormData] = useState({ username: "", name: "", email: "", timezone: "UTC" });
  const [isSaving, setIsSaving] = useState(false);
  // Changing the address needs proof: the password, or for an account with none, a code sent to the current address.
  const [emailProof, setEmailProof] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [status, setStatus] = useState<Notice | null>(initialNotice);

  const [liveTime, setLiveTime] = useState("");
  const timezoneOptions = TimezoneService.getTimezoneList();

  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [verificationCooldown, setVerificationCooldown] = useState(0);
  const [verificationFeedback, setVerificationFeedback] = useState<Notice | null>(null);

  const userSyncKey = user
    ? `${user.id}:${user.username ?? ""}:${user.name ?? ""}:${user.email ?? ""}:${user.timezone ?? ""}`
    : "";
  const [prevUserSyncKey, setPrevUserSyncKey] = useState("");
  if (user && userSyncKey !== prevUserSyncKey) {
    setPrevUserSyncKey(userSyncKey);
    setFormData({
      username: user.username || "",
      name: user.name || "",
      email: user.email || "",
      timezone: user.timezone || "UTC",
    });
  }

  useEffect(() => {
    const updateClock = () => {
      try {
        const safeTz = TimezoneService.validateTimezone(formData.timezone) ? formData.timezone : "UTC";
        setLiveTime(
          new Intl.DateTimeFormat("en-US", { timeZone: safeTz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date())
        );
      } catch {
        setLiveTime("");
      }
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [formData.timezone]);

  useEffect(() => {
    if (verificationCooldown <= 0) return;
    const timer = setInterval(() => setVerificationCooldown((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [verificationCooldown]);

  const isDirty = user
    ? formData.username !== (user.username || "") ||
      formData.name !== (user.name || "") ||
      formData.email !== (user.email || "") ||
      formData.timezone !== (user.timezone || "UTC")
    : false;

  const setField = (name: "username" | "name" | "email" | "timezone", value: string) => {
    const sanitized = name === "username" ? value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) : value;
    setFormData((prev) => ({ ...prev, [name]: sanitized }));
    if (status) setStatus(null);
  };

  const handleAutoDetectTimezone = () => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && TimezoneService.validateTimezone(detected)) {
        setFormData((prev) => ({ ...prev, timezone: detected }));
        if (status) setStatus(null);
      }
    } catch {
      // Fallback silently if browser blocks timezone detection
    }
  };

  const handleSendVerification = async () => {
    if (!user || verificationCooldown > 0) return;
    setIsSendingVerification(true);
    setVerificationFeedback(null);
    try {
      const result = await getAccountCapability().sendEmailVerification();
      if (result.ok) {
        setVerificationFeedback({ tone: "success", message: result.message || "Verification link sent to your email." });
        setVerificationCooldown(30);
      } else {
        setVerificationFeedback({ tone: "error", message: result.error || "Failed to send verification link." });
      }
    } catch {
      setVerificationFeedback({ tone: "error", message: "Network error. Could not send verification link." });
    } finally {
      setIsSendingVerification(false);
    }
  };

  const fail = (message: string) => setStatus({ tone: "error", message });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty || !user) return;

    if (formData.username.length < 3 || formData.username.length > 20) return fail("Username must be between 3 and 20 characters.");
    if (!/^[a-z0-9_]+$/.test(formData.username)) return fail("Username can only contain lowercase letters, numbers, and underscores.");
    if (!formData.name.trim() || formData.name.length > 30) return fail("Display name must be between 1 and 30 characters.");
    if (!formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) return fail("Please enter a valid email address.");
    if (!TimezoneService.validateTimezone(formData.timezone)) return fail("Please select a valid IANA timezone.");

    const emailChanged = formData.email !== (user.email || "");
    if (emailChanged && !emailProof) {
      return fail(user.hasPassword === false ? "Enter the code sent to your current email." : "Enter your password to change your email.");
    }

    setIsSaving(true);
    onBusyChange?.(true);
    setStatus(null);

    // Optimistic update, rolled back on failure.
    mutateUser({ ...user, username: formData.username, name: formData.name, email: formData.email, timezone: formData.timezone });

    try {
      const result = await getAccountCapability().updateAccount({
        username: formData.username,
        name: formData.name,
        email: formData.email,
        timezone: formData.timezone,
        ...(emailChanged ? (user.hasPassword === false ? { code: emailProof.trim() } : { currentPassword: emailProof }) : {}),
      });

      if (result.ok) {
        setEmailProof("");
        setCodeSent(false);
        if (result.data?.user) login(result.data.user);
        setStatus({ tone: "success", message: result.message || "Saved." });
        await refreshStats();
      } else {
        mutateUser(user);
        setStatus({ tone: "error", message: result.error || "Failed to update account information." });
      }
    } catch (err) {
      console.error(err);
      mutateUser(user);
      setStatus({ tone: "error", message: "Network error. Failed to connect to server." });
    } finally {
      setIsSaving(false);
      onBusyChange?.(false);
    }
  };

  if (isLoading || !user) {
    return <div className={`sylf-shimmer ${styles.skeletonBlock}`} aria-hidden="true" />;
  }

  const isVerified = user.verificationStatus === "VERIFIED";
  const emailChanged = formData.email !== (user.email || "");
  const noPassword = user.hasPassword === false;

  return (
    <form onSubmit={handleSave} className={`${styles.stack} ${styles.form}`}>
      <NoticeLine notice={status} />

      <TextField label="Username" value={formData.username} onChange={(v) => setField("username", v)} maxLength={20} autoComplete="username" autoCapitalize="none" spellCheck={false} disabled={isSaving} />
      <TextField label="Name" value={formData.name} onChange={(v) => setField("name", v)} maxLength={30} autoComplete="name" disabled={isSaving} />
      <TextField label="Email" type="email" value={formData.email} onChange={(v) => setField("email", v)} autoComplete="email" disabled={isSaving} />

      {emailChanged ? (
        <div className={styles.proof}>
          <TextField
            label={noPassword ? "Code from your current email" : "Your password"}
            type={noPassword ? "text" : "password"}
            autoComplete={noPassword ? "one-time-code" : "current-password"}
            value={emailProof}
            onChange={setEmailProof}
            disabled={isSaving}
          />
          {noPassword ? (
            <Button
              size="small"
              disabled={isSaving || codeSent}
              onClick={async () => {
                const result = await getAccountCapability().sendSecurityCode("CHANGE_EMAIL");
                setCodeSent(result.ok);
                setStatus({ tone: result.ok ? "success" : "error", message: result.message || result.error || (result.ok ? "Code sent." : "Couldn't send a code.") });
              }}
            >
              {codeSent ? "Code sent" : "Send a code"}
            </Button>
          ) : null}
          <p className={styles.caution}>A new email must be verified again.</p>
        </div>
      ) : null}

      <div className={styles.zoneRow}>
        <label className={styles.selectField}>
          <span>Timezone</span>
          <select value={formData.timezone} onChange={(e) => setField("timezone", e.target.value)} disabled={isSaving} className={styles.select}>
            {Array.from(new Set(timezoneOptions.map((t) => t.region))).map((region) => (
              <optgroup key={region} label={region}>
                {timezoneOptions
                  .filter((t) => t.region === region)
                  .map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label} ({tz.offset})
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <IconButton label="Detect timezone" icon={<LocateFixed size={18} />} onClick={handleAutoDetectTimezone} disabled={isSaving} />
      </div>
      {liveTime ? (
        <p className={styles.clock} data-instrument aria-live="off">
          {liveTime}
        </p>
      ) : null}

      <div className={styles.verifyRow}>
        <span className={`${styles.dot} ${isVerified ? styles.dotOk : styles.dotWarn}`} aria-hidden="true" />
        <span className={styles.rowLabel}>{isVerified ? "Verified" : "Unverified"}</span>
        {!isVerified ? (
          <Button size="small" icon={<MailCheck size={16} />} onClick={handleSendVerification} disabled={isSendingVerification || verificationCooldown > 0}>
            {isSendingVerification ? "Sending" : verificationCooldown > 0 ? `${verificationCooldown}s` : "Verify email"}
          </Button>
        ) : null}
      </div>
      <NoticeLine notice={verificationFeedback} />

      <div className={styles.actions}>
        <Button type="submit" variant="solid" disabled={!isDirty || isSaving}>
          {isSaving ? "Saving" : "Save"}
        </Button>
      </div>
    </form>
  );
}
