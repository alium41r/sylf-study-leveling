"use client";

import React, { useState } from "react";
import { Button } from "@/app/components/aloft/ui";
import { invalidateClientCache } from "@/lib/client-data-cache";
import { getAccountCapability } from "./services/account-capability";
import { NoticeLine } from "./AccountBits";
import { PROVIDERS } from "./providers";
import type { AccountData } from "./useAccountData";
import type { Notice } from "./account-model";
import styles from "./account.module.css";

/**
 * Connected sheet: link / unlink sign-in providers. Unlinking is a second inline step
 * (a body-level modal would sit behind the sheet's top layer) and keeps the "need a password" guard text.
 */
export default function ConnectedAccounts({
  data,
  notice: initialNotice = null,
  onBusyChange,
}: {
  data: Pick<AccountData, "connections" | "reloadConnections">;
  notice?: Notice | null;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { connections, reloadConnections } = data;
  const [notice, setNotice] = useState<Notice | null>(initialNotice);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleConnect = (providerId: string) => {
    window.location.assign(`/api/auth/oauth/${providerId}`);
  };

  const handleConfirmDisconnect = async (providerId: string) => {
    setBusyId(providerId);
    onBusyChange?.(true);
    setNotice(null);
    try {
      const result = await getAccountCapability().disconnectProvider(providerId);
      if (result.ok) {
        invalidateClientCache("/api/user/connections");
        await reloadConnections();
        setConfirming(null);
      } else {
        setNotice({ tone: "error", message: result.error || "Could not disconnect account." });
      }
    } catch {
      setNotice({ tone: "error", message: "Network error while disconnecting provider." });
    } finally {
      setBusyId(null);
      onBusyChange?.(false);
    }
  };

  return (
    <div className={`${styles.stack} ${styles.form}`}>
      <NoticeLine notice={notice} />
      <ul className={styles.rows}>
        {PROVIDERS.map((provider) => {
          const conn = connections?.[provider.id];
          const linked = Boolean(conn?.isLinked);
          const handle = conn?.username ? `@${conn.username}` : conn?.email || "";
          const isConfirming = confirming === provider.id;
          return (
            <li key={provider.id} className={styles.providerItem}>
              <div className={styles.row}>
                <span className={`${styles.rowIcon} ${styles.brandIcon}`} aria-hidden="true">
                  {provider.icon(22)}
                </span>
                <span className={styles.rowText}>
                  <span className={styles.rowLabel}>{provider.name}</span>
                  {linked && handle ? <span className={styles.rowValue}>{handle}</span> : null}
                </span>
                {linked ? (
                  <Button size="small" onClick={() => setConfirming(isConfirming ? null : provider.id)} aria-expanded={isConfirming} disabled={busyId !== null}>
                    Unlink
                  </Button>
                ) : (
                  <Button size="small" variant="solid" onClick={() => handleConnect(provider.id)} disabled={connections === null}>
                    Link
                  </Button>
                )}
              </div>
              {isConfirming ? (
                <div className={styles.confirm} role="group" aria-label={`Unlink ${provider.name}`}>
                  <p>Unlink {provider.name}? Without a password set, you could lose access to your account.</p>
                  <div className={styles.actions}>
                    <Button onClick={() => setConfirming(null)} disabled={busyId !== null}>
                      Cancel
                    </Button>
                    <Button className={styles.dangerBtn} onClick={() => void handleConfirmDisconnect(provider.id)} disabled={busyId !== null}>
                      {busyId === provider.id ? "Unlinking" : "Unlink"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
