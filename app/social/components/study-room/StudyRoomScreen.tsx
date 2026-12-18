"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, MessageCircle, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import FocusScreen from "@/app/focus/components/FocusScreen";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { SimpleHide } from "@/app/components/super-simple";
import { backdropVariants, bottomSheetVariants } from "@/lib/motion";
import { useFocusParty } from "../focus-party/FocusPartyContext";
import { useFocusPartyTimerBridge } from "../focus-party/useFocusPartyTimerBridge";
import { useLeaveRoomOnEnd } from "./useLeaveRoomOnEnd";
import { roomOriginHref } from "./roomOrigin";
import { useSafeUser } from "../focus-party/focus-room-hooks";
import { RoomMenuButton, StudyRoomOverlay } from "./StudyRoomOverlay";
import { StudyRoomChat } from "./StudyRoomChat";
import { StudyRoomMessagesProvider } from "./StudyRoomMessagesContext";
import { ConnectedStudyRoomPeopleGrid } from "./StudyRoomPeopleGrid";
import { useRoomPager, type RoomPage } from "./useRoomPager";
import styles from "./StudyRoomScreen.module.css";

function PagerDots({ page, onSelect, className }: { page: RoomPage; onSelect: (p: RoomPage) => void; className?: string }) {
  return (
    <div className={`${styles.dots} ${className ?? ""}`} role="tablist" aria-label="Room pages" data-no-pager-swipe>
      {([0, 1] as const).map((p) => (
        <button
          key={p}
          type="button"
          role="tab"
          aria-selected={page === p}
          aria-label={p === 0 ? "Timer page" : "People page"}
          className={styles.dotHit}
          onClick={() => onSelect(p)}
        >
          <span className={`${styles.dot} ${page === p ? styles.dotActive : ""}`} />
        </button>
      ))}
    </div>
  );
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

function PeoplePage({ active, onBack }: { active: boolean; onBack: () => void }) {
  const { party } = useFocusParty({ subscribeClock: false });
  const user = useSafeUser();
  const router = useRouter();
  const { openProfile } = useProfileModal();
  const reduceMotion = useReducedMotion();
  const [sheetOpen, setSheetOpen] = useState(false);
  const wide = useIsWide();
  const members = party?.members ?? [];
  const chatUser = user
    ? { id: user.id, username: user.username, name: user.name ?? null, avatarUrl: user.avatarUrl ?? null }
    : null;

  return (
    <div className={styles.people}>
      <header className={styles.peopleBar} data-no-pager-swipe>
        <button type="button" className={styles.backBtn} onClick={onBack} aria-label="Back to timer">
          <ChevronLeft size={18} aria-hidden="true" />
          <span>Timer</span>
        </button>
        <h1 className={styles.peopleTitle}>{party?.party.name ?? "Room"}</h1>
        <PagerDots page={1} onSelect={(p) => p === 0 && onBack()} />
        <RoomMenuButton />
      </header>

      <div className={styles.peopleBody}>
        <div className={styles.gridWrap}>
          <ConnectedStudyRoomPeopleGrid
            currentUserId={user?.id ?? null}
            onOpenProfile={(username) => openProfile(username)}
            emptyAction={
              <button type="button" className={styles.emptyAction} onClick={() => router.refresh()}>
                <UserPlus size={16} aria-hidden="true" /> Invite someone from the room menu
              </button>
            }
          />
        </div>
        {chatUser && party && wide ? (
          <aside className={styles.chatColumn} aria-label="Room chat">
            <StudyRoomChat partyId={party.party.id} members={members} currentUser={chatUser} variant="panel" />
          </aside>
        ) : null}
      </div>

      {chatUser && party && !wide ? (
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
                  <button type="button" className={styles.sheetClose} onClick={() => setSheetOpen(false)} aria-label="Close chat">
                    <X size={18} aria-hidden="true" />
                  </button>
                  <StudyRoomChat partyId={party.party.id} members={members} currentUser={chatUser} variant="panel" />
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>
        </>
      ) : null}
    </div>
  );
}

/** The two-page study room: Focus timer (page 1) and everyone in the room (page 2). */
export function StudyRoomScreen() {
  const { page, setPage, visitedPeople, trackRef, trackTransform, trackHandlers } = useRoomPager();
  // Ending the session leaves the room: FocusScreen goes back to where the room belongs (no remount into a fresh session)
  // and the hook leaves the party on the same `end`.
  const onTimerEvent = useLeaveRoomOnEnd(useFocusPartyTimerBridge());
  const { party } = useFocusParty({ subscribeClock: false });
  const endRedirect = roomOriginHref(party?.party);

  return (
    <StudyRoomMessagesProvider>
    <div className={styles.viewport} data-testid="study-room-screen">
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
            roomOverlay={<StudyRoomOverlay onOpenPeople={() => setPage(1)} />}
          />
        </section>
        <section className={styles.pane} aria-hidden={page !== 1} inert={page !== 1} aria-label="People">
          {visitedPeople ? <PeoplePage active={page === 1} onBack={() => setPage(0)} /> : null}
        </section>
      </motion.div>

      <SimpleHide>
        <PagerDots page={page} onSelect={setPage} className={page === 0 ? styles.dotsFloating : styles.dotsHidden} />
      </SimpleHide>
      <div className={styles.srOnly} aria-live="polite">
        {page === 0 ? "Timer page" : "People page"}
      </div>
    </div>
    </StudyRoomMessagesProvider>
  );
}
