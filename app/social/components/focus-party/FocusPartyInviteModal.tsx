"use client";

// ============================================================================
// FocusPartyInviteModal — invite friends into the party
// ============================================================================
// Searchable friend roster with each friend's companion, live status and a
// one-tap Invite. Studying and online friends rise to the top. Shows seats
// left and refuses invites once the party is full.
// ============================================================================

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Loader2, Search, UserPlus, X } from "lucide-react";
import { motion } from "framer-motion";
import { backdropVariants, modalDialogVariants } from "@/lib/motion";
import { useFocusParty } from "./FocusPartyContext";
import type { LobbyFriend } from "./FocusPartyLobby";
import styles from "./FocusParty.module.css";
import { PartyCharacter, cx } from "./PartyVisuals";

interface FocusPartyInviteModalProps {
  friends: LobbyFriend[];
  onClose: () => void;
}

const MAX_CAPACITY = 4;

export function FocusPartyInviteModal({ friends, onClose }: FocusPartyInviteModalProps) {
  const { party, inviteFriend, isActionLoading, error, clearError } = useFocusParty();

  const [query, setQuery] = useState("");
  const [invitedIds, setInvitedIds] = useState<Set<number>>(new Set());
  const [invitingId, setInvitingId] = useState<number | null>(null);

  const members = useMemo(() => party?.members ?? [], [party]);
  const memberIds = useMemo(() => new Set(members.map((m) => m.userId)), [members]);
  const isPartyFull = members.length >= MAX_CAPACITY;
  const seatsLeft = Math.max(0, MAX_CAPACITY - members.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const filteredFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? friends.filter((f) => f.username.toLowerCase().includes(q) || (f.name && f.name.toLowerCase().includes(q)))
      : friends;
    return [...list].sort(
      (a, b) =>
        Number(Boolean(b.isStudying)) - Number(Boolean(a.isStudying)) ||
        Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline))
    );
  }, [friends, query]);

  const handleSendInvite = async (friendId: number) => {
    if (isPartyFull || memberIds.has(friendId) || invitedIds.has(friendId)) return;
    setInvitingId(friendId);
    try {
      const res = await inviteFriend(friendId);
      if (res.success) setInvitedIds((prev) => new Set(prev).add(friendId));
    } finally {
      setInvitingId(null);
    }
  };

  return (
    <div className={cx(styles.root, styles.modalLayer)}>
      <motion.div
        className={styles.modalBackdrop}
        variants={backdropVariants}
        initial="closed"
        animate="open"
        exit="closed"
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="party-invite-title"
        className={styles.modal}
        variants={modalDialogVariants}
        initial="closed"
        animate="open"
        exit="closed"
      >
        <div className={styles.modalBanner}>
          <span className={styles.eyebrow}>{party?.party?.name ?? "Focus Party"}</span>
          <h2 id="party-invite-title" className={cx(styles.display, styles.modalTitle)}>
            Squad up
          </h2>
          <span className={styles.pill} style={{ marginTop: 8 }}>
            <span className={styles.pips} aria-hidden="true">
              {Array.from({ length: MAX_CAPACITY }).map((_, i) => (
                <span key={i} className={cx(styles.pip, i < members.length && styles.pipFilled)} />
              ))}
            </span>
            <span>{seatsLeft === 1 ? "1 seat left" : `${seatsLeft} seats left`}</span>
          </span>
          <button type="button" onClick={onClose} className={cx(styles.iconBtn, styles.modalClose)} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {isPartyFull && (
          <div className={cx(styles.notice, styles.noticeWarn)}>
            <AlertCircle size={16} />
            <span>This Focus Party is at maximum capacity (4/4 members).</span>
          </div>
        )}

        {error && (
          <div className={cx(styles.notice, styles.noticeError)} role="alert">
            <span>{error}</span>
            <button type="button" onClick={clearError} className={styles.iconBtn} aria-label="Dismiss error">
              <X size={14} />
            </button>
          </div>
        )}

        <div className={styles.searchWrap}>
          <Search size={15} />
          <input
            type="text"
            placeholder="Search friends…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={styles.targetInput}
            aria-label="Search friends"
            autoFocus
          />
        </div>

        <ul className={styles.modalList}>
          {filteredFriends.length === 0 ? (
            <li className={styles.emptyNote}>
              {friends.length === 0
                ? "You have no friends added yet. Add friends on the Social page first."
                : "No matching friends found."}
            </li>
          ) : (
            filteredFriends.map((friend) => {
              const inParty = memberIds.has(friend.id);
              const invited = invitedIds.has(friend.id);
              const busy = invitingId === friend.id || isActionLoading;
              return (
                <li key={friend.id} data-testid={`invite-friend-row-${friend.id}`} className={styles.friendRow}>
                  <span className={styles.friendAvatar}>
                    <PartyCharacter companion={friend.companion} name={friend.name || friend.username} size={38} label={`${friend.username} companion`} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span className={styles.friendName}>{friend.name || friend.username}</span>
                    <span
                      className={cx(
                        styles.friendStatus,
                        friend.isStudying ? styles.statusFocus : friend.isOnline ? styles.statusOnline : undefined
                      )}
                    >
                      @{friend.username}
                      {friend.level ? ` · Lv ${friend.level}` : ""}
                      {friend.isStudying ? " · Studying" : friend.isOnline ? " · Online" : ""}
                    </span>
                  </span>
                  {inParty ? (
                    <span className={cx(styles.smallTag, styles.tagFocus)}>In Party</span>
                  ) : invited ? (
                    <span className={styles.smallTag}>
                      <Check size={12} />
                      <span>Invited</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid={`send-invite-btn-${friend.id}`}
                      onClick={() => handleSendInvite(friend.id)}
                      disabled={busy || isPartyFull}
                      className={styles.smallBtn}
                    >
                      {busy ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
                      Invite
                    </button>
                  )}
                </li>
              );
            })
          )}
        </ul>

        <div className={styles.modalFoot}>
          <span className={styles.muted} style={{ fontSize: 12, fontWeight: 600 }}>
            Invites go to friends only.
          </span>
          <button type="button" onClick={onClose} className={styles.btnGhost}>
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}
