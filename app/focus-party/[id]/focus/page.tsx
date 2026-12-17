"use client";

// ============================================================================
// Dedicated Focus Room Page — Isolated Study Experience (Phase 4B)
// ============================================================================
// Fully isolated page rendered at /focus-party/[id]/focus: no social chrome or
// sidebar, just the room HUD over the member's own focus background. Timers
// are derived from epoch snapshots by the party context.
// ============================================================================

import React, { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import {
  FocusPartyProvider,
  useFocusParty,
} from "@/app/social/components/focus-party/FocusPartyContext";
import { FocusPartyRoom } from "@/app/social/components/focus-party/FocusPartyRoom";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { SimpleSwap } from "@/app/components/super-simple";
import styles from "@/app/social/components/focus-party/FocusParty.module.css";

interface FocusPartyFocusPageProps {
  params: Promise<{ id: string }>;
}

function FocusPartyRoomGate() {
  const router = useRouter();

  const { user, isLoading: isAuthLoading } = useAuth();
  const {
    party,
    isLoading: isPartyLoading,
    error,
    enterFocus,
    myParticipant,
  } = useFocusParty({ subscribeClock: false });

  // Validate authentication and party membership
  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace("/login");
      return;
    }

    if (!isPartyLoading && party && user) {
      const isMember = (party.members || []).some((m) => m.userId === user.id);
      if (!isMember) {
        // Not a member of this room, send them back to Social
        router.replace("/social?tab=party");
        return;
      }

      // If user is a member of the party and party has an active session,
      // but current user hasn't entered focus yet, enter them automatically.
      if (!myParticipant) {
        enterFocus().catch(() => {});
      }
    }
  }, [isAuthLoading, user, isPartyLoading, party, myParticipant, enterFocus, router]);

  // Loading state while verifying auth or establishing party connection
  if (isAuthLoading || (isPartyLoading && !party)) {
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
        <button type="button" onClick={() => router.push("/social?tab=party")} className={styles.btnGhost}>
          <ArrowLeft size={16} />
          <span>Back to Social</span>
        </button>
      </main>
    );
  }

  return (
    <main
      data-testid="dedicated-focus-room"
      className="min-h-[100dvh] w-full bg-bg-void text-text-primary flex flex-col overflow-x-hidden pb-[calc(var(--mobile-bottom-nav-height,0px)+env(safe-area-inset-bottom,0px))] md:pb-0"
    >
      <FocusPartyRoom />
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
      <FocusPartyRoomGate />
    </FocusPartyProvider>
  );
}
