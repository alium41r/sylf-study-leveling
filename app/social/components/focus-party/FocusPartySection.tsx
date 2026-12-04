"use client";

// ============================================================================
// FocusPartySection — Focus Party on the Social page
// ============================================================================
// Chooses between the Party Hub (no party yet) and the party lobby, and owns
// the full invite dialog. Navigation into the focus room is explicit: the
// lobby's Drop In / Return to room actions open /focus-party/[id]/focus after
// their own transition, so this section never redirects on its own.
// ============================================================================

import React, { useState } from "react";
import { useFocusParty } from "./FocusPartyContext";
import { FocusPartyEmptyState } from "./FocusPartyEmptyState";
import { FocusPartyLobby, type LobbyFriend } from "./FocusPartyLobby";
import { FocusPartyInviteModal } from "./FocusPartyInviteModal";
import styles from "./FocusParty.module.css";
import { cx } from "./PartyVisuals";

interface FocusPartySectionProps {
  friends?: LobbyFriend[];
}

export function FocusPartySection({ friends = [] }: FocusPartySectionProps) {
  const { hasActiveParty, isLoading } = useFocusParty();
  const [showInviteModal, setShowInviteModal] = useState(false);

  if (isLoading) {
    return (
      <div data-testid="focus-party-loading" className={cx(styles.root, styles.gate)} style={{ minHeight: 420, borderRadius: 26 }}>
        <span className={styles.loaderBlocks} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <p className={styles.eyebrow}>Loading the lobby…</p>
      </div>
    );
  }

  return (
    <div data-testid="focus-party-section" className="w-full flex flex-col min-h-[400px]">
      {!hasActiveParty ? (
        <FocusPartyEmptyState />
      ) : (
        <FocusPartyLobby friends={friends} onOpenInvite={() => setShowInviteModal(true)} />
      )}

      {showInviteModal && (
        <FocusPartyInviteModal friends={friends} onClose={() => setShowInviteModal(false)} />
      )}
    </div>
  );
}
