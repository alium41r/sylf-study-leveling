"use client";

// ============================================================================
// FocusPartyRoom — the in-session HUD
// ============================================================================
// A light HUD over the member's own focus background:
//   • Top bar — back to lobby; environment, Hide, immersive mode, Leave Focus.
//   • Side panel (left) — party name, studying count and campfire, the squad
//     with live timers, and your personal target.
//   • Stage — the timer dock from the Solo Focus layouts (Classic, Anime,
//     Landscape, Fantasy) via FocusPartyTimerLayoutRouter, sized and placed
//     as Solo Focus places it for the member's backdrop.
//   • Feed toasts — squadmates' drop-ins, pauses and campfire tiers.
// "Hide" fades everything but the timer after a few idle seconds.
// Arriving through the lobby's Drop In starts the member's timer once.
// Background preference stays personal and never syncs to the party.
// ============================================================================

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, LogOut, Loader2, AlertCircle, X, CheckCircle2, Compass, Flame, Target, EyeOff } from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { useFocusParty } from "./FocusPartyContext";
import {
  consumePartyAutostart,
  formatFocusTime,
  getCampfireProgress,
  readPartyTarget,
  type PartyFocusTarget,
} from "./focus-party-utils";
import type { MemberTimerView, FocusPartyMemberView } from "@/lib/focus-party-types";
import { useFocusBackground } from "@/app/focus/hooks/useFocusBackground";
import { FocusBackgroundRenderer } from "@/app/focus/components/FocusBackgroundRenderer";
import FocusBackgroundPicker from "@/app/focus/components/FocusBackgroundPicker";
import { FocusPartyMemberStage, FocusPartyStageParticipant } from "./FocusPartyMemberStage";
import { FocusPartyTimerLayoutRouter } from "./FocusPartyTimerLayoutRouter";
import styles from "./FocusParty.module.css";
import { FeedLine, cx } from "./PartyVisuals";
import { usePartyFeed } from "./usePartyFeed";
import { useSafeRouter, useSafeUserId } from "./FocusPartyLobby";
import { useIdleHide } from "./useIdleHide";

const TOAST_MS = 6000;

export function FocusPartyRoom() {
  const router = useSafeRouter();
  const currentUserId = useSafeUserId();

  const {
    party,
    session,
    timerViews,
    collectiveSeconds,
    myTimerState,
    myLiveSeconds,
    startTimer,
    pauseTimer,
    resumeTimer,
    leaveFocus,
    setViewMode,
    isActionLoading,
    error,
    clearError,
    isLoading,
    connectionState,
  } = useFocusParty();

  const focusBg = useFocusBackground();
  const [sessionEndingMessage, setSessionEndingMessage] = useState<string | null>(null);
  // Read after mount: the target is device-local, so the server cannot render it.
  const [target, setTarget] = useState<PartyFocusTarget>({ minutes: null, label: "" });
  useEffect(() => {
    queueMicrotask(() => setTarget(readPartyTarget(currentUserId)));
  }, [currentUserId]);
  const [toastFloor, setToastFloor] = useState(() => Date.now());
  const autostartTriedRef = useRef(false);
  const autoHide = useIdleHide();

  const feed = usePartyFeed(party, session, collectiveSeconds, currentUserId);

  // ─── Session ended while in the room → back to the lobby ────────────────
  useEffect(() => {
    if (!isLoading && party && !session && !sessionEndingMessage) {
      queueMicrotask(() => setSessionEndingMessage("Study session concluded. Returning to lobby..."));
      const t = setTimeout(() => {
        setViewMode("lobby");
        router?.push("/social?tab=party");
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [isLoading, party, session, sessionEndingMessage, router, setViewMode]);

  // ─── Drop-in handoff: start the timer once on arrival ───────────────────
  const partyId = party?.party?.id ?? null;
  useEffect(() => {
    if (autostartTriedRef.current || !partyId || !session || myTimerState !== "NOT_STARTED") return;
    autostartTriedRef.current = true;
    if (consumePartyAutostart(partyId)) void startTimer();
  }, [partyId, session, myTimerState, startTimer]);

  // ─── Expire feed toasts ─────────────────────────────────────────────────
  const newestAt = feed[0]?.at ?? 0;
  useEffect(() => {
    if (!newestAt) return;
    const t = setTimeout(() => setToastFloor(Date.now()), TOAST_MS);
    return () => clearTimeout(t);
  }, [newestAt]);

  if (!party || !session) {
    if (sessionEndingMessage) {
      return (
        <div className={cx(styles.root, styles.gate)}>
          <CheckCircle2 size={40} style={{ color: "var(--status-green)" }} />
          <h3 className={cx(styles.display, styles.gateTitle)}>Session Ended</h3>
          <p className={styles.muted} style={{ fontWeight: 600 }}>
            {sessionEndingMessage}
          </p>
        </div>
      );
    }
    return (
      <div data-testid="focus-room-loading" className={cx(styles.root, styles.gate)}>
        <span className={styles.loaderBlocks} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <p className={styles.eyebrow}>Connecting to the focus room…</p>
      </div>
    );
  }

  const memberMap = new Map<number, FocusPartyMemberView>((party.members || []).map((m) => [m.userId, m]));
  const activeParticipants = (session.members || []).filter((p: MemberTimerView) => p.timerState !== "LEFT");

  const handleTimerAction = async () => {
    if (myTimerState === "NOT_STARTED") await startTimer();
    else if (myTimerState === "FOCUSING") await pauseTimer();
    else if (myTimerState === "PAUSED") await resumeTimer();
  };

  const handleBackToLobby = () => {
    setViewMode("lobby");
    router?.push("/social?tab=party");
  };

  const handleConfirmLeaveFocus = async () => {
    const res = await leaveFocus();
    if (res?.success) {
      setViewMode("lobby");
      router?.push("/social?tab=party");
    }
  };

  const participants: FocusPartyStageParticipant[] = activeParticipants.map((p) => {
    const profile = memberMap.get(p.userId);
    return {
      userId: p.userId,
      name: profile?.name || profile?.username || `Scholar #${p.userId}`,
      username: profile?.username || `user_${p.userId}`,
      hunterRank: profile?.hunterRank,
      characterConfig: profile?.characterConfig,
      companion: profile?.companion,
      avatarUrl: profile?.avatarUrl,
      timerState: timerViews[p.userId]?.timerState ?? p.timerState,
      liveSeconds: timerViews[p.userId]?.liveSeconds ?? p.accumulatedSeconds ?? 0,
      isCurrentUser: p.userId === currentUserId,
    };
  });

  const campfire = getCampfireProgress(collectiveSeconds);
  const activeEnvName = focusBg.isClassic ? "Classic Sylf" : focusBg.activeBackground?.name || "Environment";
  const targetSeconds = target.minutes ? target.minutes * 60 : 0;
  const targetPct = targetSeconds ? Math.min(100, Math.round((myLiveSeconds / targetSeconds) * 100)) : 0;
  const targetDone = targetSeconds > 0 && myLiveSeconds >= targetSeconds;
  const toasts = feed.filter((item) => !item.isSelf && item.at > toastFloor - TOAST_MS).slice(0, 3);
  const bannerError = error || focusBg.loadError || focusBg.syncError;

  return (
    <div className={cx(styles.root, styles.room, autoHide.hidden && styles.hudHidden)} data-hud-hidden={autoHide.hidden || undefined}>
      <FocusBackgroundRenderer
        activeBackground={focusBg.activeBackground}
        isClassic={focusBg.isClassic}
        phase={myTimerState === "PAUSED" ? "short-break" : "focus"}
        layoutKey={focusBg.layoutKey}
        onImageError={focusBg.onImageDeliveryError}
      />

      <header className={cx(styles.hudTop, styles.hudFade)}>
        <div className={styles.hudLeft}>
          <button
            type="button"
            data-testid="back-to-lobby-btn"
            aria-label="Back to Lobby"
            onClick={handleBackToLobby}
            className={styles.btnGhost}
            title="Back to the lobby. Your timer keeps running."
          >
            <ArrowLeft size={16} />
            <span className="hidden sm:inline">Lobby</span>
          </button>
        </div>

        <div className={styles.hudRight}>
          <button
            type="button"
            data-testid="env-selector-btn"
            aria-label={`Change study environment, current: ${activeEnvName}`}
            onClick={focusBg.openPicker}
            className={styles.btnGhost}
            title="Change study environment"
          >
            <Compass size={16} />
            <span className="hidden lg:inline">{activeEnvName}</span>
          </button>
          <button
            type="button"
            data-testid="auto-hide-btn"
            aria-pressed={autoHide.enabled}
            onClick={() => autoHide.setEnabled(!autoHide.enabled)}
            className={cx(styles.btnGhost, autoHide.enabled && styles.btnGhostOn)}
            title={autoHide.enabled ? "Auto-hide is on" : "Hide controls when idle"}
          >
            <EyeOff size={16} />
            <span className="hidden sm:inline">Hide</span>
          </button>
          <ImmersiveModeButton variant="focus-party" />
          <button
            type="button"
            data-testid="leave-focus-room-btn"
            aria-label="Leave Focus"
            onClick={handleConfirmLeaveFocus}
            disabled={isActionLoading}
            className={cx(styles.btnGhost, styles.btnDanger)}
            title="Bank your study time and leave the session"
          >
            {isActionLoading ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
            <span className="hidden sm:inline">Leave Focus</span>
          </button>
        </div>
      </header>

      {bannerError && (
        <div className={cx(styles.roomError, styles.hudFade)}>
          <div className={styles.errorBanner} role="alert" style={{ margin: 0 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertCircle size={16} />
              <span>{bannerError}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                clearError();
                focusBg.clearLoadError();
                focusBg.clearSyncError();
              }}
              className={styles.iconBtn}
              aria-label="Dismiss error"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <div className={styles.roomBody} data-testid="focus-party-room-body">
        <aside className={cx(styles.roomSide, styles.hudFade)} aria-label="Party">
          <div className={styles.sideHead}>
            <h1 className={cx(styles.display, styles.hudPartyName)}>{party.party.name}</h1>
            <span className="sr-only">ACTIVE FOCUS ROOM</span>
            <div className={styles.hudStats}>
              <span className={cx(styles.pill, connectionState === "connected" && styles.pillLive)}>
                {connectionState === "connected" && <span className={cx(styles.dot, styles.dotPulse)} />}
                <span>{`${activeParticipants.length} STUDYING`}</span>
              </span>
              <span className={styles.pill} title="Collective focus this session">
                <Flame size={12} style={{ color: "var(--status-gold)" }} />
                <span>{collectiveSeconds > 0 ? campfire.tier.label : "Campfire"}</span>
                <span data-testid="collective-focus-timer" className={styles.hudCollective}>
                  {formatFocusTime(collectiveSeconds)}
                </span>
              </span>
            </div>
          </div>

          <FocusPartyMemberStage participants={participants} maxCapacity={4} />

          {(target.minutes || target.label) && (
            <div className={styles.targetCard} data-testid="party-target-card">
              <div className={styles.targetCardRow}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Target size={14} />
                  {targetDone ? <span className={styles.targetDone}>Target cleared</span> : "Target"}
                </span>
                {target.minutes ? (
                  <span style={{ fontFamily: "var(--font-geist-mono), monospace", letterSpacing: 0 }}>
                    {Math.floor(myLiveSeconds / 60)}/{target.minutes} min
                  </span>
                ) : null}
              </div>
              {target.label && <div className={cx(styles.targetCardRow, styles.targetCardLabel)}>{target.label}</div>}
              {target.minutes ? (
                <div className={styles.targetBar} aria-hidden="true">
                  <div className={styles.targetBarFill} style={{ width: `${targetPct}%` }} />
                </div>
              ) : null}
            </div>
          )}
        </aside>

        <div className={styles.roomStage}>
          <FocusPartyTimerLayoutRouter
            myTimerState={myTimerState}
            myLiveSeconds={myLiveSeconds}
            isActionLoading={isActionLoading}
            onAction={handleTimerAction}
            layoutKey={focusBg.layoutKey}
            background={
              focusBg.activeSource === "custom"
                ? (focusBg.activeCustomBackground as never)
                : focusBg.activeBackground
            }
          />
        </div>

        <div className={cx(styles.toasts, styles.hudFade)} aria-live="polite">
          {toasts.map((item) => (
            <div key={item.id} className={styles.toast}>
              <span>
                <FeedLine item={item} />
              </span>
            </div>
          ))}
        </div>
      </div>

      <FocusBackgroundPicker
        isOpen={focusBg.isPickerOpen}
        onClose={focusBg.closePicker}
        catalog={focusBg.catalog}
        activeCategory={focusBg.activeCategory}
        activeBackground={focusBg.activeBackground}
        isClassic={focusBg.isClassic}
        isPreloadingImage={focusBg.isPreloadingImage}
        loadError={focusBg.loadError || focusBg.syncError}
        onSelectBackground={focusBg.selectBackground}
        userCustomBackgrounds={focusBg.customBackgrounds}
        activeSource={focusBg.activeSource}
        activeCustomBackground={focusBg.activeCustomBackground}
        onSelectCustomBackground={focusBg.selectCustomBackground}
      />
    </div>
  );
}
