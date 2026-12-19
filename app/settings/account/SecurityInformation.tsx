"use client";

import React, { useEffect, useRef, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { Button, TextField } from "@/app/components/aloft/ui";
import { getAccountCapability } from "./services/account-capability";
import { IconRow, NoticeLine } from "./AccountBits";
import type { Notice } from "./account-model";
import styles from "./account.module.css";

/** Security sheet: change password (current password proof) and the 2FA placeholder. */
export default function SecurityInformation({
  onBusyChange,
  onDone,
}: {
  onBusyChange?: (busy: boolean) => void;
  /** Called a moment after a successful change so the sheet can close. */
  onDone?: () => void;
}) {
  const { user, isLoading, login } = useAuth();
  const [editing, setEditing] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<Notice | null>(null);
  const [showTwoFactor, setShowTwoFactor] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    []
  );

  const setField = (name: keyof typeof passwords, value: string) => {
    setPasswords((prev) => ({ ...prev, [name]: value }));
    if (status) setStatus(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwords.newPassword !== passwords.confirmPassword) {
      setStatus({ tone: "error", message: "New password and confirmation do not match." });
      return;
    }
    if (passwords.currentPassword === passwords.newPassword) {
      setStatus({ tone: "error", message: "New password must be different from current password." });
      return;
    }
    setIsSaving(true);
    onBusyChange?.(true);
    setStatus(null);
    try {
      const result = await getAccountCapability().changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
        confirmPassword: passwords.confirmPassword,
      });
      if (result.ok) {
        setStatus({ tone: "success", message: result.message || "Password updated." });
        // Replace current session seamlessly
        if (user) login(user);
        closeTimer.current = setTimeout(() => onDone?.(), 1500);
      } else {
        setStatus({ tone: "error", message: result.error || "An error occurred." });
      }
    } catch {
      setStatus({ tone: "error", message: "Failed to connect to the server." });
    } finally {
      setIsSaving(false);
      onBusyChange?.(false);
    }
  };

  if (isLoading || !user) return <div className={`sylf-shimmer ${styles.skeletonBlock}`} aria-hidden="true" />;

  return (
    <div className={`${styles.stack} ${styles.form}`}>
      {editing ? (
        <form onSubmit={submit} className={styles.stack}>
          <NoticeLine notice={status} />
          <TextField label="Current password" type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(v) => setField("currentPassword", v)} disabled={isSaving} required />
          <TextField label="New password" type="password" autoComplete="new-password" minLength={6} value={passwords.newPassword} onChange={(v) => setField("newPassword", v)} disabled={isSaving} required />
          <TextField label="Confirm new password" type="password" autoComplete="new-password" minLength={6} value={passwords.confirmPassword} onChange={(v) => setField("confirmPassword", v)} disabled={isSaving} required />
          <div className={styles.actions}>
            <Button onClick={() => setEditing(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" variant="solid" disabled={isSaving}>
              {isSaving ? "Saving" : "Update password"}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <IconRow icon={<KeyRound size={20} />} label="Password" value={user.hasPassword === false ? "Not set" : undefined}>
            <Button size="small" onClick={() => setEditing(true)}>
              Change
            </Button>
          </IconRow>
          <IconRow icon={<ShieldCheck size={20} />} label="Two-factor" value="Off">
            <Button size="small" onClick={() => setShowTwoFactor((open) => !open)} aria-expanded={showTwoFactor}>
              Set up
            </Button>
          </IconRow>
          {showTwoFactor ? <p className={styles.caution}>Authenticator-app sign-in isn&apos;t available yet. It arrives in a later release.</p> : null}
        </>
      )}
    </div>
  );
}
