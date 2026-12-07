"use client";

// ============================================================================
// FocusPartySection — the Focus Room on the Social page
// ============================================================================
// Renders the Focus Room entry (one Join button, who's inside) and owns the
// invite dialog. Join navigates to /focus-party/[id]/focus itself; this
// section never redirects on its own.
// ============================================================================

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { useFocusParty } from "./FocusPartyContext";
import { FocusRoomEntry } from "./FocusRoomEntry";
import { FocusPartyInviteModal } from "./FocusPartyInviteModal";
import type { FocusRoomFriend } from "./focus-room-hooks";
import styles from "./FocusRoom.module.css";

interface FocusPartySectionProps {
  friends?: FocusRoomFriend[];
}

export function FocusPartySection({ friends = [] }: FocusPartySectionProps) {
  const { isLoading } = useFocusParty();
  const [showInviteModal, setShowInviteModal] = useState(false);

  if (isLoading) {
    return (
      <div data-testid="focus-party-loading" className={styles.loading}>
        <Loader2 size={20} className="animate-spin" aria-hidden="true" />
        <span>Loading the room…</span>
      </div>
    );
  }

  return (
    <div data-testid="focus-party-section" className="w-full h-full flex flex-col min-h-0">
      <FocusRoomEntry onOpenInvite={() => setShowInviteModal(true)} />
      {showInviteModal && (
        <FocusPartyInviteModal friends={friends} onClose={() => setShowInviteModal(false)} />
      )}
    </div>
  );
}
