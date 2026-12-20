"use client";

// ============================================================================
// Dedicated Focus Room Page — Isolated Study Experience (Phase 4B)
// ============================================================================
// Two-page study room at /focus-party/[id]/focus: the normal Focus timer with
// room chat/presence on top (page 1) and everyone in the room (page 2).
// ============================================================================

import React, { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import {
  FocusPartyProvider,
  useFocusParty,
} from "@/app/social/components/focus-party/FocusPartyContext";
import { StudyRoomScreen } from "@/app/social/components/study-room/StudyRoomScreen";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { SimpleSwap } from "@/app/components/super-simple";
import styles from "@/app/social/components/focus-party/FocusParty.module.css";

interface FocusPartyFocusPageProps {
  params: Promise<{ id: string }>;
}

function FocusPartyRoomGate({ partyId }: { partyId: number }) {
  const router = useRouter();
  const autoJoinAttemptedRef = useRef(false);
  const [joinFailed, setJoinFailed] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  const { user, isLoading: isAuthLoading } = useAuth();
  const {
    party,
    isLoading: isPartyLoading,
    error,
    joinParty,
    refresh,
    enterFocus,
    myParticipant,
  } = useFocusParty({ subscribeClock: false });

  // Validate authentication and party membership (auto-join via link if eligible)
  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace("/login");
      return;
    }

    if (!user || isPartyLoading) return;

    const isMember = Boolean(party && (party.members || []).some((m) => m.userId === user.id));

    if (party && isMember) {
      if (!myParticipant) {
        enterFocus().catch(() => {});
      }
      return;
    }

    const needsJoin =
      (party && !isMember) ||
      (!party && Boolean(error) && /member|invite|forbidden/i.test(error ?? ""));

    if (needsJoin && !autoJoinAttemptedRef.current) {
      autoJoinAttemptedRef.current = true;
      setIsJoining(true);
      void joinParty(partyId)
        .then(async (res) => {
          if (res.success) {
            await refresh();
          } else {
            setJoinFailed(true);
            router.replace("/social");
          }
        })
        .catch(() => {
          setJoinFailed(true);
          router.replace("/social");
        })
        .finally(() => {
          setIsJoining(false);
        });
      return;
    }

    if (party && !isMember && autoJoinAttemptedRef.current && !isJoining && joinFailed) {
      router.replace("/social");
    }
  }, [
    isAuthLoading,
    user,
    isPartyLoading,
    party,
    error,
    myParticipant,
    partyId,
    joinParty,
    refresh,
    enterFocus,
    isJoining,
    joinFailed,
    router,
  ]);

  // Loading state while verifying auth, auto-joining, or establishing party connection
  if (isAuthLoading || isJoining || (isPartyLoading && !party)) {
    return (
      <main data-testid="focus-room-loading-gate" className={`${styles.root} ${styles.gate}`}>
        <span className={styles.loaderBlocks} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <h2 className={`${styles.display} ${styles.gateTitle}`}>
          <SimpleSwap simple={<>Loading…</>}>Joining the room…</SimpleSwap>
        </h2>
        <p className={styles.eyebrow} data-simple-text="secondary">Syncing everyone&apos;s timers</p>
      </main>
    );
  }

  // Error state if party cannot be found or loaded
  if (error && !party) {
    return (
      <main className={`${styles.root} ${styles.gate}`}>
        <AlertCircle size={40} style={{ color: "var(--status-red)" }} />
        <h2 className={`${styles.display} ${styles.gateTitle}`}>Couldn&apos;t join the room</h2>
        <p className={styles.muted} style={{ maxWidth: 420, fontWeight: 600 }}>
          {error}
        </p>
        <button type="button" onClick={() => router.push("/social")} className={styles.btnGhost}>
          <ArrowLeft size={16} />
          <span>Back to Social</span>
        </button>
      </main>
    );
  }

  return (
    <main data-testid="dedicated-focus-room" className="h-[100dvh] w-full overflow-hidden bg-bg-void text-text-primary">
      <StudyRoomScreen />
    </main>
  );
}

export default function FocusPartyFocusPage({ params }: FocusPartyFocusPageProps) {
  const { id } = use(params);
  const partyId = parseInt(id, 10);

  if (isNaN(partyId)) {
    return (
      <div className={`${styles.root} ${styles.gate}`}>
        <p className={styles.eyebrow}>This Focus Room link isn&apos;t valid</p>
      </div>
    );
  }

  return (
    <FocusPartyProvider partyIdOverride={partyId}>
      <FocusPartyRoomGate partyId={partyId} />
    </FocusPartyProvider>
  );
}
