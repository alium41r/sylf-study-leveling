"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";
import UserAvatar from "@/app/components/UserAvatar";
import type { UserStats } from "@/app/components/AuthProvider";
import { Button } from "@/app/components/aloft/ui";
import { HubCard, HubChip, Ring } from "../components/hub";
import type { SecurityRing, SheetId } from "./account-model";
import styles from "./account.module.css";

/** Identity card (avatar, name, @handle, rank chip, tap-to-copy scholar ID) beside the security ring. */
export function AccountHero({
  user,
  ring,
  state,
  onRetry,
  onOpen,
}: {
  user: UserStats;
  ring: SecurityRing;
  /** pending: some fact still loading; error: a fact failed to load; ready: ring is honest. */
  state: "pending" | "error" | "ready";
  onRetry: () => void;
  onOpen: (sheet: SheetId) => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const scholarId = user.scholarId || `#${user.id.toString().padStart(6, "0")}`;
  const copyId = () => {
    void navigator.clipboard?.writeText(scholarId);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  const known = state === "ready" && ring.total > 0;
  const done = known && ring.passed === ring.total;
  const next = ring.next;
  const tone = !known ? "default" : ring.passed === ring.total ? "success" : ring.passed * 2 < ring.total ? "warn" : "default";

  return (
    <div className={styles.hero}>
      <HubCard as="section" label="Identity" className={styles.identity}>
        <UserAvatar src={user.avatarUrl} name={user.name} username={user.username} size={72} />
        <div className={styles.identityText}>
          <p className={styles.name}>{user.name || user.username}</p>
          <p className={styles.handle}>@{user.username}</p>
          <div className={styles.chips}>
            <HubChip>{`${user.hunterRank || "E"} · Lv ${user.level || 1}`}</HubChip>
          </div>
        </div>
        <button type="button" className={styles.idButton} onClick={copyId} aria-label={copied ? "Scholar ID copied" : `Copy scholar ID ${scholarId}`}>
          <span data-instrument>{scholarId}</span>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        </button>
      </HubCard>

      <HubCard as="section" label="Security" className={styles.ringCard}>
        <Ring
          value={known ? ring.passed : 0}
          max={known ? ring.total : 1}
          size="var(--acct-ring)"
          stroke={10}
          tone={tone}
          label={known ? `Security: ${ring.passed} of ${ring.total} checks` : "Security"}
        >
          {done ? <Check size={26} aria-hidden="true" /> : known ? (
            <span className={styles.ringNumber}>
              {ring.passed}
              <small>/{ring.total}</small>
            </span>
          ) : (
            <ShieldCheck size={26} aria-hidden="true" />
          )}
        </Ring>
        <div className={styles.ringSide}>
          {known ? (
            <span className={styles.ringText}>
              Security
            </span>
          ) : state === "pending" ? (
            <span className={`sylf-shimmer ${styles.ringPlaceholder}`} aria-hidden="true" />
          ) : null}
          {state === "error" ? (
            <Button size="small" onClick={onRetry}>
              Retry
            </Button>
          ) : next && known ? (
            <Button size="small" variant="emphasis" onClick={() => onOpen(next.sheet)}>
              {next.label}
            </Button>
          ) : null}
        </div>
      </HubCard>
    </div>
  );
}
