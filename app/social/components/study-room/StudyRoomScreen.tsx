"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, MessageCircle, PanelRight, MessageSquareText, UserPlus, X } from "lucide-react";
import { createPortal } from "react-dom";
import FocusScreen from "@/app/focus/components/FocusScreen";
import { FocusBackgroundRenderer } from "@/app/focus/components/FocusBackgroundRenderer";
import { FocusRoomShellContext, type FocusRoomShellValue } from "@/app/focus/components/FocusSessionBar";
import { useFocusBackground } from "@/app/focus/hooks/useFocusBackground";
import {
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  getRoomBackdropForViewport,
  resolveTimerPlacement,
} from "@/lib/focus-timer-customization";
import { detectBackdropViewport } from "@/lib/focus-background-types";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { backdropVariants, bottomSheetVariants } from "@/lib/motion";
import { useFocusParty } from "../focus-party/FocusPartyContext";
import { FocusPartyInviteModal } from "../focus-party/FocusPartyInviteModal";
import { useFocusPartyTimerBridge } from "../focus-party/useFocusPartyTimerBridge";
import { useLeaveRoomOnEnd } from "./useLeaveRoomOnEnd";
import { roomOriginHref } from "./roomOrigin";
import { useSafeUser, type FocusRoomFriend } from "../focus-party/focus-room-hooks";
import { RoomMenuButton, StudyRoomOverlay } from "./StudyRoomOverlay";
import { StudyRoomChat } from "./StudyRoomChat";
import { StudyRoomMessagesProvider } from "./StudyRoomMessagesContext";
import { ConnectedStudyRoomPeopleGrid } from "./StudyRoomPeopleGrid";
import { sessionTimerViews } from "./rankRoomMembers";
import { useRoomPager } from "./useRoomPager";
import styles from "./StudyRoomScreen.module.css";

const CHAT_STYLE_STORAGE_KEY = "sylf:study-room-chat-style";
const HEARTBEAT_INTERVAL_MS = 45_000;

type RoomChatStyle = "panel" | "overlay";

function loadRoomChatStyle(): RoomChatStyle {
  if (typeof window === "undefined") return "panel";
  try {
    const saved = window.localStorage.getItem(CHAT_STYLE_STORAGE_KEY);
    return saved === "overlay" ? "overlay" : "panel";
  } catch {
    return "panel";
  }
}

function saveRoomChatStyle(style: RoomChatStyle): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAT_STYLE_STORAGE_KEY, style);
  } catch {
    /* ignore storage errors */
  }
}

function formatTogether(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function useIsWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1100px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide;
}

/** Sends a presence heartbeat every 45s and leaves the room via beacon on tab close / pagehide. */
function useRoomPresenceLifecycle(partyId: number | null) {
  useEffect(() => {
    if (!partyId) return;

    const sendHeartbeat = () => {
      if (typeof fetch !== "function") return;
      void fetch(`/api/focus-party/${partyId}/heartbeat`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
    };

    sendHeartbeat();
    const id = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

    const onPageHide = (event: PageTransitionEvent) => {
      if (event.persisted) return;
      const url = `/api/focus-party/${partyId}/leave`;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          navigator.sendBeacon(url);
          return;
        }
      } catch {
        /* fallback to keepalive fetch */
      }
      try {
        void fetch(url, { method: "POST", keepalive: true, credentials: "include" });
      } catch {
        /* best-effort on unload */
      }
    };

    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [partyId]);
}

function PeoplePage({
  active,
  onBack,
  scenic,
}: {
  active: boolean;
  onBack: () => void;
  scenic: boolean;
}) {
  const { party, session } = useFocusParty({ subscribeClock: false });
  const user = useSafeUser();
  const { openProfile } = useProfileModal();
  const reduceMotion = useReducedMotion();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [chatStyle, setChatStyle] = useState<RoomChatStyle>(() => loadRoomChatStyle());
  const [overlayCollapsed, setOverlayCollapsed] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<FocusRoomFriend[]>([]);
  const wide = useIsWide();

  const members = useMemo(() => party?.members ?? [], [party]);
  const timerViews = useMemo(() => sessionTimerViews(session), [session]);
  const studyingCount = useMemo(
    () => Object.values(timerViews).filter((v) => v.timerState === "FOCUSING").length,
    [timerViews]
  );
  const togetherSeconds = session?.collectiveSeconds ?? 0;
  const isPrivate = (party?.party.kind ?? "PRIVATE") === "PRIVATE";

  const chatUser = user
    ? { id: user.id, username: user.username, name: user.name ?? null, avatarUrl: user.avatarUrl ?? null }
    : null;

  const toggleChatStyle = useCallback(() => {
    setChatStyle((prev) => {
      const next: RoomChatStyle = prev === "panel" ? "overlay" : "panel";
      saveRoomChatStyle(next);
      return next;
    });
  }, []);

  const openInviteModal = useCallback(async () => {
    setInviteOpen(true);
    try {
      const data = await fetchCachedJSON<
        Array<{
          id: number;
          name: string | null;
          username: string;
          hunterRank?: string | null;
          level?: number | null;
          avatarUrl?: string | null;
          isOnline?: boolean;
          isStudying?: boolean;
        }>
      >("/api/friends", {}, { ttlMs: 10_000, staleMs: 120_000, storageKey: "study-room:friends" });
      setFriends(
        (Array.isArray(data) ? data : []).map((f) => ({
          id: f.id,
          name: f.name,
          username: f.username,
          hunterRank: f.hunterRank ?? undefined,
          level: f.level ?? undefined,
          avatarUrl: f.avatarUrl,
          isOnline: f.isOnline,
          isStudying: f.isStudying,
        }))
      );
    } catch {
      setFriends([]);
    }
  }, []);

  const modeToggleBtn = (
    <button
      type="button"
      className={styles.chatModeBtn}
      onClick={toggleChatStyle}
      aria-label={chatStyle === "panel" ? "Switch chat to floating overlay" : "Switch chat to docked panel"}
      title={chatStyle === "panel" ? "Float chat over background" : "Dock chat on side"}
      data-testid="room-chat-style-toggle"
    >
      {chatStyle === "panel" ? (
        <MessageSquareText size={16} aria-hidden="true" />
      ) : (
        <PanelRight size={16} aria-hidden="true" />
      )}
    </button>
  );

  return (
    <div className={styles.people} data-scenic={scenic ? "true" : undefined}>
      <header className={styles.peopleBar} data-no-pager-swipe>
        <button type="button" className={styles.backBtn} onClick={onBack} aria-label="Back to timer">
          <ChevronLeft size={18} aria-hidden="true" />
          <span>Timer</span>
        </button>
        <div className={styles.peopleIdentity}>
          <h1 className={styles.peopleTitle}>{party?.party.name ?? "Room"}</h1>
          <span className={styles.peopleMeta}>
            <span className={styles.peopleMetaDot} aria-hidden="true" />
            {studyingCount} studying · {formatTogether(togetherSeconds)} together
          </span>
        </div>
        <RoomMenuButton />
      </header>

      <div className={styles.peopleBody}>
        <div className={styles.gridWrap}>
          <ConnectedStudyRoomPeopleGrid
            currentUserId={user?.id ?? null}
            onOpenProfile={(username) => openProfile(username)}
            hideHeader
            scenic={scenic}
            emptyAction={
              isPrivate ? (
                <button type="button" className={styles.emptyAction} onClick={() => void openInviteModal()}>
                  <UserPlus size={16} aria-hidden="true" /> Invite friends
                </button>
              ) : undefined
            }
          />
        </div>

        {/* Option A: Visible docked glass/Aloft side panel on desktop */}
        {chatUser && party && wide && chatStyle === "panel" ? (
          <aside className={styles.chatColumn} aria-label="Room chat" data-testid="room-chat-panel">
            <StudyRoomChat
              partyId={party.party.id}
              members={members}
              currentUser={chatUser}
              variant="panel"
              scenic={scenic}
              panelTitle="Room chat"
              emptyMessage="Say hi to the room..."
              headerAction={modeToggleBtn}
            />
          </aside>
        ) : null}
      </div>

      {/* Option B: Invisible/overlay chat floating bottom-left over the user's background */}
      {chatUser && party && chatStyle === "overlay" ? (
        <div className={styles.peopleOverlayChat} data-testid="room-chat-overlay">
          <StudyRoomChat
            partyId={party.party.id}
            members={members}
            currentUser={chatUser}
            variant="overlay"
            scenic={scenic}
            emptyMessage="Say hi to the room..."
            collapsed={overlayCollapsed}
            onCollapsedChange={setOverlayCollapsed}
            headerAction={modeToggleBtn}
          />
        </div>
      ) : null}

      {/* Mobile Option A: Bottom sheet trigger & sheet */}
      {chatUser && party && !wide && chatStyle === "panel" ? (
        <>
          <button
            type="button"
            className={styles.chatFab}
            onClick={() => setSheetOpen(true)}
            aria-label="Open room chat"
            data-no-pager-swipe
          >
            <MessageCircle size={20} aria-hidden="true" />
          </button>
          <AnimatePresence>
            {sheetOpen && active ? (
              <div className={styles.sheetLayer} data-no-pager-swipe>
                <motion.div
                  className={styles.scrim}
                  variants={backdropVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  onClick={() => setSheetOpen(false)}
                />
                <motion.div
                  className={styles.sheet}
                  role="dialog"
                  aria-label="Room chat"
                  variants={reduceMotion ? undefined : bottomSheetVariants}
                  initial={reduceMotion ? false : "initial"}
                  animate="animate"
                  exit="exit"
                >
                  <button
                    type="button"
                    className={styles.sheetClose}
                    onClick={() => setSheetOpen(false)}
                    aria-label="Close chat"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                  <StudyRoomChat
                    partyId={party.party.id}
                    members={members}
                    currentUser={chatUser}
                    variant="panel"
                    scenic={scenic}
                    panelTitle="Room chat"
                    emptyMessage="Say hi to the room..."
                    headerAction={modeToggleBtn}
                  />
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>
        </>
      ) : null}

      {inviteOpen && typeof document !== "undefined"
        ? createPortal(
            <FocusPartyInviteModal friends={friends} onClose={() => setInviteOpen(false)} />,
            document.body
          )
        : null}
    </div>
  );
}

/** The two-page study room: Focus timer (page 1) and everyone in the room (page 2), sharing one Focus background. */
export function StudyRoomScreen() {
  const { page, setPage, visitedPeople, trackRef, trackTransform, trackHandlers } = useRoomPager();
  // Ending the session leaves the room: FocusScreen goes back to where the room belongs (no remount into a fresh session)
  // and the hook leaves the party on the same `end` using keepalive POST /leave.
  const onTimerEvent = useLeaveRoomOnEnd(useFocusPartyTimerBridge());
  const { party, partySummary } = useFocusParty({ subscribeClock: false });
  const partyId = party?.party.id ?? partySummary?.id ?? null;
  const endRedirect = roomOriginHref(party?.party);

  // Hoist Focus background so BOTH Page 1 (Timer) and Page 2 (Your room) render seamlessly over the exact same backdrop.
  const focusBg = useFocusBackground();
  const currentViewport = focusBg.currentViewport ?? detectBackdropViewport();
  const roomSettings = (focusBg.timerCustomization ?? DEFAULT_FOCUS_TIMER_CUSTOMIZATION).room;
  const roomBackdropKey = getRoomBackdropForViewport(roomSettings, currentViewport);
  const rawOwnBackdrop =
    roomBackdropKey !== "same" ? focusBg.resolveBackdrop?.(roomBackdropKey) ?? null : null;
  const ownBackdrop =
    rawOwnBackdrop &&
    (rawOwnBackdrop.viewport === "any" || rawOwnBackdrop.viewport === currentViewport)
      ? rawOwnBackdrop
      : null;
  const roomBackground = ownBackdrop ? ownBackdrop.background : focusBg.activeBackground;
  const roomIsClassic = ownBackdrop ? ownBackdrop.isClassic : focusBg.isClassic;
  const isScenic = !roomIsClassic;
  const placement = useMemo(
    () =>
      resolveTimerPlacement(roomSettings, {
        layoutKey: ownBackdrop ? ownBackdrop.layoutKey : focusBg.layoutKey,
        position: roomBackground?.timerPosition,
        focalX: roomBackground?.focalX,
      }),
    [roomSettings, ownBackdrop, focusBg.layoutKey, roomBackground]
  );

  useRoomPresenceLifecycle(partyId);

  const shellValue = useMemo<FocusRoomShellValue>(
    () => ({
      isRoom: true,
      roomId: partyId,
      suppressBackground: true,
      sharedFocusBg: focusBg,
      isScenic,
    }),
    [partyId, focusBg, isScenic]
  );

  return (
    <FocusRoomShellContext.Provider value={shellValue}>
      <StudyRoomMessagesProvider>
        <div
          className={styles.viewport}
          data-testid="study-room-screen"
          data-scenic={isScenic ? "true" : undefined}
        >
          {/* Single shared Focus backdrop behind both horizontal pages */}
          <FocusBackgroundRenderer
            activeBackground={roomBackground}
            isClassic={roomIsClassic}
            phase="focus"
            layoutKey={placement.layoutKey}
            onImageError={focusBg.onImageDeliveryError}
            dim={placement.dim}
            blur={placement.blur}
            timerAlign={placement.align}
          />

          <motion.div
            ref={trackRef}
            className={styles.track}
            style={{ transform: trackTransform }}
            {...trackHandlers}
          >
            <section className={styles.pane} aria-hidden={page !== 0} inert={page !== 0} aria-label="Timer">
              <FocusScreen
                variant="room"
                embedded
                endRedirect={endRedirect}
                onTimerEvent={onTimerEvent}
                roomOverlay={<StudyRoomOverlay onOpenPeople={() => setPage(1)} scenic={isScenic} />}
              />
            </section>
            <section className={styles.pane} aria-hidden={page !== 1} inert={page !== 1} aria-label="People">
              {visitedPeople ? <PeoplePage active={page === 1} onBack={() => setPage(0)} scenic={isScenic} /> : null}
            </section>
          </motion.div>

          <div className={styles.srOnly} aria-live="polite">
            {page === 0 ? "Timer page" : "People page"}
          </div>
        </div>
      </StudyRoomMessagesProvider>
    </FocusRoomShellContext.Provider>
  );
}
