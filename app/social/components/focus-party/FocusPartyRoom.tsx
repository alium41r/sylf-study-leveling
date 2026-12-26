"use client";

// ============================================================================
// FocusPartyRoom — the in-session HUD
// ============================================================================
// A light HUD over the member's own focus background:
//   • Top bar — back to Social (you stay in the room); environment, Hide,
//     immersive mode, Leave.
//   • Side panel (left) — room name, studying count and campfire, and the
//     people in the room with their live timers.
//   • Stage — the timer dock from the Solo Focus layouts (Classic, Anime,
//     Landscape, Fantasy) via FocusPartyTimerLayoutRouter, styled, placed and
//     sized by the member's Focus Room layout (System Hub → Backdrops; bottom
//     centre by default), over the room's own backdrop or the Focus timer's.
//   • Feed toasts — squadmates' drop-ins, pauses and campfire tiers.
// "Hide" fades everything but the timer after a few idle seconds.
// Arriving through Join on the Social page starts the member's timer once.
// Background preference stays personal and never syncs to the party.
// ============================================================================

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, LogOut, Loader2, AlertCircle, X, CheckCircle2, Compass, Flame, EyeOff } from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { SimpleSwap } from "@/app/components/super-simple";
import { useFocusParty } from "./FocusPartyContext";
import {
  consumePartyAutostart,
  formatFocusTime,
  getCampfireProgress,
} from "./focus-party-utils";
import type { MemberTimerView, FocusPartyMemberView } from "@/lib/focus-party-types";
import { useFocusBackground } from "@/app/focus/hooks/useFocusBackground";
import { FocusBackgroundRenderer } from "@/app/focus/components/FocusBackgroundRenderer";
import FocusBackgroundPicker from "@/app/focus/components/FocusBackgroundPicker";
import { FocusPartyMemberStage, FocusPartyStageParticipant } from "./FocusPartyMemberStage";
import { FocusPartyTimerLayoutRouter } from "./FocusPartyTimerLayoutRouter";
import {
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  getRoomBackdropForViewport,
  resolveTimerPlacement,
  withFreePosition,
  type TimerDragPoint,
  type TimerDragSlot,
} from "@/lib/focus-timer-customization";
import { detectBackdropViewport } from "@/lib/focus-background-types";
import styles from "./FocusParty.module.css";
import { FeedLine, cx } from "./PartyVisuals";
import { usePartyFeed } from "./usePartyFeed";
import { useSafeRouter, useSafeUserId } from "./focus-room-hooks";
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
  const [toastFloor, setToastFloor] = useState(() => Date.now());
  const autostartTriedRef = useRef(false);
  const autoHide = useIdleHide();

  const feed = usePartyFeed(party, session, collectiveSeconds, currentUserId);

  // ─── Session ended while in the room → back to Social ───────────────────
  useEffect(() => {
    if (!isLoading && party && !session && !sessionEndingMessage) {
      queueMicrotask(() => setSessionEndingMessage("The session ended. Taking you back to Social…"));
      const t = setTimeout(() => {
        setViewMode("lobby");
        router?.push("/social?tab=party");
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [isLoading, party, session, sessionEndingMessage, router, setViewMode]);

  // ─── Join handoff: start the timer once on arrival ──────────────────────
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
          <h3 className={cx(styles.display, styles.gateTitle)}>Session ended</h3>
          <p className={styles.muted} style={{ fontWeight: 600 }} data-simple-text="secondary">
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
        <p className={styles.eyebrow}>
          <SimpleSwap simple={<>Loading…</>}>Connecting to the focus room…</SimpleSwap>
        </p>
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

  const handleBackToSocial = () => {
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

  // The member's Focus Room layout (System Hub → Backdrops): its own backdrop
  // when chosen and compatible with the current viewport, otherwise the Focus timer's.
  const customization = focusBg.timerCustomization ?? DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  const roomSettings = customization.room;
  const currentViewport = focusBg.currentViewport ?? detectBackdropViewport();
  const roomBackdropKey = getRoomBackdropForViewport(roomSettings, currentViewport);
  const rawOwnBackdrop =
    roomBackdropKey !== "same" ? focusBg.resolveBackdrop?.(roomBackdropKey) ?? null : null;
  const ownBackdrop =
    rawOwnBackdrop &&
    (rawOwnBackdrop.viewport === "any" || rawOwnBackdrop.viewport === currentViewport)
      ? rawOwnBackdrop
      : null;
  const dragSlot: TimerDragSlot = `party-room:${currentViewport}`;
  const partyDragConfig = {
    surface: "party-room" as const,
    viewport: currentViewport,
    savedPosition: customization.freePositions?.[dragSlot] ?? null,
    onSavePosition: (point: TimerDragPoint | null) => {
      focusBg.updateTimerCustomization?.((current) => withFreePosition(current, dragSlot, point));
    },
  };
  const roomBackground = ownBackdrop
    ? ownBackdrop.background
    : focusBg.activeSource === "custom"
    ? ((focusBg.activeCustomBackground as never) ?? focusBg.activeBackground)
    : focusBg.activeBackground;
  const roomIsClassic = ownBackdrop ? ownBackdrop.isClassic : focusBg.isClassic;
  const roomPlacement = resolveTimerPlacement(roomSettings, {
    layoutKey: ownBackdrop ? ownBackdrop.layoutKey : focusBg.layoutKey,
    position: roomBackground?.timerPosition,
    focalX: roomBackground?.focalX,
  });
  const activeEnvName = roomIsClassic ? "Classic Sylf" : roomBackground?.name || "Environment";
  const toasts = feed.filter((item) => !item.isSelf && item.at > toastFloor - TOAST_MS).slice(0, 3);
  const bannerError = error || focusBg.loadError || focusBg.syncError;

  return (
    <div
      className={cx(styles.root, styles.room, autoHide.hidden && styles.hudHidden)}
      data-focus-party-room="true"
      data-hud-hidden={autoHide.hidden || undefined}
    >
      <FocusBackgroundRenderer
        activeBackground={ownBackdrop ? ownBackdrop.background : focusBg.activeBackground}
        isClassic={roomIsClassic}
        phase={myTimerState === "PAUSED" ? "short-break" : "focus"}
        layoutKey={roomPlacement.layoutKey}
        onImageError={focusBg.onImageDeliveryError}
        dim={roomPlacement.dim}
        blur={roomPlacement.blur}
        timerAlign={roomPlacement.align}
      />

      <header className={cx(styles.hudTop, styles.hudFade)} data-timer-obstacle="party-hud-top">
        <div className={styles.hudLeft} data-simple-hide>
          <button
            type="button"
            data-testid="back-to-lobby-btn"
            aria-label="Back to Social"
            onClick={handleBackToSocial}
            className={styles.btnGhost}
            title="Back to Social. You stay in the room and your timer keeps running."
          >
            <ArrowLeft size={16} />
            <span className="hidden sm:inline">Social</span>
          </button>
        </div>

        <div className={styles.hudRight}>
          <button
            type="button"
            data-simple-hide
            data-testid="env-selector-btn"
            aria-label={`Change study environment, current: ${activeEnvName}`}
            onClick={
              ownBackdrop
                ? () => router?.push("/settings/focus-backgrounds#timer-layout-room")
                : focusBg.openPicker
            }
            className={styles.btnGhost}
            title={
              ownBackdrop
                ? "This room has its own backdrop. Change it in System Hub → Backdrops."
                : "Change study environment"
            }
          >
            <Compass size={16} />
            <span className="hidden lg:inline">{activeEnvName}</span>
          </button>
          <button
            type="button"
            data-simple-hide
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
            aria-label="Leave the room"
            onClick={handleConfirmLeaveFocus}
            disabled={isActionLoading}
            className={cx(styles.btnGhost, styles.btnDanger)}
            title="Bank your study time and leave the room"
          >
            {isActionLoading ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {bannerError && (
        <div className={cx(styles.roomError, styles.hudFade)} data-timer-obstacle="party-error">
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
        <aside className={cx(styles.roomSide, styles.hudFade)} aria-label="People in the room" data-timer-obstacle="party-side">
          <div className={styles.sideHead}>
            <h1 className={cx(styles.display, styles.hudPartyName)}>{party.party.name}</h1>
            <span className="sr-only">ACTIVE FOCUS ROOM</span>
            <div className={styles.hudStats} data-simple-hide>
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

          <FocusPartyMemberStage participants={participants} />

        </aside>

        <div className={styles.roomStage} data-timer-align={roomPlacement.align}>
          <FocusPartyTimerLayoutRouter
            myTimerState={myTimerState}
            myLiveSeconds={myLiveSeconds}
            isActionLoading={isActionLoading}
            onAction={handleTimerAction}
            layoutKey={roomPlacement.layoutKey}
            background={roomBackground}
            placement={roomPlacement}
            drag={partyDragConfig}
          />
        </div>

        <div className={cx(styles.toasts, styles.hudFade)} aria-live="polite" data-simple-hide>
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
        currentViewport={currentViewport}
      />
    </div>
  );
}
