"use client";

// ============================================================================
// FocusPartyEmptyState — the Party Hub (no party yet)
// ============================================================================
// You stand alone on the centre podium with two open seats beside you. The
// launch bar names and creates a party (with a name dice), incoming invites
// sit right below as cards you can accept in one click, and a three-step
// strip explains the loop: create, invite, drop in.
// ============================================================================

import React, { useState } from "react";
import { Check, Dices, Loader2, Mail, Plus, X, AlertCircle, Sparkles } from "lucide-react";
import { OwnCompanionPreview } from "@/app/components/companion/OwnCompanionPreview";
import { useAuth } from "@/app/components/AuthProvider";
import { useFocusParty } from "./FocusPartyContext";
import styles from "./FocusParty.module.css";
import { PartyStage, type StageMember } from "./PartyStage";
import { BlockBuddy, StageSky, cx } from "./PartyVisuals";
import { rollPartyName } from "./focus-party-utils";

function useSafeUser() {
  try {
    return useAuth()?.user ?? null;
  } catch {
    return null;
  }
}

export function FocusPartyEmptyState() {
  const user = useSafeUser();
  const { createParty, respondToInvite, pendingInvites, isActionLoading, error, clearError } = useFocusParty();

  const [partyName, setPartyName] = useState("");
  const [actingInviteId, setActingInviteId] = useState<number | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await createParty(partyName.trim() || undefined);
    setPartyName("");
  };

  const handleInviteAction = async (inviteId: number, action: "ACCEPTED" | "DECLINED") => {
    setActingInviteId(inviteId);
    try {
      await respondToInvite(inviteId, action);
    } finally {
      setActingInviteId(null);
    }
  };

  const self: StageMember = {
    userId: user?.id ?? 0,
    name: user?.name || user?.username || "You",
    username: user?.username || "you",
    hunterRank: user?.hunterRank,
    isSelf: true,
    isLeader: false,
    state: "LOBBY",
    liveSeconds: 0,
    character: user?.characterConfig ? (
      <OwnCompanionPreview config={user.characterConfig} size={156} label="Your companion" />
    ) : (
      <BlockBuddy name={user?.name || user?.username || "You"} size={156} />
    ),
  };

  return (
    <div className={styles.root} data-testid="focus-party-hub">
      <section className={cx(styles.stage, styles.stageSolo)} aria-label="Focus Party hub">
        <StageSky />
        <header className={styles.stageHeader}>
          <div className={styles.partyTitleBlock}>
            <span className={styles.eyebrow}>MULTIPLAYER STUDY SESSIONS</span>
            <h2 className={cx(styles.display, styles.partyTitle)}>Focus Party</h2>
            <p style={{ maxWidth: 420, fontSize: 15, fontWeight: 600, color: "var(--text-secondary)", lineHeight: 1.35 }}>
              Squad up with up to three friends. Everyone runs their own timer; the campfire grows on all of it.
            </p>
          </div>
          {pendingInvites.length > 0 && (
            <div className={styles.stageActions}>
              <span className={cx(styles.pill, styles.pillWarn)}>
                <Mail size={12} />
                <span>{pendingInvites.length} waiting</span>
              </span>
            </div>
          )}
        </header>

        {error && (
          <div className={styles.errorBanner} role="alert">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </span>
            <button type="button" onClick={clearError} className={styles.iconBtn} aria-label="Dismiss error">
              <X size={14} />
            </button>
          </div>
        )}

        <PartyStage seats={[null, self, null]} solo />
      </section>

      <form className={cx(styles.launchBar, styles.launchBarHub)} onSubmit={handleCreate}>
        <div className={styles.createForm}>
          <label className={styles.eyebrow} htmlFor="party-name-input">
            Name your party
          </label>
          <div className={styles.nameRow}>
            <input
              id="party-name-input"
              type="text"
              placeholder="Party name (e.g. Midnight Grind)"
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              maxLength={50}
              className={styles.targetInput}
              style={{ height: 46, fontSize: 16 }}
            />
            <button
              type="button"
              className={styles.btnGhost}
              style={{ minHeight: 46, padding: "0 14px" }}
              onClick={() => setPartyName(rollPartyName())}
              aria-label="Roll a random party name"
              title="Roll a random name"
            >
              <Dices size={18} />
            </button>
          </div>
          <span className={styles.muted} style={{ fontSize: 12, fontWeight: 600 }}>
            Leave it blank for a default name. You can invite friends right after.
          </span>
        </div>
        <div className={styles.playWrap}>
          <button type="submit" data-testid="create-party-btn" disabled={isActionLoading} className={styles.btnPlay}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
              {isActionLoading ? <Loader2 size={24} className="animate-spin" /> : <Plus size={26} strokeWidth={3} />}
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1 }}>
                <span>Create party</span>
                <span className={styles.playSub}>You lead · 4 seats</span>
              </span>
            </span>
          </button>
        </div>
      </form>

      <div className={styles.panels}>
        <section className={styles.panel} aria-label="Party invites">
          <div className={styles.panelHead}>
            <h3 className={cx(styles.display, styles.panelTitle)}>
              <Mail size={18} />
              {`Party Invitations (${pendingInvites.length})`}
            </h3>
          </div>
          {pendingInvites.length === 0 ? (
            <p className={styles.emptyNote}>No invites yet. When a friend invites you, it lands here.</p>
          ) : (
            pendingInvites.map((inv) => (
              <div key={inv.id} data-testid={`party-invite-${inv.id}`} className={styles.inviteCard}>
                <span className={styles.inviteBadge} aria-hidden="true">
                  {inv.senderAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={inv.senderAvatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    (inv.partyName || "P").charAt(0).toUpperCase()
                  )}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className={cx(styles.display, styles.inviteName)}>{inv.partyName}</span>
                  <span className={styles.inviteFrom}>
                    Invited by <b style={{ color: "var(--text-primary)" }}>{inv.senderName || `@${inv.senderUsername}`}</b>
                  </span>
                </span>
                <span className={styles.inviteActions}>
                  <button
                    type="button"
                    data-testid={`accept-invite-${inv.id}`}
                    onClick={() => handleInviteAction(inv.id, "ACCEPTED")}
                    disabled={actingInviteId === inv.id || isActionLoading}
                    className={styles.acceptBtn}
                  >
                    {actingInviteId === inv.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} strokeWidth={3} />}
                    Join
                  </button>
                  <button
                    type="button"
                    data-testid={`decline-invite-${inv.id}`}
                    onClick={() => handleInviteAction(inv.id, "DECLINED")}
                    disabled={actingInviteId === inv.id || isActionLoading}
                    className={styles.iconBtn}
                    style={{ width: 34, height: 34 }}
                    aria-label={`Decline invite to ${inv.partyName}`}
                    title="Decline"
                  >
                    <X size={15} />
                  </button>
                </span>
              </div>
            ))
          )}
        </section>

        <section className={styles.panel} aria-label="How Focus Party works">
          <div className={styles.panelHead}>
            <h3 className={cx(styles.display, styles.panelTitle)}>
              <Sparkles size={18} />
              How it plays
            </h3>
          </div>
          <div className={styles.steps}>
            <div className={styles.step}>
              <span className={styles.stepNum}>1</span>
              <div>
                <b>Create</b>
                <p>Name a party. You hold the crown.</p>
              </div>
            </div>
            <div className={styles.step}>
              <span className={styles.stepNum}>2</span>
              <div>
                <b>Squad up</b>
                <p>Invite up to three friends into the lobby.</p>
              </div>
            </div>
            <div className={styles.step}>
              <span className={styles.stepNum}>3</span>
              <div>
                <b>Drop in</b>
                <p>Pick a target and focus together. Leave whenever.</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
