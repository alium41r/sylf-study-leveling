"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Calendar, ChevronLeft, ChevronRight, Pause, Play, Trash2, X } from "lucide-react";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { MOTION_EASE, fadeVariants } from "@/lib/motion";
import {
  STORY_BACKGROUNDS,
  type StoryEventRef,
  type StoryItem,
} from "@/lib/social-rooms";
import { MotionRoomsDialog } from "./ServerModal";
import styles from "./RoomsModals.module.css";

const STORY_DURATION_MS = 5000;
const TICK_MS = 50;

function formatRelativeTime(createdAt: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - createdAt) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export interface StoryViewerModalProps {
  open?: boolean;
  stories: StoryItem[];
  initialStoryId?: string;
  currentUserId: number;
  onClose: () => void;
  onMarkViewed?: (storyId: string) => void;
  onDeleteStory?: (storyId: string) => void | Promise<void>;
  onOpenEvent?: (eventRef: StoryEventRef) => void;
}

export function StoryViewerModal({
  open = true,
  stories,
  initialStoryId,
  currentUserId,
  onClose,
  onMarkViewed,
  onDeleteStory,
  onOpenEvent,
}: StoryViewerModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (open && stories.length === 0) {
      onClose();
    }
  }, [open, stories.length, onClose]);

  return (
    <MotionRoomsDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className={styles.dialogViewer}
      variant="viewer"
    >
      <StoryViewerBody
        key={open ? `open:${initialStoryId ?? ""}` : "closed"}
        open={open}
        titleId={titleId}
        stories={stories}
        initialStoryId={initialStoryId}
        currentUserId={currentUserId}
        onClose={onClose}
        onMarkViewed={onMarkViewed}
        onDeleteStory={onDeleteStory}
        onOpenEvent={onOpenEvent}
      />
    </MotionRoomsDialog>
  );
}

function StoryViewerBody({
  open,
  titleId,
  stories,
  initialStoryId,
  currentUserId,
  onClose,
  onMarkViewed,
  onDeleteStory,
  onOpenEvent,
}: {
  open: boolean;
  titleId: string;
  stories: StoryItem[];
  initialStoryId?: string;
  currentUserId: number;
  onClose: () => void;
  onMarkViewed?: (storyId: string) => void;
  onDeleteStory?: (storyId: string) => void | Promise<void>;
  onOpenEvent?: (eventRef: StoryEventRef) => void;
}) {
  const reducedMotion = useReducedMotion() ?? false;
  const { openProfile } = useProfileModal();
  const initialIndex = useMemo(() => {
    if (!initialStoryId) return 0;
    const found = stories.findIndex((s) => s.id === initialStoryId);
    return found >= 0 ? found : 0;
  }, [stories, initialStoryId]);

  const [index, setIndex] = useState(initialIndex);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [holding, setHolding] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focusedInside, setFocusedInside] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const clampedIndex = Math.max(0, Math.min(index, Math.max(0, stories.length - 1)));
  const currentStory = stories[clampedIndex] ?? null;

  const elapsedRef = useRef(0);
  const indexRef = useRef(clampedIndex);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    indexRef.current = clampedIndex;
  }, [clampedIndex]);

  useEffect(() => {
    if (!open || !currentStory || !onMarkViewed) return;
    if (!currentStory.viewedByMe) {
      onMarkViewed(currentStory.id);
    }
  }, [open, currentStory, onMarkViewed]);

  const isPaused = holding || hovering || focusedInside || manualPaused || deleting;

  const goPrev = useCallback(() => {
    elapsedRef.current = 0;
    setElapsedMs(0);
    setNowMs(Date.now());
    setIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = useCallback(() => {
    elapsedRef.current = 0;
    setElapsedMs(0);
    setNowMs(Date.now());
    if (indexRef.current >= stories.length - 1) {
      onClose();
      return;
    }
    setIndex(indexRef.current + 1);
  }, [stories.length, onClose]);

  useEffect(() => {
    if (!open || !currentStory || isPaused) return;
    const id = window.setInterval(() => {
      const next = elapsedRef.current + TICK_MS;
      if (next >= STORY_DURATION_MS) {
        elapsedRef.current = 0;
        setElapsedMs(0);
        setNowMs(Date.now());
        if (indexRef.current >= stories.length - 1) {
          onClose();
        } else {
          setIndex((prev) => Math.min(stories.length - 1, prev + 1));
        }
      } else {
        elapsedRef.current = next;
        setElapsedMs(next);
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [open, currentStory, isPaused, stories.length, onClose]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    } else if (e.key === " ") {
      e.preventDefault();
      setManualPaused((prev) => !prev);
    }
  };

  const handleDelete = async () => {
    if (!currentStory || !onDeleteStory || deleting) return;
    setDeleting(true);
    try {
      await onDeleteStory(currentStory.id);
      elapsedRef.current = 0;
      setElapsedMs(0);
      if (stories.length <= 1) {
        onClose();
      } else if (clampedIndex >= stories.length - 1) {
        setIndex(Math.max(0, stories.length - 2));
      }
    } finally {
      setDeleting(false);
    }
  };

  const backgroundCss = useMemo(() => {
    if (!currentStory?.backgroundHex) return STORY_BACKGROUNDS[0].cssGradient;
    const match = STORY_BACKGROUNDS.find(
      (b) => b.hex.toLowerCase() === currentStory.backgroundHex?.toLowerCase()
    );
    return match ? match.cssGradient : currentStory.backgroundHex;
  }, [currentStory]);

  if (!currentStory) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (dy > 72 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      onClose();
      return;
    }
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const isOwnStory = currentStory.authorId === currentUserId;
  const progressFraction = Math.min(1, Math.max(0, elapsedMs / STORY_DURATION_MS));

  return (
    <div
      className={styles.viewerStage}
      style={
        currentStory.kind === "text" || currentStory.kind === "event"
          ? { background: backgroundCss }
          : undefined
      }
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onPointerDown={() => setHolding(true)}
      onPointerUp={() => setHolding(false)}
      onPointerCancel={() => setHolding(false)}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => {
        setHovering(false);
        setHolding(false);
      }}
      onFocusCapture={() => setFocusedInside(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocusedInside(false);
        }
      }}
    >
      {/* Top segmented progress + author header */}
      <div className={styles.viewerTopOverlay}>
        <div className={styles.progressRow} aria-label="Story progress">
          {stories.map((item, i) => {
            const scale =
              i < clampedIndex ? 1 : i === clampedIndex ? progressFraction : 0;
            return (
              <div key={item.id} className={styles.progressTrack}>
                <motion.div
                  className={styles.progressFill}
                  initial={false}
                  animate={{ scaleX: scale }}
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : { duration: 0.06, ease: "linear" }
                  }
                />
              </div>
            );
          })}
        </div>

        <div className={styles.viewerMetaRow}>
          <button
            type="button"
            className={`${styles.viewerAuthor} bg-transparent border-0 p-0 text-left cursor-pointer`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              openProfile(currentStory.authorUsername);
            }}
            aria-label={`View ${currentStory.authorName}'s profile`}
          >
            <span className={styles.viewerAvatar}>
              {currentStory.authorAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentStory.authorAvatarUrl}
                  alt={currentStory.authorName}
                />
              ) : (
                currentStory.authorName.charAt(0).toUpperCase() || "S"
              )}
            </span>
            <div className={styles.viewerAuthorText}>
              <span id={titleId} className={styles.viewerAuthorName}>
                {currentStory.authorName}
              </span>
              <span className={`${styles.viewerTime} tabular-nums`}>
                @{currentStory.authorUsername} ·{" "}
                {formatRelativeTime(currentStory.createdAt, nowMs)}
              </span>
            </div>
          </button>

          <div className={styles.viewerActions}>
            <button
              type="button"
              className={styles.viewerIconBtn}
              onClick={() => setManualPaused((prev) => !prev)}
              aria-label={manualPaused ? "Resume story" : "Pause story"}
            >
              {manualPaused ? <Play size={14} /> : <Pause size={14} />}
            </button>
            {clampedIndex > 0 && (
              <button
                type="button"
                className={styles.viewerIconBtn}
                onClick={goPrev}
                aria-label="Previous story"
              >
                <ChevronLeft size={16} />
              </button>
            )}
            <button
              type="button"
              className={styles.viewerIconBtn}
              onClick={goNext}
              aria-label="Next story"
            >
              <ChevronRight size={16} />
            </button>
            {isOwnStory && onDeleteStory && (
              <button
                type="button"
                className={styles.viewerIconBtn}
                onClick={() => void handleDelete()}
                disabled={deleting}
                aria-label="Delete story"
              >
                <Trash2 size={15} />
              </button>
            )}
            <button
              type="button"
              className={styles.viewerIconBtn}
              onClick={onClose}
              aria-label="Close"
              autoFocus
            >
              <X size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Left / right tap zones */}
      <button
        type="button"
        className={styles.viewerTapZonePrev}
        onClick={goPrev}
        aria-label="Previous story zone"
      />
      <button
        type="button"
        className={styles.viewerTapZoneNext}
        onClick={goNext}
        aria-label="Next story zone"
      />

      {/* Story body */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentStory.id}
          className={styles.viewerContent}
          variants={
            reducedMotion
              ? fadeVariants
              : {
                  initial: { opacity: 0, scale: 0.985 },
                  animate: {
                    opacity: 1,
                    scale: 1,
                    transition: { duration: 0.2, ease: MOTION_EASE.sylf },
                  },
                  exit: {
                    opacity: 0,
                    scale: 0.99,
                    transition: { duration: 0.12 },
                  },
                }
          }
          initial="initial"
          animate="animate"
          exit="exit"
        >
        {currentStory.kind === "picture" && (
          <>
            {currentStory.imageDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentStory.imageDataUrl}
                alt={currentStory.caption || "Story image"}
                className={styles.viewerImg}
              />
            )}
            {currentStory.caption && (
              <div className={styles.viewerCaptionBottom}>
                {currentStory.caption}
              </div>
            )}
          </>
        )}

        {currentStory.kind === "text" && (
          <div className={styles.viewerTextDisplay}>
            {currentStory.textBody}
          </div>
        )}

        {currentStory.kind === "event" && (
          <div className={styles.storyTextEditorWrap}>
            {currentStory.caption && (
              <div className={styles.storyShareCaptionInput}>
                {currentStory.caption}
              </div>
            )}
            {currentStory.eventRef && (
              <button
                type="button"
                className={styles.viewerEventBtn}
                onClick={() => {
                  if (currentStory.eventRef && onOpenEvent) {
                    onOpenEvent(currentStory.eventRef);
                  }
                }}
              >
                <Calendar size={18} />
                <span className={styles.sharedEventTitle}>
                  {currentStory.eventRef.title}
                </span>
                <span className={styles.sharedEventMeta}>
                  {currentStory.eventRef.startsAt}
                  {currentStory.eventRef.location
                    ? ` · ${currentStory.eventRef.location}`
                    : ""}
                </span>
              </button>
            )}
          </div>
        )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
