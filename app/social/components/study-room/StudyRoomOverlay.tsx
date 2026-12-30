"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle, ChevronLeft, ChevronRight, Link2, Loader2, LogOut, MoreHorizontal, UserPlus, Users } from "lucide-react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { SimpleHide } from "@/app/components/super-simple";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import { dropdownVariants, fadeVariants } from "@/lib/motion";
import { deriveCollectiveSeconds } from "@/lib/focus-party-types";
import { studyRoomHref } from "@/lib/study-rooms/contracts";
import { endActiveStudySessionClient } from "@/lib/active-study-session";
import { useFocusParty } from "../focus-party/FocusPartyContext";
import { FocusPartyInviteModal } from "../focus-party/FocusPartyInviteModal";
import { FeedLine } from "../focus-party/PartyVisuals";
import { usePartyFeed } from "../focus-party/usePartyFeed";
import { useSafeAuth, useSafeUser } from "../focus-party/focus-room-hooks";
import type { FocusRoomFriend } from "../focus-party/focus-room-hooks";
import { StudyRoomChat } from "./StudyRoomChat";
import { roomOriginHref } from "./roomOrigin";
import { sessionTimerViews } from "./rankRoomMembers";
import styles from "./StudyRoomOverlay.module.css";

const TOAST_MS = 6000;
const AVATAR_STRIP = 5;

interface RoomMenuProps {
  onInvite: () => void;
}

/** Shared by page 1 (room bar) and page 2 (top bar): invite, copy link, leave. */
export function RoomMenu({ onInvite }: RoomMenuProps) {
  const router = useRouter();
  const auth = useSafeAuth();
  const user = auth?.user ?? null;
  const { party, leaveParty, isActionLoading } = useFocusParty({ subscribeClock: false });
  const [copied, setCopied] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const partyId = party?.party.id ?? null;
  const isPrivate = (party?.party.kind ?? "PRIVATE") === "PRIVATE";

  const copyLink = useCallback(async () => {
    if (partyId == null) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${studyRoomHref(partyId)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }, [partyId]);

  const leave = useCallback(async () => {
    if (user?.id != null) {
      await endActiveStudySessionClient(user.id, {
        roomId: partyId,
        serverSessionId: user.activeSessionId ?? undefined,
        ensureServerEnded: true,
      });
    }
    const result = await leaveParty();
    if (result.success) {
      void auth?.refreshStats?.();
      router.push(roomOriginHref(party?.party));
    } else {
      setLeaveError(result.error ?? "Could not leave the room");
    }
  }, [auth, leaveParty, party?.party, partyId, router, user]);

  return (
    <>
      <motion.div
        className={styles.menu}
        role="menu"
        variants={reduceMotion ? undefined : dropdownVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        data-no-pager-swipe
      >
        {isPrivate ? (
          <button type="button" role="menuitem" className={styles.menuItem} onClick={onInvite}>
            <UserPlus size={16} aria-hidden="true" /> Invite friends
          </button>
        ) : null}
        <button type="button" role="menuitem" className={styles.menuItem} onClick={() => void copyLink()}>
          <Link2 size={16} aria-hidden="true" /> {copied ? "Link copied" : "Copy link"}
        </button>
        <button
          type="button"
          role="menuitem"
          className={`${styles.menuItem} ${styles.menuDanger}`}
          onClick={() => void leave()}
          disabled={isActionLoading}
        >
          {isActionLoading ? <Loader2 size={16} className={styles.spin} aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}
          Leave room
        </button>
        {leaveError ? (
          <p className={styles.menuError} role="alert">
            <AlertCircle size={14} aria-hidden="true" /> {leaveError}
          </p>
        ) : null}
      </motion.div>
    </>
  );
}

/** Menu button + popover; closes on outside press / Escape. */
export function RoomMenuButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<FocusRoomFriend[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  const openInvite = useCallback(async () => {
    setOpen(false);
    setInviteOpen(true);
    try {
      const data = await fetchCachedJSON<
        Array<{
          id: number; name: string | null; username: string; hunterRank?: string | null; level?: number | null;
          avatarUrl?: string | null; isOnline?: boolean; isStudying?: boolean;
        }>
      >("/api/friends", {}, { ttlMs: 10_000, staleMs: 120_000, storageKey: "study-room:friends" });
      setFriends(
        (Array.isArray(data) ? data : []).map((f) => ({
          id: f.id, name: f.name, username: f.username, hunterRank: f.hunterRank ?? undefined,
          level: f.level ?? undefined, avatarUrl: f.avatarUrl, isOnline: f.isOnline, isStudying: f.isStudying,
        })),
      );
    } catch {
      setFriends([]);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={`${styles.menuAnchor} ${className ?? ""}`} data-no-pager-swipe>
      <button
        type="button"
        className={styles.iconBtn}
        aria-label="Room options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      <AnimatePresence>{open ? <RoomMenu onInvite={() => void openInvite()} /> : null}</AnimatePresence>
      {inviteOpen && typeof document !== "undefined"
        ? createPortal(<FocusPartyInviteModal friends={friends} onClose={() => setInviteOpen(false)} />, document.body)
        : null}
    </div>
  );
}

export interface StudyRoomOverlayProps {
  onOpenPeople: () => void;
  /** Adapt room bar, toasts, and overlay chat ink for scenic image backdrops. */
  scenic?: boolean;
}

/**
 * Computes collectiveSeconds for campfire toasts at a calm 15s cadence instead
 * of subscribing the whole overlay to the 1 Hz context clock.
 */
function useSampledCollectiveSeconds(session: ReturnType<typeof useFocusParty>["session"]): number {
  const members = session?.members;
  const hasFocusing = Boolean(members?.some((m) => m.timerState === "FOCUSING"));
  const [sampled, setSampled] = useState<number>(() => session?.collectiveSeconds ?? 0);

  useEffect(() => {
    if (!members || members.length === 0) {
      queueMicrotask(() => setSampled(0));
      return;
    }
    const update = () => {
      setSampled(
        deriveCollectiveSeconds(
          members.map((m) => ({
            accumulatedSeconds: m.accumulatedSeconds,
            currentStartedAt: m.currentStartedAt,
            timerState: m.timerState,
          })),
          Date.now()
        )
      );
    };
    queueMicrotask(update);
    if (!hasFocusing) return;
    const id = window.setInterval(update, 15_000);
    return () => window.clearInterval(id);
  }, [members, hasFocusing]);

  return sampled;
}

/** Page-1 social layer: room bar, presence, join/leave toasts and the chat overlay. */
export function StudyRoomOverlay({ onOpenPeople, scenic = false }: StudyRoomOverlayProps) {
  const router = useRouter();
  const user = useSafeUser();
  const reduceMotion = useReducedMotion();
  // subscribeClock:false keeps this layer from re-rendering every second; campfire toasts sample every 15s.
  const { party, session } = useFocusParty({ subscribeClock: false });
  const collectiveSeconds = useSampledCollectiveSeconds(session);
  const timerViews = useMemo(() => sessionTimerViews(session), [session]);
  const members = useMemo(() => party?.members ?? [], [party]);
  const feed = usePartyFeed(party, session, collectiveSeconds, user?.id ?? null);
  const [toastFloor, setToastFloor] = useState(() => Date.now());
  // Desktop shows the chat open; mobile keeps it collapsed to protect the timer.
  const [chatCollapsed, setChatCollapsed] = useState(
    () => typeof window === "undefined" || !window.matchMedia("(min-width: 768px)").matches,
  );

  const newestAt = feed[0]?.at ?? 0;
  useEffect(() => {
    if (!newestAt) return;
    const t = setTimeout(() => setToastFloor(Date.now()), TOAST_MS);
    return () => clearTimeout(t);
  }, [newestAt]);


  if (!party) return null;

  const studying = Object.values(timerViews).filter((v) => v.timerState === "FOCUSING").length;
  const strip = [...members]
    .sort((a, b) => Number(timerViews[b.userId]?.timerState === "FOCUSING") - Number(timerViews[a.userId]?.timerState === "FOCUSING"))
    .slice(0, AVATAR_STRIP);
  const extra = Math.max(0, members.length - strip.length);
  const toasts = feed.filter((i) => !i.isSelf && i.at > toastFloor - TOAST_MS).slice(0, 2);

  return (
    <div className={styles.root} data-scenic={scenic ? "true" : undefined}>
      <header className={styles.bar} data-no-pager-swipe data-timer-obstacle="room-header">
        <button
          type="button"
          className={styles.iconBtn}
          aria-label="Back. You stay in the room"
          onClick={() => router.push(roomOriginHref(party.party))}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <div className={styles.identity}>
          <h1 className={styles.name}>{party.party.name}</h1>
          <span className={styles.live} aria-live="polite">
            <span className={styles.liveDot} aria-hidden="true" />
            {studying} studying
          </span>
        </div>
        <SimpleHide>
          <div className={styles.strip} aria-hidden="true">
            {strip.map((m) => (
              <span key={m.userId} className={styles.stripAvatar}>
                {m.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.avatarUrl} alt="" draggable={false} />
                ) : (
                  <span>{(m.name || m.username).slice(0, 1).toUpperCase()}</span>
                )}
              </span>
            ))}
            {extra > 0 ? <span className={`${styles.stripAvatar} ${styles.stripMore}`}>+{extra}</span> : null}
          </div>
        </SimpleHide>
        <button type="button" className={styles.peopleBtn} onClick={onOpenPeople} aria-label={`People, ${members.length} in the room`}>
          <Users size={16} aria-hidden="true" />
          <span className={styles.peopleLabel}>People</span>
          <span className={styles.count}>{members.length}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <RoomMenuButton />
      </header>

      <SimpleHide>
        <div className={styles.toasts} aria-live="polite">
          <AnimatePresence>
            {toasts.map((item) => (
              <motion.div
                key={item.id}
                className={styles.toast}
                variants={reduceMotion ? undefined : fadeVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                <FeedLine item={item} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </SimpleHide>

      {user ? (
        <StudyRoomChat
          partyId={party.party.id}
          members={members}
          currentUser={{ id: user.id, username: user.username, name: user.name ?? null, avatarUrl: user.avatarUrl ?? null }}
          variant="overlay"
          scenic={scenic}
          collapsed={chatCollapsed}
          onCollapsedChange={setChatCollapsed}
        />
      ) : null}
    </div>
  );
}
