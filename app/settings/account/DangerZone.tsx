"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, Eye, EyeOff, LogOut, MonitorOff, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/AuthProvider";
import { Button, Callout, IconButton, TextField } from "@/app/components/aloft/ui";
import { prepareNotesLogout, cancelNotesLogout } from "@/lib/notes/session";
import { getAccountCapability } from "./services/account-capability";
import { NoticeLine } from "./AccountBits";
import type { Notice } from "./account-model";
import styles from "./account.module.css";

type ActionId = "logout" | "logout_all" | "reset_progress" | "delete_account";

const ACTIONS: { id: ActionId; label: string; icon: React.ReactNode }[] = [
  { id: "logout", label: "Log out", icon: <LogOut size={20} /> },
  { id: "logout_all", label: "Log out everywhere", icon: <MonitorOff size={20} /> },
  { id: "reset_progress", label: "Reset progress", icon: <RotateCcw size={20} /> },
  { id: "delete_account", label: "Delete account", icon: <Trash2 size={20} /> },
];

/**
 * Danger sheet. Each action is a second step inside the sheet (never a body-level modal, which a native
 * <dialog> would cover) and keeps its proof: password or emailed code, plus the consequence text.
 */
export default function DangerZone({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const { user, logout, refreshStats } = useAuth();
  const router = useRouter();
  const isVerified = user?.verificationStatus === "VERIFIED";

  const [active, setActive] = useState<ActionId | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<Notice | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const open = (id: ActionId) => {
    setActive(id);
    setPassword("");
    setOtpCode("");
    setFeedback(null);
    setCooldown(0);
  };

  const back = () => {
    if (isSubmitting) return;
    setActive(null);
    setPassword("");
    setOtpCode("");
    setFeedback(null);
  };

  const run = async (task: () => Promise<void>) => {
    setIsSubmitting(true);
    onBusyChange?.(true);
    setFeedback(null);
    try {
      await task();
    } finally {
      setIsSubmitting(false);
      onBusyChange?.(false);
    }
  };

  const handleLogout = () =>
    run(async () => {
      try {
        await logout();
        router.push("/login");
      } catch (error) {
        setFeedback({ tone: "error", message: error instanceof Error ? error.message : "Sign out could not finish. Keep this tab open and try again." });
      }
    });

  const handleLogoutAll = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      try {
        await prepareNotesLogout(user ? String(user.id) : null);
        const result = await getAccountCapability().logoutAllDevices(password);
        if (result.ok) {
          await logout();
          router.push("/login");
        } else {
          cancelNotesLogout(user ? String(user.id) : null);
          setFeedback({ tone: "error", message: result.error || "Failed to revoke all sessions." });
        }
      } catch (error) {
        cancelNotesLogout(user ? String(user.id) : null);
        setFeedback({ tone: "error", message: error instanceof Error ? error.message : "Could not revoke sessions. Keep this tab open and try again." });
      }
    });
  };

  const handleSendCode = async (action: "RESET_PROGRESS" | "DELETE_ACCOUNT") => {
    if (cooldown > 0 || isSendingCode) return;
    setIsSendingCode(true);
    setFeedback(null);
    try {
      const result = await getAccountCapability().sendSecurityCode(action);
      if (result.ok) {
        setFeedback({ tone: "success", message: result.message || "Code sent to your email." });
        setCooldown(30);
      } else {
        setFeedback({ tone: "error", message: result.error || "Failed to send code." });
      }
    } catch {
      setFeedback({ tone: "error", message: "Network error. Failed to send verification code." });
    } finally {
      setIsSendingCode(false);
    }
  };

  const proofReady = isVerified ? otpCode.length === 6 : Boolean(password);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofReady) return;
    await run(async () => {
      try {
        const result = await getAccountCapability().resetProgress(isVerified ? { code: otpCode } : { password });
        if (result.ok) {
          if (refreshStats) await refreshStats();
          setFeedback({ tone: "success", message: result.message || "Progress reset. Starting at Level 1." });
          setTimeout(() => router.push("/dashboard"), 1200);
        } else {
          setFeedback({ tone: "error", message: result.error || "Failed to reset progression." });
        }
      } catch {
        setFeedback({ tone: "error", message: "Network error. Failed to reset progression." });
      }
    });
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofReady) return;
    await run(async () => {
      try {
        const result = await getAccountCapability().deleteAccount(isVerified ? { code: otpCode } : { password });
        if (result.ok) {
          logout();
          router.push("/register");
        } else {
          setFeedback({ tone: "error", message: result.error || "Failed to delete account." });
        }
      } catch {
        setFeedback({ tone: "error", message: "Network error. Could not delete account." });
      }
    });
  };

  const passwordField = (
    <div className={styles.passwordRow}>
      <TextField
        label="Account password"
        type={showPassword ? "text" : "password"}
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
        required
        disabled={isSubmitting}
      />
      <IconButton label={showPassword ? "Hide password" : "Show password"} icon={showPassword ? <EyeOff size={18} /> : <Eye size={18} />} onClick={() => setShowPassword((v) => !v)} />
    </div>
  );

  const codeBlock = (action: "RESET_PROGRESS" | "DELETE_ACCOUNT") => (
    <>
      <div className={styles.codeRow}>
        <span className={styles.rowValue}>{user?.email || "Registered email"}</span>
        <Button size="small" onClick={() => void handleSendCode(action)} disabled={isSendingCode || cooldown > 0}>
          {isSendingCode ? "Sending" : cooldown > 0 ? `Resend ${cooldown}s` : "Send code"}
        </Button>
      </div>
      <TextField
        label="6-digit code"
        mono
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={otpCode}
        onChange={(v) => setOtpCode(v.replace(/\D/g, ""))}
        placeholder="123456"
        required
        disabled={isSubmitting}
      />
    </>
  );

  const proof = (action: "RESET_PROGRESS" | "DELETE_ACCOUNT") =>
    isVerified ? (
      codeBlock(action)
    ) : (
      <>
        <p className={styles.caution}>Email unverified: confirm with your password.</p>
        {passwordField}
      </>
    );

  const stepActions = (submitLabel: string, busyLabel: string, disabled: boolean) => (
    <div className={styles.actions}>
      <Button onClick={back} disabled={isSubmitting}>
        Cancel
      </Button>
      <Button type="submit" className={styles.dangerBtn} disabled={isSubmitting || disabled}>
        {isSubmitting ? busyLabel : submitLabel}
      </Button>
    </div>
  );

  if (!active) {
    return (
      <div className={`${styles.stack} ${styles.rows}`}>
        {ACTIONS.map((action) => (
          <button key={action.id} type="button" className={styles.dangerRow} onClick={() => open(action.id)}>
            <span className={styles.rowIcon} aria-hidden="true">
              {action.icon}
            </span>
            <span className={styles.rowLabel}>{action.label}</span>
            <ChevronRight size={18} aria-hidden="true" className={styles.dangerChevron} />
          </button>
        ))}
      </div>
    );
  }

  const current = ACTIONS.find((a) => a.id === active);

  return (
    <div className={`${styles.stack} ${styles.form}`}>
      <div className={styles.stepHead}>
        <IconButton label="Back" icon={<ArrowLeft size={18} />} onClick={back} disabled={isSubmitting} />
        <h3 className={styles.stepTitle}>{current?.label}</h3>
      </div>

      {active === "logout" ? (
        <>
          <NoticeLine notice={feedback} />
          <p className={styles.muted}>Sign out of this device?</p>
          <div className={styles.actions}>
            <Button onClick={back} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button className={styles.dangerBtn} onClick={() => void handleLogout()} disabled={isSubmitting}>
              {isSubmitting ? "Signing out" : "Log out"}
            </Button>
          </div>
        </>
      ) : null}

      {active === "logout_all" ? (
        <form onSubmit={handleLogoutAll} className={styles.stack}>
          <p className={styles.muted}>Ends every session on every device.</p>
          {passwordField}
          <NoticeLine notice={feedback} />
          {stepActions("Log out everywhere", "Revoking", !password)}
        </form>
      ) : null}

      {active === "reset_progress" ? (
        <form onSubmit={handleReset} className={styles.stack}>
          <Callout tone="caution" title="Back to Level 1">
            Level and XP reset to 0 and your active quest log is cleared. Your account and cosmetics stay.
          </Callout>
          {proof("RESET_PROGRESS")}
          <NoticeLine notice={feedback} />
          {stepActions("Reset progress", "Resetting", !proofReady)}
        </form>
      ) : null}

      {active === "delete_account" ? (
        <form onSubmit={handleDelete} className={styles.stack}>
          <Callout tone="critical" title="This cannot be undone">
            Your account, study history, quests, progress and social records are deleted permanently. Your Notes unlock key is removed too: export unsynced Notes from every device first.
          </Callout>
          {proof("DELETE_ACCOUNT")}
          <NoticeLine notice={feedback} />
          {stepActions("Delete account", "Deleting", !proofReady)}
        </form>
      ) : null}
    </div>
  );
}
