"use client";

import React, { useState } from "react";
import { Globe, Laptop, Monitor, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import { Button } from "@/app/components/aloft/ui";
import { getAccountCapability } from "./services/account-capability";
import { NoticeLine } from "./AccountBits";
import type { AccountData } from "./useAccountData";
import type { Notice } from "./account-model";
import styles from "./account.module.css";

function DeviceIcon({ device, platform }: { device: string; platform: string }) {
  const d = `${device} ${platform}`.toLowerCase();
  if (d.includes("iphone") || d.includes("android") || d.includes("mobile")) return <Smartphone size={20} />;
  if (d.includes("mac") || d.includes("windows") || d.includes("linux") || d.includes("laptop")) return <Laptop size={20} />;
  if (d.includes("desktop") || d.includes("pc")) return <Monitor size={20} />;
  return <Globe size={20} />;
}

/** Devices sheet: active sessions with an inline two-step revoke. */
export default function SessionsInformation({
  data,
  onBusyChange,
}: {
  data: Pick<AccountData, "sessions" | "sessionsLoading" | "sessionsError" | "removeSession" | "reloadSessions">;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { logout } = useAuth();
  const router = useRouter();
  const { sessions, sessionsLoading, sessionsError, removeSession, reloadSessions } = data;
  const [confirming, setConfirming] = useState<string | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const confirmRevoke = async (id: string) => {
    setIsRevoking(true);
    onBusyChange?.(true);
    setNotice(null);
    try {
      const result = await getAccountCapability().revokeSession(id);
      if (result.ok) {
        if (result.data?.isCurrent) {
          await logout();
          router.push("/login");
          return;
        }
        removeSession(id);
        setConfirming(null);
      } else {
        setNotice({ tone: "error", message: result.error || "Failed to revoke session" });
      }
    } catch (err) {
      console.error("Failed to revoke session:", err);
      setNotice({ tone: "error", message: "Failed to revoke session. Please try again." });
    } finally {
      setIsRevoking(false);
      onBusyChange?.(false);
    }
  };

  if (sessionsLoading && !sessions) return <div className={`sylf-shimmer ${styles.skeletonBlock}`} aria-hidden="true" />;

  return (
    <div className={`${styles.stack} ${styles.form}`}>
      <NoticeLine notice={notice ?? (sessionsError ? { tone: "error", message: sessionsError } : null)} />
      {sessionsError ? (
        <div className={styles.actions}>
          <Button onClick={() => void reloadSessions()}>Try again</Button>
        </div>
      ) : null}
      <ul className={styles.rows}>
        {(sessions ?? []).map((session) => {
          const isConfirming = confirming === session.id;
          return (
            <li key={session.id} className={styles.providerItem}>
              <div className={styles.row}>
                <span className={styles.rowIcon} aria-hidden="true">
                  <DeviceIcon device={session.device} platform={session.platform} />
                </span>
                <span className={styles.rowText}>
                  <span className={styles.rowLabel}>{session.device}</span>
                  <span className={styles.rowValue}>
                    {[session.platform, session.location].filter(Boolean).join(" · ")}
                  </span>
                  <span className={`${styles.rowValue} ${session.isCurrent ? styles.nowText : ""}`}>
                    {session.isCurrent ? "This device" : session.lastActive}
                  </span>
                </span>
                {!session.isCurrent ? (
                  <Button size="small" onClick={() => setConfirming(isConfirming ? null : session.id)} aria-expanded={isConfirming} disabled={isRevoking}>
                    Revoke
                  </Button>
                ) : null}
              </div>
              {isConfirming ? (
                <div className={styles.confirm} role="group" aria-label={`Revoke ${session.device}`}>
                  <p>Sign out this device? It disconnects immediately and must log in again.</p>
                  <div className={styles.actions}>
                    <Button onClick={() => setConfirming(null)} disabled={isRevoking}>
                      Cancel
                    </Button>
                    <Button className={styles.dangerBtn} onClick={() => void confirmRevoke(session.id)} disabled={isRevoking}>
                      {isRevoking ? "Revoking" : "Revoke"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {sessions && sessions.length === 0 && !sessionsError ? <p className={styles.muted}>No devices</p> : null}
    </div>
  );
}
