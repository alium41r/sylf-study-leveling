"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link2, Lock, Monitor, Shield, TriangleAlert, User } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { invalidateClientCache } from "@/lib/client-data-cache";
import { HubCard, HubPage, HubSheet, HubSkeleton } from "../../components/hub";
import AccountInformation from "../AccountInformation";
import SecurityInformation from "../SecurityInformation";
import PrivacyInformation from "../PrivacyInformation";
import ConnectedAccounts from "../ConnectedAccounts";
import SessionsInformation from "../SessionsInformation";
import DangerZone from "../DangerZone";
import { AccountHero } from "../AccountHero";
import { PROVIDERS } from "../providers";
import { useAccountData } from "../useAccountData";
import { privacyLevelLabel, securityRing, sheetFromKey, type Notice, type SecurityRing, type SheetId } from "../account-model";
import styles from "../account.module.css";

const SHEET_TITLES: Record<SheetId, string> = {
  profile: "Profile",
  security: "Security",
  privacy: "Privacy",
  connected: "Connected",
  devices: "Devices",
  danger: "Danger",
};
/** Hidden in Super Simple, as the old Privacy / Connected / Sessions sections were. */
const SIMPLE_HIDDEN: SheetId[] = ["privacy", "connected", "devices"];

function Tile({
  icon,
  name,
  status,
  statusText,
  tone,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  status?: ReactNode;
  statusText?: string;
  tone?: "danger" | "ok" | "warn";
  onClick: () => void;
}) {
  return (
    <HubCard as="div" label={statusText ? `${name}: ${statusText}` : name} className={`${styles.tile} ${tone === "danger" ? styles.tileDanger : ""}`} onClick={onClick}>
      <span className={styles.tileIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.tileName}>{name}</span>
      <span className={styles.tileStatus}>
        {status && (tone === "ok" || tone === "warn") ? <span className={`${styles.dot} ${tone === "ok" ? styles.dotOk : styles.dotWarn}`} aria-hidden="true" /> : null}
        {status}
      </span>
    </HubCard>
  );
}

export function AccountSettingsScreen() {
  const { user, isLoading, refreshStats } = useAuth();
  const { simple } = useSuperSimple();
  const data = useAccountData(user?.id);

  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [busy, setBusy] = useState(false);
  const [notices, setNotices] = useState<Partial<Record<SheetId, Notice>>>({});

  const { reloadConnections } = data;

  // Deep links: ?tab=, #security style anchors, OAuth return (?connected / ?error), email verification (?verified / ?verify_error).
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const url = new URL(window.location.href);
      const params = url.searchParams;
      const connected = params.get("connected");
      const error = params.get("error");
      const verified = params.get("verified");
      const verifyError = params.get("verify_error");
      let target: SheetId | null = sheetFromKey(params.get("tab")) ?? sheetFromKey(url.hash);
      const next: Partial<Record<SheetId, Notice>> = {};

      if (connected) {
        invalidateClientCache("/api/user/connections");
        void reloadConnections();
        next.connected = { tone: "success", message: `${connected.toUpperCase()} linked.` };
        target = "connected";
      }
      if (error) {
        next.connected = { tone: "error", message: decodeURIComponent(error) };
        target = "connected";
      }
      if (verified) {
        void refreshStats();
        next.profile = { tone: "success", message: "Email verified." };
        target = "profile";
      }
      if (verifyError) {
        next.profile = { tone: "error", message: verifyError };
        target = "profile";
      }
      if (connected || error || verified || verifyError) {
        for (const key of ["connected", "error", "verified", "verify_error"]) params.delete(key);
        window.history.replaceState({}, "", url.toString());
        setNotices(next);
      }
      if (target) setSheet(target);
    });
    return () => {
      active = false;
    };
  }, [reloadConnections, refreshStats]);

  const open = useCallback((id: SheetId) => setSheet(id), []);
  const close = useCallback(() => {
    if (busy) return;
    setSheet(null);
    setNotices({});
  }, [busy]);

  if (isLoading || !user) {
    return (
      <HubPage title="Account" width="narrow">
        <HubSkeleton variant="hero" />
      </HubPage>
    );
  }

  const linked = data.connections ? PROVIDERS.filter((p) => data.connections?.[p.id]?.isLinked) : null;
  const rawRing = securityRing({
    emailVerified: user.verificationStatus ? user.verificationStatus === "VERIFIED" : null,
    hasPassword: user.hasPassword ?? null,
    providerLinked: simple || !linked ? null : linked.length > 0,
    sessionCount: simple || !data.sessions ? null : data.sessions.length,
  });
  const connFailed = !simple && !linked && data.connectionsError;
  const sessFailed = !simple && !data.sessions && Boolean(data.sessionsError);
  const ringState = connFailed || sessFailed ? "error" : !simple && (!linked || !data.sessions) ? "pending" : "ready";
  const ring: SecurityRing = ringState === "ready" ? rawRing : { checks: [], passed: 0, total: 0, next: null };
  const retryFacts = () => {
    if (connFailed) void data.reloadConnections();
    if (sessFailed) void data.reloadSessions();
  };
  const visibleSheet = sheet && !(simple && SIMPLE_HIDDEN.includes(sheet)) ? sheet : null;
  const verified = user.verificationStatus === "VERIFIED";
  const profileLevel = data.privacyLoaded ? privacyLevelLabel(data.privacy.profileVisibility) : "";

  return (
    <HubPage title="Account" width="narrow">
      <AccountHero user={user} ring={ring} state={ringState} onRetry={retryFacts} onOpen={open} />

      <div className={styles.tiles}>
        <Tile
          icon={<User size={22} />}
          name="Profile"
          tone={user.verificationStatus ? (verified ? "ok" : "warn") : undefined}
          status={user.verificationStatus ? (verified ? "Verified" : "Unverified") : undefined}
          statusText={user.verificationStatus ? (verified ? "Verified" : "Unverified") : undefined}
          onClick={() => open("profile")}
        />
        <Tile
          icon={<Lock size={22} />}
          name="Security"
          status={ringState === "ready" && ring.total > 0 ? <span data-instrument>{`${ring.passed}/${ring.total}`}</span> : undefined}
          statusText={ringState === "ready" && ring.total > 0 ? `${ring.passed} of ${ring.total}` : undefined}
          onClick={() => open("security")}
        />
        {simple ? null : (
          <>
            <Tile icon={<Shield size={22} />} name="Privacy" status={profileLevel || undefined} statusText={profileLevel || undefined} onClick={() => open("privacy")} />
            <Tile
              icon={<Link2 size={22} />}
              name="Connected"
              status={
                connFailed ? (
                  "Retry"
                ) : linked ? (
                  linked.length > 0 ? (
                    <span className={styles.logos}>{linked.map((p) => <span key={p.id}>{p.icon(16)}</span>)}</span>
                  ) : (
                    "None"
                  )
                ) : undefined
              }
              statusText={connFailed ? "Retry" : linked ? (linked.length > 0 ? linked.map((p) => p.name).join(", ") : "None") : undefined}
              onClick={() => (connFailed ? void data.reloadConnections() : open("connected"))}
            />
            <Tile
              icon={<Monitor size={22} />}
              name="Devices"
              status={data.sessions ? <span data-instrument>{data.sessions.length}</span> : sessFailed ? "Retry" : undefined}
              statusText={data.sessions ? String(data.sessions.length) : sessFailed ? "Retry" : undefined}
              onClick={() => (sessFailed ? void data.reloadSessions() : open("devices"))}
            />
          </>
        )}
        <Tile icon={<TriangleAlert size={22} />} name="Danger" tone="danger" status="Reset, delete" statusText="Reset, delete" onClick={() => open("danger")} />
      </div>

      <HubSheet open={visibleSheet !== null} onClose={close} title={visibleSheet ? SHEET_TITLES[visibleSheet] : ""}>
        {visibleSheet === "profile" ? <AccountInformation notice={notices.profile} onBusyChange={setBusy} /> : null}
        {visibleSheet === "security" ? <SecurityInformation onBusyChange={setBusy} onDone={() => setSheet(null)} /> : null}
        {visibleSheet === "privacy" ? <PrivacyInformation data={data} onBusyChange={setBusy} /> : null}
        {visibleSheet === "connected" ? <ConnectedAccounts data={data} notice={notices.connected} onBusyChange={setBusy} /> : null}
        {visibleSheet === "devices" ? <SessionsInformation data={data} onBusyChange={setBusy} /> : null}
        {visibleSheet === "danger" ? <DangerZone onBusyChange={setBusy} /> : null}
      </HubSheet>
    </HubPage>
  );
}

export default AccountSettingsScreen;
